import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

/**
 * Stage 3.5b — AI Summarization, Key Findings & Research Gap Analysis Test Suite.
 * Uses a mocked `AiProvider` for zero-cost, deterministic testing (does NOT call Gemini).
 * Tests:
 * 1. Summary, Key Findings, and Research Gaps runs + Zod validation + citation verification
 * 2. Strips hallucinated sectionIds & reports `droppedCitationsCount`
 * 3. Persists results in `.inquilla-data/analysis/<id>.json` & reloads via GET API
 * 4. Detects `stale: true` after source file or extracted text changes
 * 5. Preserves original uploaded files and extracted JSON byte-for-byte
 * 6. Rejects missing consent (`AI_CONSENT_REQUIRED`), invalid type, invalid UUID, NOT_FOUND, NEEDS_OCR
 * 7. Missing GEMINI_API_KEY throws honest `503 AI_NOT_CONFIGURED` (never fake text)
 */

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const REPO_ROOT = process.cwd();
const CACHE_ROOT = path.join(REPO_ROOT, "node_modules", ".cache");
mkdirSync(CACHE_ROOT, { recursive: true });
const TEMP_DIR = mkdtempSync(path.join(CACHE_ROOT, "inquilla-ai-35b-"));

const SOURCE_FILES = [
  "src/lib/ai/config.ts",
  "src/lib/ai/schemas.ts",
  "src/lib/ai/contextBuilder.ts",
  "src/lib/ai/prompts.ts",
  "src/lib/ai/provider.ts",
  "src/lib/ai/analyzer.ts",
  "src/lib/documents/constants.ts",
  "src/lib/documents/types.ts",
  "src/lib/documents/zipGuard.ts",
  "src/lib/documents/validation.ts",
  "src/lib/documents/repository.ts",
  "src/lib/documents/localRepository.ts",
];

