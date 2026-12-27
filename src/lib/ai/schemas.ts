import { z } from "zod";
import type {
  NormalizedDocument,
  NormalizedSection,
} from "@/lib/documents/types";

/**
 * Canonical citation anchor attached to grounded AI claims.
 */
export const aiCitationSchema = z.object({
  sectionId: z.string().min(1),
  index: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  pageNumber: z.number().int().positive().optional(),
  slideNumber: z.number().int().positive().optional(),
  textSource: z.enum(["native", "ocr", "none"]).optional(),
  ocrConfidence: z.number().min(0).max(100).optional(),
  quote: z.string().min(1).max(600),
  verified: z.boolean().optional(),
  quoteMatched: z.boolean().optional(),
});

export type AiCitation = z.infer<typeof aiCitationSchema>;

export const summaryAnalysisSchema = z.object({
  executiveSummary: z.string().min(1),
  mainTopic: z.string().optional(),
  objectives: z.array(z.string().min(1)).optional(),
  methodology: z.string().optional(),
  keyResults: z.array(z.string().min(1)).optional(),
  conclusions: z.string().optional(),
  bulletHighlights: z
    .array(
      z.object({
        point: z.string().min(1),
        citations: z.array(aiCitationSchema).default([]),
      })
    )
    .min(1),
  documentTypeNote: z.string().optional(),
  coverageCaveat: z.string().optional(),
});

export type SummaryAnalysis = z.infer<typeof summaryAnalysisSchema>;

export const keyFindingsAnalysisSchema = z.object({
  findings: z
    .array(
      z.object({
        statement: z.string().min(1),
        explanation: z.string().optional(),
        kind: z.enum(["source_fact", "ai_synthesis"]),
        citations: z.array(aiCitationSchema).default([]),
      })
    )
    .min(1),
  conclusions: z.array(
    z.object({
      statement: z.string().min(1),
      citations: z.array(aiCitationSchema).default([]),
    })
  ),
});

export type KeyFindingsAnalysis = z.infer<typeof keyFindingsAnalysisSchema>;

export const researchGapsAnalysisSchema = z.object({
  gaps: z.array(
    z.object({
      area: z.string().min(1),
      description: z.string().min(1),
      origin: z.enum(["explicitly_mentioned", "inferred"]).optional(),
      severity: z.enum(["high", "medium", "low"]),
      evidenceStatus: z.enum([
        "missing_citation",
        "unaddressed_question",
        "weak_support",
        "ocr_uncertainty",
      ]),
      suggestedAction: z.string().min(1),
      citations: z.array(aiCitationSchema).default([]),
    })
  ),
  limitationsNotedInSource: z.array(z.string()).default([]),
  futureDirections: z.array(z.string().min(1)).optional(),
});

export type ResearchGapsAnalysis = z.infer<typeof researchGapsAnalysisSchema>;

export const qaAnswerSchema = z.object({
  answerStatus: z.enum(["answered", "insufficient_evidence"]),
  answer: z.string().min(1),
  citations: z.array(aiCitationSchema).default([]),
  followUpSuggestions: z.array(z.string()).default([]),
  ocrCaveat: z.string().optional(),
});

export type QaAnswer = z.infer<typeof qaAnswerSchema>;

export const rewriteResultSchema = z.object({
  original: z.string().min(1),
  revised: z.string().min(1),
  rationale: z.string().min(1),
  changeType: z.enum([
    "clarity",
    "conciseness",
    "tone",
    "impact",
    "academic_rigor",
  ]),
  preservedFactsWarning: z.string().optional(),
});

export type RewriteResult = z.infer<typeof rewriteResultSchema>;

export const analysisKindSchema = z.enum([
  "summary",
  "key_findings",
  "research_gaps",
]);

export type AnalysisKind = z.infer<typeof analysisKindSchema>;

export const aiProvenanceSchema = z.object({
  provider: z.literal("gemini"),
  model: z.string().min(1),
  sourceSha256: z.string().min(1),
  analyzedAt: z.string().min(1),
  sectionsIncluded: z.array(z.string()),
  sectionsOmitted: z.array(z.string()),
  contextTruncated: z.boolean(),
  contextChars: z.number().int().nonnegative(),
  ocrPagesIncluded: z.array(z.number().int().positive()),
  droppedCitationsCount: z.number().int().nonnegative().optional(),
});

export type AiProvenance = z.infer<typeof aiProvenanceSchema>;

export const analyzeRequestSchema = z.object({
  type: analysisKindSchema,
  consentConfirmed: z.literal(true),
});

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

export const askRequestSchema = z.object({
  question: z.string().trim().min(2).max(2000),
  consentConfirmed: z.literal(true),
});

export type AskRequest = z.infer<typeof askRequestSchema>;

