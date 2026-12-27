import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

/**
 * Stage 3.5a — AI Core Foundation Tests.
 * Compiles the actual TypeScript modules under `src/lib/ai/` and `src/lib/documents/`
 * into an isolated temp directory inside `node_modules/.cache/` (so npm packages resolve
 * normally without touching build artifacts or secrets), executes unit & persistence checks,
 * and verifies live `GET /api/ai/status`.
 *
 * Does NOT call Gemini externally and never prints or exposes `.env.local` values.
 */

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const REPO_ROOT = process.cwd();
const CACHE_ROOT = path.join(REPO_ROOT, "node_modules", ".cache");
mkdirSync(CACHE_ROOT, { recursive: true });
const TEMP_DIR = mkdtempSync(path.join(CACHE_ROOT, "inquilla-ai-test-"));

const SOURCE_FILES = [
  "src/lib/ai/config.ts",
  "src/lib/ai/schemas.ts",
  "src/lib/ai/contextBuilder.ts",
  "src/lib/ai/provider.ts",
  "src/lib/documents/constants.ts",
  "src/lib/documents/types.ts",
  "src/lib/documents/zipGuard.ts",
  "src/lib/documents/validation.ts",
  "src/lib/documents/repository.ts",
  "src/lib/documents/localRepository.ts",
];

function compileModulesToTemp() {
  // Rewrite `@/` alias and relative TS imports to explicit `.mjs` URLs inside TEMP_DIR
  const rewriteImports = (code, fromRelPath) => {
    const fromDir = path.posix.dirname(fromRelPath);
    return code.replace(
      /(from\s+["'])([^"']+)(["'])/g,
      (full, prefix, specifier, suffix) => {
        if (specifier.startsWith("node:") || !specifier.startsWith("@/") && !specifier.startsWith(".")) {
          return full;
        }
        const resolvedRel = specifier.startsWith("@/")
          ? `src/${specifier.slice(2)}`
          : path.posix.normalize(path.posix.join(fromDir, specifier));
        const withExt = resolvedRel.endsWith(".mjs")
          ? resolvedRel
          : `${resolvedRel}.mjs`;
        const targetAbs = path.join(TEMP_DIR, withExt);
        const currentAbsDir = path.dirname(path.join(TEMP_DIR, `${fromRelPath}.mjs`));
        let rel = path.relative(currentAbsDir, targetAbs).replace(/\\/g, "/");
        if (!rel.startsWith(".")) rel = `./${rel}`;
        return `${prefix}${rel}${suffix}`;
      }
    );
  };

  for (const rel of SOURCE_FILES) {
    const srcText = readFileSync(path.join(REPO_ROOT, rel), "utf8");
    const transpiled = ts.transpileModule(srcText, {
      fileName: rel,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        esModuleInterop: true,
        strict: true,
      },
    });
    const outRel = rel.replace(/\.ts$/, ".mjs");
    const rewritten = rewriteImports(transpiled.outputText, rel.replace(/\.ts$/, ""));
    const outAbs = path.join(TEMP_DIR, outRel);
    mkdirSync(path.dirname(outAbs), { recursive: true });
    writeFileSync(outAbs, rewritten, "utf8");
  }
}

async function importTemp(relMjs) {
  return import(pathToFileURL(path.join(TEMP_DIR, relMjs)).href);
}

let passed = 0;
async function test(label, fn) {
  await fn();
  passed++;
  console.log(`PASS  ${label}`);
}

const createdIds = [];

