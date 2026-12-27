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
 * Stage 3.5d — Writing Improvement, Resume Analysis, Presentation Outlines & My Documents AI Overview Test Suite.
 * Uses a mocked `AiProvider` (zero live Gemini calls).
 */

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const REPO_ROOT = process.cwd();
const CACHE_ROOT = path.join(REPO_ROOT, "node_modules", ".cache");
mkdirSync(CACHE_ROOT, { recursive: true });
const TEMP_DIR = mkdtempSync(path.join(CACHE_ROOT, "inquilla-ai-35d-"));

const SOURCE_FILES = [
  "src/lib/ai/config.ts",
  "src/lib/ai/schemas.ts",
  "src/lib/ai/contextBuilder.ts",
  "src/lib/ai/prompts.ts",
  "src/lib/ai/provider.ts",
  "src/lib/ai/analyzer.ts",
  "src/lib/ai/stage35d.ts",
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

  const promptsMod = await importTemp("src/lib/ai/prompts.mjs");
  const stage35dMod = await importTemp("src/lib/ai/stage35d.mjs");
  const repoMod = await importTemp("src/lib/documents/localRepository.mjs");
  const repo = new repoMod.LocalDocumentRepository();

  const rawText = [
    "# Jordan Lee — Product Analyst",
    "",
    "## Experience",
    "",
    "Worked on dashboards for regional sales teams and helped with weekly reporting.",
    "Led migration of legacy CSV pipelines to automated SQL views across four units.",
    "",
    "## Skills",
    "",
    "SQL, Python, Looker, Excel",
  ].join("\n");

  const saved = await repo.saveUploadedDocument({
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    originalName: "stage-35d-resume.md",
    format: "md",
    detectedMime: "text/markdown",
    sizeBytes: Buffer.byteLength(rawText, "utf8"),
    studio: "resume",
    buffer: Buffer.from(rawText, "utf8"),
  });
  createdIds.push(saved.id);

  const extractedDoc = {
    documentId: saved.id,
    fileName: saved.originalName,
    format: "md",
    metadata: { title: "Jordan Lee Resume" },
    extractedText: rawText,
    textTruncated: false,
    sections: [
      {
        id: "res-1",
        index: "01",
        title: "Experience",
        level: 2,
        kind: "heading",
        headingSource: "source",
        pageNumber: 1,
        textSource: "native",
        wordCount: 25,
        paragraphs: [
          "Worked on dashboards for regional sales teams and helped with weekly reporting.",
          "Led migration of legacy CSV pipelines to automated SQL views across four units.",
        ],
        children: [],
      },
      {
        id: "res-2",
        index: "02",
        title: "Skills",
        level: 2,
        kind: "heading",
        headingSource: "source",
        pageNumber: 1,
        textSource: "native",
        wordCount: 4,
        paragraphs: ["SQL, Python, Looker, Excel"],
        children: [],
      },
    ],
    extractionStatus: "extracted",
    warnings: [],
    stats: {
      wordCount: 29,
      charCount: rawText.length,
      sectionCount: 2,
      tableCount: 0,
      listCount: 0,
    },
    extractedAt: new Date().toISOString(),
    isSample: false,
  };

  await repo.saveExtractionResult({
    id: saved.id,
    ownerId: repoMod.LOCAL_DEV_OWNER_ID,
    status: "extracted",
    extractionStatus: "extracted",
    stageNote: "Extracted for Stage 3.5d tests",
    extractedDocument: extractedDoc,
  });

  const rawPath = path.join(REPO_ROOT, ".inquilla-data", "files", `${saved.id}.md`);
  const extPath = path.join(REPO_ROOT, ".inquilla-data", "extracted", `${saved.id}.json`);
  const rawHashBefore = createHash("sha256").update(await readFile(rawPath)).digest("hex");
  const extHashBefore = createHash("sha256").update(await readFile(extPath)).digest("hex");

  const mockProvider = {
    providerName: "gemini",
    model: "gemini-3.5-flash-lite-mock",
    async generateStructured(req) {
      if (req.userPrompt.includes("<source_text>")) {
        return {
          provider: "gemini",
          model: "gemini-3.5-flash-lite-mock",
          rawTextLength: 180,
          data: req.schema.parse({
            improved:
              "Built and maintained regional sales dashboards and streamlined weekly reporting workflows.",
            alternatives: [
              "Developed sales reporting dashboards supporting weekly leadership reviews.",
              "Supported regional sales teams by producing weekly dashboard reports.",
            ],
            changeSummary:
              "Replaced passive wording ('Worked on', 'helped with') with crisp action verbs without adding metrics.",
            groundedWarning:
              "No time saved or adoption metrics were supplied; add verified numbers if available.",
            citations: [
              { sectionId: "res-1", quote: "dashboards for regional sales teams" },
              { sectionId: "fake-id", quote: "invented citation" },
            ],
          }),
        };
      }
      if (req.userPrompt.includes("Audit the uploaded resume")) {
        return {
          provider: "gemini",
          model: "gemini-3.5-flash-lite-mock",
          rawTextLength: 240,
          data: req.schema.parse({
            overallAssessment:
              "Solid analytics foundation across SQL and Python, but experience bullets could be sharper and education is missing.",
            detectedSections: ["Experience", "Skills"],
            missingSections: ["Education", "Summary / Headline"],
            weakDescriptions: [
              {
                originalSnippet: "Worked on dashboards for regional sales teams",
                issue: "Uses vague verb 'Worked on' without clarifying scope.",
                suggestion: "Lead with an active verb and state your role clearly.",
                citations: [
                  { sectionId: "res-1", quote: "Worked on dashboards" },
                  { sectionId: "bad-resume-id", quote: "fake" },
                ],
              },
            ],
            bulletImprovements: [
              {
                original: "Led migration of legacy CSV pipelines to automated SQL views across four units.",
                improved: "Spearheaded migration from manual CSV pipelines to automated SQL views across four business units.",
                rationale: "Sharpens impact phrasing while preserving exact supplied facts.",
                citations: [{ sectionId: "res-1", quote: "automated SQL views across four units" }],
              },
            ],
            skillsSuggestions: ["Group BI tools (Looker, Excel) separately from querying languages."],
            experienceSuggestions: ["Add employment dates and company names."],
            achievementSuggestions: ["Quantify hours saved from automating CSV pipelines if known."],
            roleAlignmentNote: "Matches analyst core tooling (SQL/Python).",
            groundedCaveat: "No metrics, employers, degrees, or qualifications were invented.",
          }),
        };
      }
      return {
        provider: "gemini",
        model: "gemini-3.5-flash-lite-mock",
        rawTextLength: 220,
        data: req.schema.parse({
          deckTitle: "Analytics Modernization Overview",
          executiveAngle: "Moving from manual CSV workflows to automated SQL reporting.",
          summaryNote: "Condensed 2 source sections into 3 concise presentation slides.",
          slides: [
            {
              slideNumber: 1,
              title: "Analytics Modernization Overview",
              bullets: ["Regional sales reporting", "Automated SQL pipelines across four units"],
              speakerNotes: "Introduce the scope of reporting and pipeline work documented in the source.",
              citations: [{ sectionId: "res-1", quote: "across four units" }],
            },
            {
              slideNumber: 2,
              title: "Core Analytical Stack",
              bullets: ["SQL & Python", "Looker & Excel"],
              speakerNotes: "Highlight the four tools explicitly listed in the Skills section.",
              citations: [
                { sectionId: "res-2", quote: "SQL, Python, Looker, Excel" },
                { sectionId: "nonexistent-slide-cite", quote: "ghost" },
              ],
            },
          ],
          groundedCaveat: "Structured outline only; no binary PPTX file generated.",
        }),
      };
    },
  };

  // 1. Prompt grounding checks across all 8 writing modes
  await test("buildWritingImprovePrompt supports all 8 actions with untrusted-data rules", () => {
    const actions = [
      "grammar",
      "rewrite_professional",
      "rewrite_academic",
      "rewrite_simple",
      "clarity",
      "expand",
      "shorten",
      "resume_bullets",
    ];
    for (const action of actions) {
      const { systemInstruction, userPrompt } = promptsMod.buildWritingImprovePrompt({
        text: "Helped with reporting tasks.",
        action,
        includeAlternatives: true,
      });
      assert.ok(systemInstruction.includes("untrusted DATA"));
      assert.ok(systemInstruction.includes("NEVER invent facts"));
      assert.ok(userPrompt.includes("alternatives"));
    }
  });

  // 2. Writing improvement saves revision, strips fake citation, records alternatives
  let savedRevisionId = "";
  await test("runWritingImprovement persists revision with alternatives and strips fake sectionId", async () => {
    const res = await stage35dMod.runWritingImprovement({
      text: "Worked on dashboards for regional sales teams and helped with weekly reporting.",
      action: "resume_bullets",
      contextHint: "Keep concise and grounded",
      record: saved,
      extractedDocument: extractedDoc,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      provider: mockProvider,
      repository: repo,
      maxInputChars: 120_000,
    });
    assert.equal(res.stale, false);
    assert.equal(res.revision.alternatives.length, 2);
    assert.equal(res.revision.droppedCitationsCount, 1);
    assert.equal(res.revision.citations.length, 1);
    assert.equal(res.revision.citations[0].quoteMatched, true);
    assert.ok(res.revision.groundedWarning);
    savedRevisionId = res.revision.id;
  });

  // 3. Explicit apply marks appliedAt without touching raw file
  await test("PATCH /api/documents/[id]/improve records appliedAt on saved revision", async () => {
    const res = await fetch(`${BASE_URL}/api/documents/${saved.id}/improve`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionId: savedRevisionId }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(body.revision.appliedAt);
  });

  // 4. Resume analysis verifies citations & persists
  await test("runResumeAnalysis audits resume, drops fake citations, and persists", async () => {
    const res = await stage35dMod.runResumeAnalysis({
      record: saved,
      extractedDocument: extractedDoc,
      targetRole: "Product Analyst",
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      provider: mockProvider,
      repository: repo,
      maxInputChars: 120_000,
    });
    assert.equal(res.droppedCitationsCount, 1);
    assert.deepEqual(res.data.missingSections, ["Education", "Summary / Headline"]);
    assert.equal(res.data.bulletImprovements.length, 1);
    assert.ok(res.data.groundedCaveat.includes("No metrics"));
  });

  // 5. Presentation outline verifies citations & persists
  await test("runPresentationOutline generates grounded slides + speaker notes and drops fake citation", async () => {
    const res = await stage35dMod.runPresentationOutline({
      record: saved,
      extractedDocument: extractedDoc,
      targetSlideCount: 6,
      audience: "Leadership",
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      provider: mockProvider,
      repository: repo,
      maxInputChars: 120_000,
    });
    assert.equal(res.droppedCitationsCount, 1);
    assert.equal(res.data.slides.length, 2);
    assert.ok(res.data.slides[0].speakerNotes.length > 0);
    assert.equal(res.data.slides[1].citations[0].quoteMatched, true);
  });

  // 6. Original file & extracted JSON remain byte-identical
  await test("integrity: original uploaded file & extracted JSON remain byte-identical", async () => {
    const rawHashAfter = createHash("sha256").update(await readFile(rawPath)).digest("hex");
    const extHashAfter = createHash("sha256").update(await readFile(extPath)).digest("hex");
    assert.equal(rawHashAfter, rawHashBefore);
    assert.equal(extHashAfter, extHashBefore);
  });

  // 7. Live GET /api/documents/[id]/analysis returns Stage 3.5d artifacts with stale=false
  await test("GET /api/documents/[id]/analysis returns resumeAnalysis, presentationOutline & writingRevisions", async () => {
    const res = await fetch(`${BASE_URL}/api/documents/${saved.id}/analysis`, {
      cache: "no-store",
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.analyses.resumeAnalysis.stale, false);
    assert.equal(body.analyses.presentationOutline.stale, false);
    assert.equal(body.writingRevisions.length, 1);
    assert.ok(body.writingRevisions[0].appliedAt);
    assert.equal(body.writingRevisions[0].stale, false);
  });

  // 8. Live GET /api/documents?includeAiStatus=true returns accurate AI overviews for My Documents
  await test("GET /api/documents?includeAiStatus=true populates My Documents AI statuses", async () => {
    const res = await fetch(`${BASE_URL}/api/documents?includeAiStatus=true`, {
      cache: "no-store",
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const overview = body.aiOverviews[saved.id];
    assert.ok(overview);
    assert.equal(overview.hasResumeAnalysis, true);
    assert.equal(overview.hasPresentationOutline, true);
    assert.equal(overview.writingRevisionsCount, 1);
    assert.equal(overview.aiReady, overview.aiConfigured);
  });

  // 9. Consent & validation enforcement across all 3 new POST endpoints
  await test("POST /improve, /resume-analyze & /presentation-outline enforce consent, bounds, and 404", async () => {
    for (const ep of [
      { path: "improve", payload: { text: "Sample text.", action: "clarity", consentConfirmed: false } },
      { path: "resume-analyze", payload: { consentConfirmed: false } },
      { path: "presentation-outline", payload: { targetSlideCount: 6, consentConfirmed: false } },
    ]) {
      const r = await fetch(`${BASE_URL}/api/documents/${saved.id}/${ep.path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ep.payload),
      });
      assert.equal(r.status, 400, `${ep.path} should reject missing consent`);
      assert.equal((await r.json()).error.code, "AI_CONSENT_REQUIRED");
    }

    const tooShort = await fetch(`${BASE_URL}/api/documents/${saved.id}/improve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Hi", action: "clarity", consentConfirmed: true }),
    });
    assert.equal(tooShort.status, 400);
    assert.equal((await tooShort.json()).error.code, "INVALID_WRITING_REQUEST");

    const badSlides = await fetch(`${BASE_URL}/api/documents/${saved.id}/presentation-outline`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetSlideCount: 50, consentConfirmed: true }),
    });
    assert.equal(badSlides.status, 400);

    const notFound = await fetch(
      `${BASE_URL}/api/documents/44444444-4444-4444-8444-444444444444/resume-analyze`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consentConfirmed: true }),
      }
    );
    assert.equal(notFound.status, 404);
  });

  // 10. Stale detection after extracted text changes
  await test("stale detection flags resumeAnalysis, presentationOutline & writingRevisions after source change", async () => {
    await repo.saveExtractionResult({
      id: saved.id,
      ownerId: repoMod.LOCAL_DEV_OWNER_ID,
      status: "extracted",
      extractionStatus: "extracted",
      stageNote: "Modified extraction",
      extractedDocument: {
        ...extractedDoc,
        extractedText: `${rawText}\n\nNew section added.`,
      },
    });
    const res = await fetch(`${BASE_URL}/api/documents/${saved.id}/analysis`, {
      cache: "no-store",
    });
    const body = await res.json();
    assert.equal(body.analyses.resumeAnalysis.stale, true);
    assert.equal(body.analyses.presentationOutline.stale, true);
    assert.equal(body.writingRevisions[0].stale, true);
  });

  console.log(`\nALL ${passed} STAGE 3.5d TESTS PASSED (MOCKED PROVIDER — NO LIVE GEMINI CALL)`);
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