function compileModulesToTemp() {
  const rewriteImports = (code, fromRelPath) => {
    const fromDir = path.posix.dirname(fromRelPath);
    return code.replace(
      /(from\s+["'])([^"']+)(["'])/g,
      (full, prefix, specifier, suffix) => {
        if (
          specifier.startsWith("node:") ||
          (!specifier.startsWith("@/") && !specifier.startsWith("."))
        ) {
          return full;
        }
        const resolvedRel = specifier.startsWith("@/")
          ? `src/${specifier.slice(2)}`
          : path.posix.normalize(path.posix.join(fromDir, specifier));
        const withExt = resolvedRel.endsWith(".mjs")
          ? resolvedRel
          : `${resolvedRel}.mjs`;
        const targetAbs = path.join(TEMP_DIR, withExt);
        const currentAbsDir = path.dirname(
          path.join(TEMP_DIR, `${fromRelPath}.mjs`)
        );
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
    const rewritten = rewriteImports(
      transpiled.outputText,
      rel.replace(/\.ts$/, "")
    );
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

  const analyzerMod = await importTemp("src/lib/ai/analyzer.mjs");
  const providerMod = await importTemp("src/lib/ai/provider.mjs");
  const repoMod = await importTemp("src/lib/documents/localRepository.mjs");
  const repo = new repoMod.LocalDocumentRepository();

  const rawText = [
    "# Grid Storage Study",
    "",
    "Our objective is to reduce winter peak curtailment across four northern corridors.",
    "",
    "## Results",
    "",
    "Battery storage lowered curtailment risk by 28% in modelled base cases.",
    "",
    "## Limitations",
    "",
    "Long-duration cold snaps were not simulated in this baseline study.",
  ].join("\n");

  const saved = await repo.saveUploadedDocument({
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    originalName: "stage-35b-test.md",
    format: "md",
    detectedMime: "text/markdown",
    sizeBytes: Buffer.byteLength(rawText, "utf8"),
    studio: "report",
    buffer: Buffer.from(rawText, "utf8"),
  });
  createdIds.push(saved.id);

  const extractedDoc = {
    documentId: saved.id,
    fileName: saved.originalName,
    format: "md",
    metadata: { title: "Grid Storage Study" },
    extractedText: rawText,
    textTruncated: false,
    sections: [
      {
        id: "md-h-1",
        index: "01",
        title: "Grid Storage Study",
        level: 1,
        kind: "heading",
        headingSource: "source",
        wordCount: 15,
        paragraphs: [
          "Our objective is to reduce winter peak curtailment across four northern corridors.",
        ],
        children: [
          {
            id: "md-h-2",
            index: "01.1",
            title: "Results",
            level: 2,
            kind: "heading",
            headingSource: "source",
            wordCount: 12,
            paragraphs: [
              "Battery storage lowered curtailment risk by 28% in modelled base cases.",
            ],
            children: [],
          },
          {
            id: "md-h-3",
            index: "01.2",
            title: "Limitations",
            level: 2,
            kind: "heading",
            headingSource: "source",
            wordCount: 11,
            paragraphs: [
              "Long-duration cold snaps were not simulated in this baseline study.",
            ],
            children: [],
          },
        ],
      },
    ],
    extractionStatus: "extracted",
    warnings: [],
    stats: { wordCount: 38, charCount: rawText.length, sectionCount: 3, tableCount: 0, listCount: 0 },
    extractedAt: new Date().toISOString(),
    isSample: false,
  };

  await repo.saveExtractionResult({
    id: saved.id,
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    status: "extracted",
    extractionStatus: "extracted",
    stageNote: "Extracted for Stage 3.5b test",
    extractedDocument: extractedDoc,
  });

  const rawPath = path.join(REPO_ROOT, ".inquilla-data", "files", `${saved.id}.md`);
  const extPath = path.join(REPO_ROOT, ".inquilla-data", "extracted", `${saved.id}.json`);
  const rawHashBefore = createHash("sha256").update(await readFile(rawPath)).digest("hex");
  const extHashBefore = createHash("sha256").update(await readFile(extPath)).digest("hex");

  // Mock provider returning realistic grounded JSON + 1 hallucinated citation
  const mockProvider = {
    providerName: "gemini",
    model: "gemini-2.5-flash-mock",
    async generateStructured(req) {
      if (req.userPrompt.includes("structured JSON summary")) {
        return {
          provider: "gemini",
          model: "gemini-2.5-flash-mock",
          rawTextLength: 200,
          data: req.schema.parse({
            executiveSummary: "Northern corridors cut peak curtailment by 28% using battery storage.",
            mainTopic: "Regional grid storage planning",
            objectives: ["Reduce winter peak curtailment across four northern corridors"],
            keyResults: ["28% lower curtailment risk in modelled base cases"],
            bulletHighlights: [
              {
                point: "Modelled curtailment dropped 28%.",
                citations: [
                  { sectionId: "md-h-2", quote: "lowered curtailment risk by 28%" },
                  { sectionId: "fake-hallucinated-id", quote: "made up quote" },
                ],
              },
            ],
            documentTypeNote: "Technical brief",
          }),
        };
      }
      if (req.userPrompt.includes("most important findings")) {
        return {
          provider: "gemini",
          model: "gemini-2.5-flash-mock",
          rawTextLength: 200,
          data: req.schema.parse({
            findings: [
              {
                statement: "Curtailment risk fell 28% in base cases.",
                explanation: "Reported in the Results subsection.",
                kind: "source_fact",
                citations: [{ sectionId: "md-h-2", quote: "lowered curtailment risk by 28%" }],
              },
              {
                statement: "Cold-snap resilience remains unverified.",
                explanation: "Synthesized by combining results with stated study scope.",
                kind: "ai_synthesis",
                citations: [{ sectionId: "md-h-3", quote: "cold snaps were not simulated" }],
              },
            ],
            conclusions: [
              {
                statement: "Baseline evidence supports storage deployment pending cold-snap tests.",
                citations: [{ sectionId: "md-h-2", quote: "modelled base cases" }],
              },
            ],
          }),
        };
      }
      return {
        provider: "gemini",
        model: "gemini-2.5-flash-mock",
        rawTextLength: 200,
        data: req.schema.parse({
          gaps: [
            {
              area: "Extreme Weather Simulation",
              description: "Long-duration cold snaps were excluded from modelling.",
              origin: "explicitly_mentioned",
              severity: "high",
              evidenceStatus: "unaddressed_question",
              suggestedAction: "Run multi-day cold-snap stress tests before final approval.",
              citations: [{ sectionId: "md-h-3", quote: "not simulated in this baseline study" }],
            },
            {
              area: "Cost Breakdown",
              description: "Capital cost assumptions are not detailed in the excerpt.",
              origin: "inferred",
              severity: "medium",
              evidenceStatus: "missing_citation",
              suggestedAction: "Add itemized procurement and carrying cost tables.",
              citations: [],
            },
          ],
          limitationsNotedInSource: ["Long-duration cold snaps were not simulated."],
          futureDirections: ["Validate battery performance across multi-day winter events."],
        }),
      };
    },
  };

  // 1. Summary analysis + hallucinated citation stripped
  await test("summary: generates structured summary, verifies quotes, drops fake sectionId", async () => {
    const res = await analyzerMod.runDocumentAnalysis({
      type: "summary",
      record: saved,
      extractedDocument: extractedDoc,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      provider: mockProvider,
      repository: repo,
      maxInputChars: 120_000,
    });
    assert.equal(res.stale, false);
    assert.equal(res.droppedCitationsCount, 1);
    assert.equal(res.data.bulletHighlights[0].citations.length, 1);
    assert.equal(res.data.bulletHighlights[0].citations[0].quoteMatched, true);
    assert.equal(res.provenance.model, "gemini-2.5-flash-mock");
  });

  // 2. Key Findings analysis
  await test("key_findings: distinguishes source_fact vs ai_synthesis with verified citations", async () => {
    const res = await analyzerMod.runDocumentAnalysis({
      type: "key_findings",
      record: saved,
      extractedDocument: extractedDoc,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      provider: mockProvider,
      repository: repo,
      maxInputChars: 120_000,
    });
    assert.equal(res.data.findings.length, 2);
    assert.equal(res.data.findings[0].kind, "source_fact");
    assert.equal(res.data.findings[1].kind, "ai_synthesis");
    assert.equal(res.data.findings[0].citations[0].quoteMatched, true);
  });

  // 3. Research Gaps analysis
  await test("research_gaps: separates explicitly_mentioned vs inferred gaps", async () => {
    const res = await analyzerMod.runDocumentAnalysis({
      type: "research_gaps",
      record: saved,
      extractedDocument: extractedDoc,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      provider: mockProvider,
      repository: repo,
      maxInputChars: 120_000,
    });
    assert.equal(res.data.gaps[0].origin, "explicitly_mentioned");
    assert.equal(res.data.gaps[1].origin, "inferred");
    assert.equal(res.data.limitationsNotedInSource.length, 1);
  });

  // 4. Original files and extracted JSON remain byte-identical
  await test("integrity: original uploaded file & extracted JSON remain byte-identical", async () => {
    const rawHashAfter = createHash("sha256").update(await readFile(rawPath)).digest("hex");
    const extHashAfter = createHash("sha256").update(await readFile(extPath)).digest("hex");
    assert.equal(rawHashAfter, rawHashBefore);
    assert.equal(extHashAfter, extHashBefore);
  });

  // 5. Persistence across requests via live GET /api/documents/[id]/analysis
  await test("GET /api/documents/[id]/analysis returns persisted analyses with stale=false", async () => {
    const res = await fetch(`${BASE_URL}/api/documents/${saved.id}/analysis`, {
      cache: "no-store",
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.analyses.summary.stale, false);
    assert.equal(body.analyses.keyFindings.stale, false);
    assert.equal(body.analyses.researchGaps.stale, false);
    assert.equal(body.analyses.summary.data.mainTopic, "Regional grid storage planning");
  });

  // 6. Stale detection when extracted document content changes (e.g., after OCR)
  await test("stale detection: flags saved analysis outdated after extracted text changes", async () => {
    const modifiedDoc = {
      ...extractedDoc,
      extractedText: `${rawText}\n\n[New OCR page added later]`,
    };
    await repo.saveExtractionResult({
      id: saved.id,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      status: "extracted",
      extractionStatus: "extracted",
      stageNote: "Updated extraction",
      extractedDocument: modifiedDoc,
    });

    const res = await fetch(`${BASE_URL}/api/documents/${saved.id}/analysis`, {
      cache: "no-store",
    });
    const body = await res.json();
    assert.equal(body.analyses.summary.stale, true);
    assert.equal(body.analyses.keyFindings.stale, true);
    assert.equal(body.analyses.researchGaps.stale, true);
  });

  // 7. API validation & consent enforcement
  await test("POST /api/documents/[id]/analyze enforces consent, valid UUID, and valid type", async () => {
    // Missing consent
    const noConsent = await fetch(`${BASE_URL}/api/documents/${saved.id}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "summary", consentConfirmed: false }),
    });
    assert.equal(noConsent.status, 400);
    assert.equal((await noConsent.json()).error.code, "AI_CONSENT_REQUIRED");

    // Invalid analysis type
    const badType = await fetch(`${BASE_URL}/api/documents/${saved.id}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "fake_type", consentConfirmed: true }),
    });
    assert.equal(badType.status, 400);
    assert.equal((await badType.json()).error.code, "INVALID_ANALYSIS_TYPE");

    // Invalid UUID
    const badId = await fetch(`${BASE_URL}/api/documents/not-a-uuid/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "summary", consentConfirmed: true }),
    });
    assert.equal(badId.status, 400);
    assert.equal((await badId.json()).error.code, "INVALID_ID");

    // Not found UUID
    const missing = await fetch(
      `${BASE_URL}/api/documents/22222222-2222-4222-8222-222222222222/analyze`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "summary", consentConfirmed: true }),
      }
    );
    assert.equal(missing.status, 404);
  });

  // 8. Missing API key returns honest 503 error (no fake text)
  await test("missing GEMINI_API_KEY throws honest 503 AI_NOT_CONFIGURED", () => {
    assert.throws(
      () => providerMod.createAiProvider({}),
      (err) => err.code === "AI_NOT_CONFIGURED" && err.httpStatus === 503
    );
  });

  // 9. Scanned PDF needing OCR rejected honestly from /analyze
  await test("NEEDS_OCR document rejected cleanly before calling AI provider", async () => {
    const pdfBuf = Buffer.from("%PDF-1.4\n%%EOF\n", "ascii");
    const scanRec = await repo.saveUploadedDocument({
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      originalName: "scan-only.pdf",
      format: "pdf",
      detectedMime: "application/pdf",
      sizeBytes: pdfBuf.length,
      studio: "report",
      buffer: pdfBuf,
    });
    createdIds.push(scanRec.id);
    await repo.saveExtractionResult({
      id: scanRec.id,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      status: "needs_ocr",
      extractionStatus: "needs_ocr",
      stageNote: "Scanned",
      extractedDocument: {
        documentId: scanRec.id,
        fileName: scanRec.originalName,
        format: "pdf",
        metadata: { pageCount: 1 },
        extractedText: "",
        textTruncated: false,
        sections: [],
        pdfClassification: "scanned",
        pagesNeedingOcr: [1],
        extractionStatus: "needs_ocr",
        warnings: ["Scanned PDF"],
        stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0, pageCount: 1 },
        extractedAt: new Date().toISOString(),
        isSample: false,
      },
    });

    const res = await fetch(`${BASE_URL}/api/documents/${scanRec.id}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "summary", consentConfirmed: true }),
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "NEEDS_OCR");
  });

  console.log(`\nALL ${passed} STAGE 3.5b TESTS PASSED (MOCKED PROVIDER — NO LIVE GEMINI CALL)`);
} finally {
  try {
    const repoMod = await importTemp("src/lib/documents/localRepository.mjs");
    const repo = new repoMod.LocalDocumentRepository();
    for (const id of createdIds) {
      await repo.deleteDocument(id, repoMod.LOCAL_DEV_OWNER_ID).catch(() => {});
    }
  } catch {
    // Ignore cleanup errors
  }
  rmSync(TEMP_DIR, { recursive: true, force: true });
}