export const qaStreamMetaSchema = z.object({
  answerStatus: z.enum(["answered", "insufficient_evidence"]),
  citations: z.array(aiCitationSchema).default([]),
  followUpSuggestions: z.array(z.string().min(1).max(240)).max(4).default([]),
  ocrCaveat: z.string().optional(),
});

export type QaStreamMeta = z.infer<typeof qaStreamMetaSchema>;

export const qaTurnSchema = z.object({
  id: z.string().uuid(),
  question: z.string().min(1),
  answer: z.string().min(1),
  answerStatus: z.enum(["answered", "insufficient_evidence"]),
  citations: z.array(aiCitationSchema).default([]),
  followUpSuggestions: z.array(z.string()).default([]),
  ocrCaveat: z.string().optional(),
  droppedCitationsCount: z.number().int().nonnegative().default(0),
  sourceSha256: z.string().min(1),
  provider: z.literal("gemini"),
  model: z.string().min(1),
  sectionsIncluded: z.array(z.string()).default([]),
  contextTruncated: z.boolean().default(false),
  ocrPagesIncluded: z.array(z.number().int().positive()).default([]),
  createdAt: z.string().min(1),
});

export type QaTurn = z.infer<typeof qaTurnSchema>;

export const documentQaHistorySchema = z.object({
  documentId: z.string().uuid(),
  ownerId: z.string().min(1),
  turns: z.array(qaTurnSchema).default([]),
  updatedAt: z.string().min(1),
});

export type DocumentQaHistory = z.infer<typeof documentQaHistorySchema>;

// ===== Stage 3.5d — Writing Improvement, Resume Analysis & Presentation Outlines =====

export const writingActionSchema = z.enum([
  "grammar",
  "rewrite_professional",
  "rewrite_academic",
  "rewrite_simple",
  "clarity",
  "expand",
  "shorten",
  "resume_bullets",
]);

export type WritingAction = z.infer<typeof writingActionSchema>;

export const writingImproveRequestSchema = z.object({
  text: z.string().trim().min(5).max(8000),
  action: writingActionSchema,
  consentConfirmed: z.literal(true),
  contextHint: z.string().trim().max(500).optional(),
  includeAlternatives: z.boolean().default(true),
});

export type WritingImproveRequest = z.infer<typeof writingImproveRequestSchema>;

export const writingImproveModelOutputSchema = z.object({
  improved: z.string().min(1),
  alternatives: z.array(z.string().min(1)).max(3).default([]),
  changeSummary: z.string().min(1),
  groundedWarning: z.string().optional(),
  citations: z.array(aiCitationSchema).default([]),
});

export type WritingImproveModelOutput = z.infer<
  typeof writingImproveModelOutputSchema
>;

export const savedWritingRevisionSchema = z.object({
  id: z.string().uuid(),
  action: writingActionSchema,
  original: z.string().min(1),
  improved: z.string().min(1),
  alternatives: z.array(z.string()).default([]),
  changeSummary: z.string().min(1),
  groundedWarning: z.string().optional(),
  citations: z.array(aiCitationSchema).default([]),
  droppedCitationsCount: z.number().int().nonnegative().default(0),
  contextHint: z.string().optional(),
  appliedAt: z.string().optional(),
  createdAt: z.string().min(1),
  sourceSha256: z.string().optional(),
  provider: z.literal("gemini"),
  model: z.string().min(1),
});

export type SavedWritingRevision = z.infer<typeof savedWritingRevisionSchema>;

export const resumeAnalyzeRequestSchema = z.object({
  consentConfirmed: z.literal(true),
  targetRole: z.string().trim().max(200).optional(),
  jobDescription: z.string().trim().max(4000).optional(),
});

export type ResumeAnalyzeRequest = z.infer<typeof resumeAnalyzeRequestSchema>;

export const resumeAnalysisSchema = z.object({
  overallAssessment: z.string().min(1),
  detectedSections: z.array(z.string().min(1)).default([]),
  missingSections: z.array(z.string().min(1)).default([]),
  weakDescriptions: z
    .array(
      z.object({
        originalSnippet: z.string().min(1),
        issue: z.string().min(1),
        suggestion: z.string().min(1),
        citations: z.array(aiCitationSchema).default([]),
      })
    )
    .default([]),
  bulletImprovements: z
    .array(
      z.object({
        original: z.string().min(1),
        improved: z.string().min(1),
        rationale: z.string().min(1),
        citations: z.array(aiCitationSchema).default([]),
      })
    )
    .default([]),
  skillsSuggestions: z.array(z.string().min(1)).default([]),
  experienceSuggestions: z.array(z.string().min(1)).default([]),
  achievementSuggestions: z.array(z.string().min(1)).default([]),
  roleAlignmentNote: z.string().optional(),
  groundedCaveat: z.string().min(1),
});