try {
  compileModulesToTemp();

  const configMod = await importTemp("src/lib/ai/config.mjs");
  const schemasMod = await importTemp("src/lib/ai/schemas.mjs");
  const contextMod = await importTemp("src/lib/ai/contextBuilder.mjs");
  const providerMod = await importTemp("src/lib/ai/provider.mjs");
  const repoMod = await importTemp("src/lib/documents/localRepository.mjs");

  // 1. Config: missing key & defaults
  await test("config: reports unconfigured honestly when GEMINI_API_KEY missing", () => {
    const cfg = configMod.getAiConfig({});
    assert.equal(cfg.configured, false);
    assert.equal(cfg.apiKey, null);
    assert.equal(cfg.model, "gemini-3.5-flash-lite");
    assert.equal(cfg.maxInputChars, 120_000);
    assert.ok(cfg.missingConfigMessage?.includes("GEMINI_API_KEY"));
  });

  // 2. Config: overrides, clamping, and zero secret exposure in public status
  await test("config: respects overrides, clamps limits, never leaks secret in public status", () => {
    const fakeSecret = "SUPER_SECRET_TEST_KEY_VALUE_98765";
    const status = configMod.getPublicAiStatus({
      GEMINI_API_KEY: fakeSecret,
      INQUILLA_AI_MODEL: "gemini-2.5-pro",
      INQUILLA_AI_MAX_INPUT_CHARS: "99999999",
    });
    assert.equal(status.configured, true);
    assert.equal(status.model, "gemini-2.5-pro");
    assert.equal(status.maxInputChars, 500_000);
    const json = JSON.stringify(status);
    assert.equal(json.includes(fakeSecret), false);
    assert.equal(json.includes("SUPER_SECRET"), false);
    assert.equal("apiKey" in status, false);

    assert.equal(configMod.parseMaxInputChars("100"), 4_000);
    assert.equal(configMod.parseMaxInputChars("not-a-number"), 120_000);
    assert.equal(configMod.parseModelName("bad model;rm"), "gemini-3.5-flash-lite");
  });

  // 3. Context builder: full context with page/slide/OCR confidence anchors
  const sampleDoc = {
    documentId: "11111111-1111-4111-8111-111111111111",
    fileName: "sample-mixed.pdf",
    format: "pdf",
    metadata: { title: "Solar Storage Brief", pageCount: 3 },
    extractedText: "combined",
    textTruncated: false,
    sections: [
      {
        id: "pdf-page-1",
        index: "01",
        title: "Executive Summary",
        level: 1,
        kind: "page",
        headingSource: "source",
        pageNumber: 1,
        wordCount: 14,
        paragraphs: [
          "Battery deployment across four northern corridors lowers curtailment risk by twenty eight percent.",
        ],
        textSource: "native",
        children: [],
      },
      {
        id: "pdf-page-2",
        index: "02",
        title: "Scanned Tariff Filing",
        level: 1,
        kind: "page",
        headingSource: "inferred",
        pageNumber: 2,
        wordCount: 12,
        paragraphs: ["Tariff penalties take effect during next fiscal year peak winter intervals."],
        textSource: "ocr",
        ocrConfidence: 87,
        children: [],
      },
      {
        id: "pdf-page-3",
        index: "03",
        title: "Cost Sensitivity Table",
        level: 1,
        kind: "page",
        headingSource: "source",
        pageNumber: 3,
        wordCount: 18,
        paragraphs: ["Transformer delays raise carrying cost sharply compared to battery cell pricing."],
        tables: [
          { headers: ["Scenario", "Impact"], rows: [["Delay 6m", "+14%"]] },
        ],
        textSource: "native",
        children: [],
      },
    ],
    extractionStatus: "extracted",
    warnings: [],
    stats: { wordCount: 44, charCount: 300, sectionCount: 3, tableCount: 1, listCount: 0, pageCount: 3 },
    extractedAt: new Date().toISOString(),
    isSample: false,
  };

  await test("contextBuilder: builds citation anchors with page numbers, tables, and OCR confidence", () => {
    const ctx = contextMod.buildDocumentContext(sampleDoc, {
      maxInputChars: 10_000,
    });
    assert.equal(ctx.selectionStrategy, "full");
    assert.equal(ctx.truncated, false);
    assert.deepEqual(ctx.includedSectionIds, [
      "pdf-page-1",
      "pdf-page-2",
      "pdf-page-3",
    ]);
    assert.deepEqual(ctx.ocrPagesIncluded, [2]);
    assert.ok(ctx.promptText.includes("<document_content>"));
    assert.ok(ctx.promptText.includes("</document_content>"));
    assert.ok(ctx.promptText.includes("Page=2"));
    assert.ok(ctx.promptText.includes("Source=ocr (87% conf)"));
    assert.ok(ctx.promptText.includes("| Scenario | Impact |"));
  });

  // 4. Context builder: truncation & query-ranked selection
  await test("contextBuilder: query ranking selects matching section & tracks omissions honestly", () => {
    const ctx = contextMod.buildDocumentContext(sampleDoc, {
      maxInputChars: 430,
      query: "transformer carrying cost",
    });
    assert.equal(ctx.truncated, true);
    assert.equal(ctx.selectionStrategy, "query_ranked");
    assert.ok(ctx.includedSectionIds.includes("pdf-page-3"));
    assert.ok(ctx.omittedSectionIds.length >= 1);
  });

  // 5. Schemas & citation verification
  await test("schemas: validates structured outputs and strips hallucinated sectionIds", () => {
    const validSummary = schemasMod.summaryAnalysisSchema.safeParse({
      executiveSummary: "Northern corridors cut curtailment risk.",
      bulletHighlights: [
        {
          point: "Curtailment drops 28%",
          citations: [
            { sectionId: "pdf-page-1", quote: "lowers curtailment risk" },
            { sectionId: "hallucinated-sec-99", quote: "invented text" },
          ],
        },
      ],
    });
    assert.equal(validSummary.success, true);

    const invalidQa = schemasMod.qaAnswerSchema.safeParse({
      answerStatus: "maybe_guessed",
      answer: "",
    });
    assert.equal(invalidQa.success, false);

    const check = schemasMod.verifyCitations(
      validSummary.data.bulletHighlights[0].citations,
      sampleDoc
    );
    assert.equal(check.droppedCount, 1);
    assert.equal(check.verified.length, 1);
    assert.equal(check.verified[0].sectionId, "pdf-page-1");
    assert.equal(check.verified[0].pageNumber, 1);
    assert.equal(check.verified[0].quoteMatched, true);
  });

  // 6. Provider error handling & JSON parser (no fake fallbacks)
  await test("provider: throws AI_NOT_CONFIGURED (503) without key and parses JSON strictly", () => {
    assert.throws(
      () => providerMod.createAiProvider({}),
      (err) => err.code === "AI_NOT_CONFIGURED" && err.httpStatus === 503
    );
    const fenced = providerMod.parseJsonFromModelText('```json\n{"ok":true}\n```');
    assert.deepEqual(fenced, { ok: true });
    assert.throws(
      () => providerMod.parseJsonFromModelText("not json"),
      (err) => err.code === "AI_BAD_RESPONSE"
    );
    assert.throws(
      () => providerMod.parseJsonFromModelText("   "),
      (err) => err.code === "AI_BAD_RESPONSE"
    );
  });

  // 7. Analysis persistence under `.inquilla-data/analysis/` leaves raw & extracted untouched
  await test("repository: saves/loads .inquilla-data/analysis/ without altering original file or extracted JSON", async () => {
    const repo = new repoMod.LocalDocumentRepository();
    const rawBuf = Buffer.from("Original immutable document content.\n", "utf8");
    const saved = await repo.saveUploadedDocument({
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      originalName: "immutable-check.txt",
      format: "txt",
      detectedMime: "text/plain",
      sizeBytes: rawBuf.length,
      studio: "research",
      buffer: rawBuf,
    });
    createdIds.push(saved.id);

    const extractedObj = { ...sampleDoc, documentId: saved.id, fileName: saved.originalName };
    await repo.saveExtractionResult({
      id: saved.id,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      status: "extracted",
      extractionStatus: "extracted",
      stageNote: "Extracted for test",
      extractedDocument: extractedObj,
    });

    const rawPath = path.join(REPO_ROOT, ".inquilla-data", "files", `${saved.id}.txt`);
    const extPath = path.join(REPO_ROOT, ".inquilla-data", "extracted", `${saved.id}.json`);
    const analysisPath = path.join(REPO_ROOT, ".inquilla-data", "analysis", `${saved.id}.json`);

    const rawHashBefore = createHash("sha256").update(await readFile(rawPath)).digest("hex");
    const extHashBefore = createHash("sha256").update(await readFile(extPath)).digest("hex");

    const analysisRecord = {
      documentId: saved.id,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      summary: {
        data: {
          executiveSummary: "Unit test persistence record.",
          bulletHighlights: [{ point: "Highlight one", citations: [] }],
        },
        provenance: {
          provider: "gemini",
          model: "gemini-2.5-flash",
          sourceSha256: saved.sha256,
          analyzedAt: new Date().toISOString(),
          sectionsIncluded: ["pdf-page-1"],
          sectionsOmitted: [],
          contextTruncated: false,
          contextChars: 120,
          ocrPagesIncluded: [],
        },
      },
      updatedAt: new Date().toISOString(),
    };

    const wrote = await repo.saveAnalysisRecord(
      saved.id,
      repoMod.LOCAL_DEV_OWNER_ID,
      analysisRecord
    );
    assert.equal(wrote, true);
    await access(analysisPath);

    const loaded = await repo.getAnalysisRecord(saved.id, repoMod.LOCAL_DEV_OWNER_ID);
    assert.equal(loaded?.summary?.data.executiveSummary, "Unit test persistence record.");

    const rawHashAfter = createHash("sha256").update(await readFile(rawPath)).digest("hex");
    const extHashAfter = createHash("sha256").update(await readFile(extPath)).digest("hex");
    assert.equal(rawHashAfter, rawHashBefore, "Original uploaded file must remain byte-identical");
    assert.equal(extHashAfter, extHashBefore, "Extracted JSON must remain byte-identical");

    // Verify delete removes analysis file cleanly too
    await repo.deleteDocument(saved.id, repoMod.LOCAL_DEV_OWNER_ID);
    createdIds.pop();
    await assert.rejects(() => access(analysisPath));
  });

  // 8. Live `GET /api/ai/status` exposes NO secrets
  await test("API: GET /api/ai/status returns safe status without exposing any secret", async () => {
    const res = await fetch(`${BASE_URL}/api/ai/status`, { cache: "no-store" });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.provider, "gemini");
    assert.equal(typeof body.configured, "boolean");
    assert.equal(typeof body.model, "string");
    assert.equal(typeof body.maxInputChars, "number");
    assert.equal("apiKey" in body, false);
    const serialized = JSON.stringify(body);
    assert.equal(/AIza[0-9A-Za-z_-]{10,}/.test(serialized), false, "Must never expose Gemini key");
    console.log(
      `   ↳ live /api/ai/status: configured=${body.configured}, model=${body.model}, maxInputChars=${body.maxInputChars}`
    );
  });

  console.log(`\nALL ${passed} STAGE 3.5a AI FOUNDATION TESTS PASSED`);
} finally {
  // Cleanup any temp docs and temp compile dir
  try {
    const repoMod = await importTemp("src/lib/documents/localRepository.mjs");
    const repo = new repoMod.LocalDocumentRepository();
    for (const id of createdIds) {
      await repo.deleteDocument(id, repoMod.LOCAL_DEV_OWNER_ID).catch(() => {});
    }
  } catch {
    // Ignore
  }
  rmSync(TEMP_DIR, { recursive: true, force: true });
}
