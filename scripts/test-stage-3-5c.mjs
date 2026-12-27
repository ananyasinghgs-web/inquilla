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
 * Stage 3.5c — Grounded AI Document Q&A with Streaming Test Suite.
 * Uses a mocked streaming `AiProvider` for zero-cost, deterministic testing
 * (does NOT call live Gemini).
 */

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const REPO_ROOT = process.cwd();
const CACHE_ROOT = path.join(REPO_ROOT, "node_modules", ".cache");
mkdirSync(CACHE_ROOT, { recursive: true });
const TEMP_DIR = mkdtempSync(path.join(CACHE_ROOT, "inquilla-ai-35c-"));

const SOURCE_FILES = [
  "src/lib/ai/config.ts",
  "src/lib/ai/schemas.ts",
  "src/lib/ai/contextBuilder.ts",
  "src/lib/ai/prompts.ts",
  "src/lib/ai/provider.ts",
  "src/lib/ai/analyzer.ts",
  "src/lib/ai/qa.ts",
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

function chunkString(str, size) {
  const out = [];
  for (let i = 0; i < str.length; i += size) {
    out.push(str.slice(i, i + size));
  }
  return out;
}

async function collectEvents(gen) {
  const events = [];
  for await (const ev of gen) {
    events.push(ev);
  }
  return events;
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

  const promptsMod = await importTemp("src/lib/ai/prompts.mjs");
  const contextMod = await importTemp("src/lib/ai/contextBuilder.mjs");
  const providerMod = await importTemp("src/lib/ai/provider.mjs");
  const qaMod = await importTemp("src/lib/ai/qa.mjs");
  const repoMod = await importTemp("src/lib/documents/localRepository.mjs");
  const repo = new repoMod.LocalDocumentRepository();

  const rawTextA = [
    "# Coastal Transit Climate Audit",
    "",
    "Electrifying the coastal rail corridor reduced annual diesel emissions by 42%.",
    "",
    "## Phase 2 Costs",
    "",
    "Projected substation upgrades total $18.4 million over three fiscal years.",
  ].join("\n");

  const savedA = await repo.saveUploadedDocument({
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    originalName: "stage-35c-doc-a.md",
    format: "md",
    detectedMime: "text/markdown",
    sizeBytes: Buffer.byteLength(rawTextA, "utf8"),
    studio: "report",
    buffer: Buffer.from(rawTextA, "utf8"),
  });
  createdIds.push(savedA.id);

  const extractedDocA = {
    documentId: savedA.id,
    fileName: savedA.originalName,
    format: "md",
    metadata: { title: "Coastal Transit Climate Audit" },
    extractedText: rawTextA,
    textTruncated: false,
    sections: [
      {
        id: "md-h-1",
        index: "01",
        title: "Coastal Transit Climate Audit",
        level: 1,
        kind: "heading",
        headingSource: "source",
        pageNumber: 1,
        textSource: "native",
        wordCount: 14,
        paragraphs: [
          "Electrifying the coastal rail corridor reduced annual diesel emissions by 42%.",
        ],
        children: [
          {
            id: "md-h-2",
            index: "01.1",
            title: "Phase 2 Costs",
            level: 2,
            kind: "heading",
            headingSource: "source",
            pageNumber: 2,
            textSource: "ocr",
            ocrConfidence: 91,
            wordCount: 12,
            paragraphs: [
              "Projected substation upgrades total $18.4 million over three fiscal years.",
            ],
            children: [],
          },
        ],
      },
    ],
    extractionStatus: "extracted",
    warnings: [],
    stats: {
      wordCount: 26,
      charCount: rawTextA.length,
      sectionCount: 2,
      tableCount: 0,
      listCount: 0,
    },
    extractedAt: new Date().toISOString(),
    isSample: false,
  };

  await repo.saveExtractionResult({
    id: savedA.id,
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    status: "extracted",
    extractionStatus: "extracted",
    stageNote: "Extracted for Stage 3.5c test",
    extractedDocument: extractedDocA,
  });

  // Second document for strict cross-document isolation check
  const rawTextB = "# Completely Separate Botany Memo\n\nAlpine moss thrives above 2,400 meters.";
  const savedB = await repo.saveUploadedDocument({
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    originalName: "stage-35c-doc-b.md",
    format: "md",
    detectedMime: "text/markdown",
    sizeBytes: Buffer.byteLength(rawTextB, "utf8"),
    studio: "research",
    buffer: Buffer.from(rawTextB, "utf8"),
  });
  createdIds.push(savedB.id);

  const extractedDocB = {
    documentId: savedB.id,
    fileName: savedB.originalName,
    format: "md",
    metadata: { title: "Botany Memo" },
    extractedText: rawTextB,
    textTruncated: false,
    sections: [
      {
        id: "bot-h-1",
        index: "01",
        title: "Completely Separate Botany Memo",
        level: 1,
        kind: "heading",
        headingSource: "source",
        pageNumber: 1,
        textSource: "native",
        wordCount: 10,
        paragraphs: ["Alpine moss thrives above 2,400 meters."],
        children: [],
      },
    ],
    extractionStatus: "extracted",
    warnings: [],
    stats: {
      wordCount: 10,
      charCount: rawTextB.length,
      sectionCount: 1,
      tableCount: 0,
      listCount: 0,
    },
    extractedAt: new Date().toISOString(),
    isSample: false,
  };

  await repo.saveExtractionResult({
    id: savedB.id,
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    status: "extracted",
    extractionStatus: "extracted",
    stageNote: "Extracted for isolation test",
    extractedDocument: extractedDocB,
  });

  const rawPathA = path.join(REPO_ROOT, ".inquilla-data", "files", `${savedA.id}.md`);
  const extPathA = path.join(REPO_ROOT, ".inquilla-data", "extracted", `${savedA.id}.json`);
  const rawHashBefore = createHash("sha256").update(await readFile(rawPathA)).digest("hex");
  const extHashBefore = createHash("sha256").update(await readFile(extPathA)).digest("hex");

  // 1. Prompt builder caps follow-up history and includes grounding/delimiter rules
  await test("buildQaPrompt enforces grounding rules, delimiter, and MAX_QA_HISTORY_TURNS cap", () => {
    const ctx = contextMod.buildDocumentContext(extractedDocA, {
      maxInputChars: 10_000,
      query: "emissions",
    });
    const fakeHistory = Array.from({ length: 10 }, (_, idx) => ({
      question: `Question ${idx + 1}`,
      answer: `Answer ${idx + 1}`,
    }));
    const { systemInstruction, userPrompt } = promptsMod.buildQaPrompt({
      question: "How much did emissions drop?",
      ctx,
      history: fakeHistory,
    });
    assert.ok(systemInstruction.includes("strictly as DATA"));
    assert.ok(systemInstruction.includes("prompt-injection"));
    assert.ok(systemInstruction.includes(promptsMod.QA_META_DELIMITER));
    assert.ok(userPrompt.includes("Question 10"));
    assert.ok(userPrompt.includes("Question 5"));
    assert.ok(!userPrompt.includes("Question 4\n"));
  });

  // 2. Streaming with split delimiter (3-char chunks) + citation verification + OCR metadata
  await test("streamDocumentQa buffers split delimiter cleanly, verifies citations & drops fake sectionIds", async () => {
    const answerBody =
      "Electrifying the coastal rail corridor reduced annual diesel emissions by 42%, while Phase 2 substation upgrades total $18.4 million over three fiscal years.";
    const metaJson = JSON.stringify({
      answerStatus: "answered",
      citations: [
        {
          sectionId: "md-h-1",
          quote: "reduced annual diesel emissions by 42%",
        },
        {
          sectionId: "md-h-2",
          quote: "substation upgrades total $18.4 million",
        },
        {
          sectionId: "hallucinated-section-999",
          quote: "invented text",
        },
      ],
      followUpSuggestions: ["How many fiscal years do upgrades span?"],
    });
    const fullOutput = `${answerBody}\n${promptsMod.QA_META_DELIMITER}\n${metaJson}`;

    const mockProvider = {
      providerName: "gemini",
      model: "gemini-3.5-flash-lite-mock",
      async generateStructured() {
        throw new Error("Unused");
      },
      async *generateTextStream() {
        for (const piece of chunkString(fullOutput, 3)) {
          yield piece;
        }
      },
    };

    const events = await collectEvents(
      qaMod.streamDocumentQa({
        question: "What were the emissions reduction and Phase 2 cost?",
        record: savedA,
        extractedDocument: extractedDocA,
        ownerId: repoMod.LOCAL_DEV_OWNER_ID,
        provider: mockProvider,
        repository: repo,
        maxInputChars: 120_000,
      })
    );

    assert.equal(events[0].event, "start");
    const deltas = events
      .filter((e) => e.event === "delta")
      .map((e) => e.data.text)
      .join("");
    assert.ok(!deltas.includes("<<<INQUILLA"));
    assert.ok(!deltas.includes("answerStatus"));
    assert.equal(deltas.trim(), answerBody);

    const doneEvent = events.find((e) => e.event === "done");
    assert.ok(doneEvent, "Expected done event");
    const turn = doneEvent.data.turn;
    assert.equal(turn.answerStatus, "answered");
    assert.equal(turn.droppedCitationsCount, 1);
    assert.equal(turn.citations.length, 2);
    assert.equal(turn.citations[0].pageNumber, 1);
    assert.equal(turn.citations[0].quoteMatched, true);
    assert.equal(turn.citations[1].textSource, "ocr");
    assert.equal(turn.citations[1].ocrConfidence, 91);
    assert.equal(turn.followUpSuggestions.length, 1);
  });

  // 3. Follow-up turn receives prior conversation ONLY for this document
  await test("follow-up turn sends prior turn of Doc A only and persists Turn 2", async () => {
    let capturedPrompt = "";
    const mockFollowUp = {
      providerName: "gemini",
      model: "gemini-3.5-flash-lite-mock",
      async generateStructured() {
        throw new Error("Unused");
      },
      async *generateTextStream(req) {
        capturedPrompt = req.userPrompt;
        const meta = JSON.stringify({
          answerStatus: "answered",
          citations: [
            { sectionId: "md-h-2", quote: "over three fiscal years" },
          ],
          followUpSuggestions: [],
        });
        yield `Those upgrades span three fiscal years.\n${promptsMod.QA_META_DELIMITER}\n${meta}`;
      },
    };

    const events = await collectEvents(
      qaMod.streamDocumentQa({
        question: "How long do those upgrades take?",
        record: savedA,
        extractedDocument: extractedDocA,
        ownerId: repoMod.LOCAL_DEV_OWNER_ID,
        provider: mockFollowUp,
        repository: repo,
        maxInputChars: 120_000,
      })
    );

    assert.ok(
      capturedPrompt.includes("What were the emissions reduction and Phase 2 cost?")
    );
    assert.ok(!capturedPrompt.includes("Alpine moss"));
    const done = events.find((e) => e.event === "done");
    assert.ok(done);
    assert.equal(done.data.turn.citations[0].sectionId, "md-h-2");
  });

  // 4. Insufficient evidence never keeps fabricated citations
  await test("insufficient_evidence clears citations even if mock emits one", async () => {
    const mockInsufficient = {
      providerName: "gemini",
      model: "gemini-3.5-flash-lite-mock",
      async generateStructured() {
        throw new Error("Unused");
      },
      async *generateTextStream() {
        const meta = JSON.stringify({
          answerStatus: "insufficient_evidence",
          citations: [{ sectionId: "md-h-1", quote: "diesel emissions" }],
          followUpSuggestions: [],
        });
        yield `The document does not specify rider ticket pricing.\n${promptsMod.QA_META_DELIMITER}\n${meta}`;
      },
    };

    const events = await collectEvents(
      qaMod.streamDocumentQa({
        question: "What is the average ticket price?",
        record: savedA,
        extractedDocument: extractedDocA,
        ownerId: repoMod.LOCAL_DEV_OWNER_ID,
        provider: mockInsufficient,
        repository: repo,
        maxInputChars: 120_000,
      })
    );
    const done = events.find((e) => e.event === "done");
    assert.equal(done.data.turn.answerStatus, "insufficient_evidence");
    assert.equal(done.data.turn.citations.length, 0);
  });

  // 5. Provider error streams cleanly as event: error without persisting bogus turn
  await test("provider error emits event: error honestly and does not persist a fake turn", async () => {
    const historyBefore = await repo.getQaHistory(
      savedA.id,
      repoMod.LOCAL_DEV_OWNER_ID
    );
    const mockFailing = {
      providerName: "gemini",
      model: "gemini-3.5-flash-lite-mock",
      async generateStructured() {
        throw new Error("Unused");
      },
      async *generateTextStream() {
        yield "Partial...";
        throw new providerMod.AiProviderError(
          "AI_RATE_LIMITED",
          "Gemini rate limit exceeded. Wait a moment and retry.",
          429
        );
      },
    };

    const events = await collectEvents(
      qaMod.streamDocumentQa({
        question: "Trigger a rate limit?",
        record: savedA,
        extractedDocument: extractedDocA,
        ownerId: repoMod.LOCAL_DEV_OWNER_ID,
        provider: mockFailing,
        repository: repo,
        maxInputChars: 120_000,
      })
    );

    const errEv = events.find((e) => e.event === "error");
    assert.ok(errEv, "Expected error event");
    assert.equal(errEv.data.code, "AI_RATE_LIMITED");
    assert.equal(
      events.find((e) => e.event === "done"),
      undefined
    );

    const historyAfter = await repo.getQaHistory(
      savedA.id,
      repoMod.LOCAL_DEV_OWNER_ID
    );
    assert.equal(historyAfter.turns.length, historyBefore.turns.length);
  });

  // 6. Cross-document persistence isolation & extracted JSON integrity via live GET /api/documents/[id]/qa
  await test("GET /api/documents/[id]/qa persists Doc A turns, isolates Doc B & preserves raw/extracted hashes", async () => {
    const extHashAfterQa = createHash("sha256").update(await readFile(extPathA)).digest("hex");
    const rawHashAfterQa = createHash("sha256").update(await readFile(rawPathA)).digest("hex");
    assert.equal(extHashAfterQa, extHashBefore);
    assert.equal(rawHashAfterQa, rawHashBefore);

    const resA = await fetch(`${BASE_URL}/api/documents/${savedA.id}/qa`, {
      cache: "no-store",
    });
    assert.equal(resA.status, 200);
    const bodyA = await resA.json();
    assert.equal(bodyA.ok, true);
    assert.equal(bodyA.turns.length, 3);
    assert.equal(bodyA.turns[0].stale, false);

    const resB = await fetch(`${BASE_URL}/api/documents/${savedB.id}/qa`, {
      cache: "no-store",
    });
    assert.equal(resB.status, 200);
    const bodyB = await resB.json();
    assert.equal(bodyB.ok, true);
    assert.equal(bodyB.turns.length, 0);
  });

  // 7. Live POST /api/documents/[id]/ask enforces consent, question length, UUID, and NOT_FOUND
  await test("POST /api/documents/[id]/ask enforces consent, question bounds, UUID, and 404", async () => {
    const noConsent = await fetch(`${BASE_URL}/api/documents/${savedA.id}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "What are the costs?",
        consentConfirmed: false,
      }),
    });
    assert.equal(noConsent.status, 400);
    assert.equal((await noConsent.json()).error.code, "AI_CONSENT_REQUIRED");

    const shortQ = await fetch(`${BASE_URL}/api/documents/${savedA.id}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "?",
        consentConfirmed: true,
      }),
    });
    assert.equal(shortQ.status, 400);
    assert.equal((await shortQ.json()).error.code, "INVALID_QUESTION");

    const badId = await fetch(`${BASE_URL}/api/documents/not-a-uuid/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "Valid question?",
        consentConfirmed: true,
      }),
    });
    assert.equal(badId.status, 400);
    assert.equal((await badId.json()).error.code, "INVALID_ID");

    const missing = await fetch(
      `${BASE_URL}/api/documents/33333333-3333-4333-8333-333333333333/ask`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: "Valid question?",
          consentConfirmed: true,
        }),
      }
    );
    assert.equal(missing.status, 404);
  });

  // 8. NEEDS_OCR document rejected honestly from /ask
  await test("NEEDS_OCR document rejected cleanly before streaming", async () => {
    const pdfBuf = Buffer.from("%PDF-1.4\n%%EOF\n", "ascii");
    const scanRec = await repo.saveUploadedDocument({
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      originalName: "scan-35c.pdf",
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
        stats: {
          wordCount: 0,
          charCount: 0,
          sectionCount: 0,
          tableCount: 0,
          listCount: 0,
          pageCount: 1,
        },
        extractedAt: new Date().toISOString(),
        isSample: false,
      },
    });

    const res = await fetch(`${BASE_URL}/api/documents/${scanRec.id}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "Summarize this PDF",
        consentConfirmed: true,
      }),
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "NEEDS_OCR");
  });

  // 9. Stale detection when extracted text changes
  await test("stale detection flags saved Q&A turns after extracted text changes", async () => {
    await repo.saveExtractionResult({
      id: savedA.id,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      status: "extracted",
      extractionStatus: "extracted",
      stageNote: "Modified extraction",
      extractedDocument: {
        ...extractedDocA,
        extractedText: `${rawTextA}\n\nAdded addendum page.`,
      },
    });

    const res = await fetch(`${BASE_URL}/api/documents/${savedA.id}/qa`, {
      cache: "no-store",
    });
    const body = await res.json();
    assert.equal(body.turns.length, 3);
    assert.equal(body.turns[0].stale, true);
    assert.equal(body.turns[1].stale, true);
  });

  // 10. DELETE clears Q&A history only; raw file untouched
  await test("DELETE /api/documents/[id]/qa clears Q&A only and leaves raw file byte-identical", async () => {
    const delRes = await fetch(`${BASE_URL}/api/documents/${savedA.id}/qa`, {
      method: "DELETE",
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.ok, true);

    const afterRes = await fetch(`${BASE_URL}/api/documents/${savedA.id}/qa`, {
      cache: "no-store",
    });
    const afterBody = await afterRes.json();
    assert.equal(afterBody.turns.length, 0);

    const rawHashAfter = createHash("sha256").update(await readFile(rawPathA)).digest("hex");
    assert.equal(rawHashAfter, rawHashBefore);
  });

  // Restore original extracted JSON check (verify raw hash remained identical; note test 9 intentionally updated extracted JSON)
  await test("parseQaMetaBlock handles malformed/empty trailing metadata safely", () => {
    assert.equal(qaMod.parseQaMetaBlock("").answerStatus, "insufficient_evidence");
    const bad = qaMod.parseQaMetaBlock("not valid json {{{");
    assert.equal(bad.citations.length, 0);
    assert.ok(bad.ocrCaveat);
    const fenced = qaMod.parseQaMetaBlock(
      '```json\n{"answerStatus":"answered","citations":[],"followUpSuggestions":["Next?"]}\n```'
    );
    assert.equal(fenced.followUpSuggestions[0], "Next?");
  });

  console.log(`\nALL ${passed} STAGE 3.5c TESTS PASSED (MOCKED PROVIDER — NO LIVE GEMINI CALL)`);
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