export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;

export const presentationOutlineRequestSchema = z.object({
  consentConfirmed: z.literal(true),
  targetSlideCount: z.number().int().min(3).max(20).default(8),
  audience: z.string().trim().max(200).optional(),
  focus: z.string().trim().max(500).optional(),
});

export type PresentationOutlineRequest = z.infer<
  typeof presentationOutlineRequestSchema
>;

export const presentationOutlineSchema = z.object({
  deckTitle: z.string().min(1),
  executiveAngle: z.string().min(1),
  summaryNote: z.string().min(1),
  slides: z
    .array(
      z.object({
        slideNumber: z.number().int().positive(),
        title: z.string().min(1),
        bullets: z.array(z.string().min(1)).min(1).max(6),
        visualSuggestion: z.string().optional(),
        speakerNotes: z.string().min(1),
        citations: z.array(aiCitationSchema).default([]),
      })
    )
    .min(1),
  groundedCaveat: z.string().optional(),
});

export type PresentationOutline = z.infer<typeof presentationOutlineSchema>;

/**
 * Private persisted analysis record stored at `.inquilla-data/analysis/<documentId>.json`.
 * Never modifies original files or extracted JSON.
 */
export const documentAnalysisRecordSchema = z.object({
  documentId: z.string().uuid(),
  ownerId: z.string().min(1),
  summary: z
    .object({
      data: summaryAnalysisSchema,
      provenance: aiProvenanceSchema,
    })
    .optional(),
  keyFindings: z
    .object({
      data: keyFindingsAnalysisSchema,
      provenance: aiProvenanceSchema,
    })
    .optional(),
  researchGaps: z
    .object({
      data: researchGapsAnalysisSchema,
      provenance: aiProvenanceSchema,
    })
    .optional(),
  resumeAnalysis: z
    .object({
      data: resumeAnalysisSchema,
      provenance: aiProvenanceSchema,
    })
    .optional(),
  presentationOutline: z
    .object({
      data: presentationOutlineSchema,
      provenance: aiProvenanceSchema,
    })
    .optional(),
  writingRevisions: z.array(savedWritingRevisionSchema).optional(),
  updatedAt: z.string().min(1),
});

export type DocumentAnalysisRecord = z.infer<
  typeof documentAnalysisRecordSchema
>;

function flattenSectionMap(
  nodes: NormalizedSection[],
  map = new Map<string, NormalizedSection>()
): Map<string, NormalizedSection> {
  for (const node of nodes) {
    map.set(node.id, node);
    if (node.children && node.children.length > 0) {
      flattenSectionMap(node.children, map);
    }
  }
  return map;
}

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function sectionFullText(section: NormalizedSection): string {
  const parts: string[] = [section.title, ...section.paragraphs];
  if (section.lists) {
    for (const l of section.lists) parts.push(...l.items);
  }
  if (section.tables) {
    for (const t of section.tables) {
      if (t.headers) parts.push(...t.headers);
      for (const row of t.rows) parts.push(...row);
    }
  }
  if (section.codeBlocks) {
    for (const c of section.codeBlocks) parts.push(c.code);
  }
  if (section.speakerNotes) parts.push(section.speakerNotes);
  return parts.join(" ");
}

/**
 * Verifies AI-returned citations strictly against the real `NormalizedDocument`.
 * - Drops hallucinated `sectionId`s that do not exist in the document.
 * - Enriches surviving citations with authoritative page/slide/source/OCR metadata.
 * - Sets `quoteMatched` honestly by checking whether the quoted snippet appears in that section.
 */
export function verifyCitations(
  citations: AiCitation[],
  document: NormalizedDocument
): {
  verified: AiCitation[];
  droppedCount: number;
} {
  const sectionMap = flattenSectionMap(document.sections);
  const verified: AiCitation[] = [];
  let droppedCount = 0;

  for (const cite of citations) {
    const realSection = sectionMap.get(cite.sectionId);
    if (!realSection) {
      droppedCount++;
      continue;
    }

    const haystack = normalizeForMatch(sectionFullText(realSection));
    const needle = normalizeForMatch(cite.quote);
    const quoteMatched =
      needle.length >= 6 ? haystack.includes(needle) : false;

    verified.push({
      sectionId: realSection.id,
      index: realSection.index,
      title: realSection.title,
      pageNumber: realSection.pageNumber,
      slideNumber: realSection.slideNumber,
      textSource: realSection.textSource,
      ocrConfidence: realSection.ocrConfidence,
      quote: cite.quote.trim(),
      verified: true,
      quoteMatched,
    });
  }

  return { verified, droppedCount };
}

