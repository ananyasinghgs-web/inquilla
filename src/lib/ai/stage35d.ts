import { randomUUID } from "node:crypto";
import type { DocumentRepository } from "@/lib/documents/repository";
import type {
  DocumentRecord,
  NormalizedDocument,
} from "@/lib/documents/types";
import { computeSourceFingerprint } from "./analyzer";
import { buildDocumentContext } from "./contextBuilder";
import {
  buildPresentationOutlinePrompt,
  buildResumeAnalysisPrompt,
  buildWritingImprovePrompt,
} from "./prompts";
import type { AiProvider } from "./provider";
import {
  presentationOutlineSchema,
  resumeAnalysisSchema,
  verifyCitations,
  writingImproveModelOutputSchema,
  type AiProvenance,
  type DocumentAnalysisRecord,
  type PresentationOutline,
  type ResumeAnalysis,
  type SavedWritingRevision,
  type WritingAction,
} from "./schemas";

const MAX_SAVED_REVISIONS_PER_DOC = 20;

async function getOrInitAnalysisRecord(
  repository: DocumentRepository,
  documentId: string,
  ownerId: string,
  now: string
): Promise<DocumentAnalysisRecord> {
  return (
    (await repository.getAnalysisRecord(documentId, ownerId)) ?? {
      documentId,
      ownerId,
      updatedAt: now,
    }
  );
}

/**
 * Runs grounded Gemini writing improvement / rewriting (Stage 3.5d)
 * and appends the saved revision privately into `.inquilla-data/analysis/<documentId>.json`.
 * Never modifies original uploaded files or extracted JSON.
 */
export async function runWritingImprovement(params: {
  text: string;
  action: WritingAction;
  contextHint?: string;
  includeAlternatives?: boolean;
  record: DocumentRecord;
  extractedDocument: NormalizedDocument | null;
  ownerId: string;
  provider: AiProvider;
  repository: DocumentRepository;
  maxInputChars: number;
}): Promise<{
  revision: SavedWritingRevision;
  stale: false;
}> {
  const {
    text,
    action,
    contextHint,
    includeAlternatives = true,
    record,
    extractedDocument,
    ownerId,
    provider,
    repository,
    maxInputChars,
  } = params;

  const ctx = extractedDocument
    ? buildDocumentContext(extractedDocument, {
      maxInputChars: Math.min(maxInputChars, 60_000),
      query: text.slice(0, 400),
    })
    : null;

  const { systemInstruction, userPrompt } = buildWritingImprovePrompt({
    text,
    action,
    contextHint,
    includeAlternatives,
    ctx,
  });

  const gen = await provider.generateStructured({
    systemInstruction,
    userPrompt,
    schema: writingImproveModelOutputSchema,
    temperature: action === "grammar" || action === "shorten" ? 0.15 : 0.3,
  });

  const checked = extractedDocument
    ? verifyCitations(gen.data.citations, extractedDocument)
    : { verified: [], droppedCount: gen.data.citations.length };

  const createdAt = new Date().toISOString();
  const sourceSha256 = extractedDocument
    ? computeSourceFingerprint(record, extractedDocument)
    : undefined;

  const revision: SavedWritingRevision = {
    id: randomUUID(),
    action,
    original: text.trim(),
    improved: gen.data.improved.trim(),
    alternatives: gen.data.alternatives.map((a) => a.trim()).filter(Boolean),
    changeSummary: gen.data.changeSummary.trim(),
    groundedWarning: gen.data.groundedWarning?.trim() || undefined,
    citations: checked.verified,
    droppedCitationsCount: checked.droppedCount,
    contextHint: contextHint?.trim() || undefined,
    createdAt,
    sourceSha256,
    provider: gen.provider,
    model: gen.model,
  };

  const existing = await getOrInitAnalysisRecord(
    repository,
    record.id,
    ownerId,
    createdAt
  );
  const nextRevisions = [revision, ...(existing.writingRevisions ?? [])].slice(
    0,
    MAX_SAVED_REVISIONS_PER_DOC
  );

  await repository.saveAnalysisRecord(record.id, ownerId, {
    ...existing,
    writingRevisions: nextRevisions,
    updatedAt: createdAt,
  });

  return { revision, stale: false };
}

/**
 * Marks a saved writing revision as explicitly applied by the user (in draft tracking only;
 * never modifies the original uploaded file).
 */
export async function markWritingRevisionApplied(params: {
  documentId: string;
  revisionId: string;
  ownerId: string;
  repository: DocumentRepository;
}): Promise<SavedWritingRevision | null> {
  const { documentId, revisionId, ownerId, repository } = params;
  const existing = await repository.getAnalysisRecord(documentId, ownerId);
  if (!existing || !existing.writingRevisions) return null;

  const now = new Date().toISOString();
  let matched: SavedWritingRevision | null = null;
  const nextRevisions = existing.writingRevisions.map((rev) => {
    if (rev.id === revisionId) {
      matched = { ...rev, appliedAt: now };
      return matched;
    }
    return rev;
  });

  if (!matched) return null;

  await repository.saveAnalysisRecord(documentId, ownerId, {
    ...existing,
    writingRevisions: nextRevisions,
    updatedAt: now,
  });

  return matched;
}

/**
 * Runs grounded Resume Studio analysis without inventing qualifications, experience, or metrics.
 */
export async function runResumeAnalysis(params: {
  record: DocumentRecord;
  extractedDocument: NormalizedDocument;
  targetRole?: string;
  jobDescription?: string;
  ownerId: string;
  provider: AiProvider;
  repository: DocumentRepository;
  maxInputChars: number;
}): Promise<{
  data: ResumeAnalysis;
  provenance: AiProvenance;
  droppedCitationsCount: number;
  stale: false;
}> {
  const {
    record,
    extractedDocument,
    targetRole,
    jobDescription,
    ownerId,
    provider,
    repository,
    maxInputChars,
  } = params;

  const ctx = buildDocumentContext(extractedDocument, { maxInputChars });
  const { systemInstruction, userPrompt } = buildResumeAnalysisPrompt({
    ctx,
    targetRole,
    jobDescription,
  });

  const gen = await provider.generateStructured({
    systemInstruction,
    userPrompt,
    schema: resumeAnalysisSchema,
    temperature: 0.2,
  });

  let droppedCitationsCount = 0;
  const weakDescriptions = gen.data.weakDescriptions.map((item) => {
    const check = verifyCitations(item.citations, extractedDocument);
    droppedCitationsCount += check.droppedCount;
    return { ...item, citations: check.verified };
  });
  const bulletImprovements = gen.data.bulletImprovements.map((item) => {
    const check = verifyCitations(item.citations, extractedDocument);
    droppedCitationsCount += check.droppedCount;
    return { ...item, citations: check.verified };
  });

  const verifiedData: ResumeAnalysis = {
    ...gen.data,
    weakDescriptions,
    bulletImprovements,
  };

  const analyzedAt = new Date().toISOString();
  const sourceSha256 = computeSourceFingerprint(record, extractedDocument);
  const provenance: AiProvenance = {
    provider: gen.provider,
    model: gen.model,
    sourceSha256,
    analyzedAt,
    sectionsIncluded: ctx.includedSectionIds,
    sectionsOmitted: ctx.omittedSectionIds,
    contextTruncated: ctx.truncated,
    contextChars: ctx.totalChars,
    ocrPagesIncluded: ctx.ocrPagesIncluded,
    droppedCitationsCount,
  };

  const existing = await getOrInitAnalysisRecord(
    repository,
    record.id,
    ownerId,
    analyzedAt
  );
  await repository.saveAnalysisRecord(record.id, ownerId, {
    ...existing,
    resumeAnalysis: { data: verifiedData, provenance },
    updatedAt: analyzedAt,
  });

  return { data: verifiedData, provenance, droppedCitationsCount, stale: false };
}

/**
 * Generates a grounded slide-by-slide presentation outline + speaker notes
 * from an uploaded document. Does NOT claim a binary PPTX file was generated.
 */
export async function runPresentationOutline(params: {
  record: DocumentRecord;
  extractedDocument: NormalizedDocument;
  targetSlideCount: number;
  audience?: string;
  focus?: string;
  ownerId: string;
  provider: AiProvider;
  repository: DocumentRepository;
  maxInputChars: number;
}): Promise<{
  data: PresentationOutline;
  provenance: AiProvenance;
  droppedCitationsCount: number;
  stale: false;
}> {
  const {
    record,
    extractedDocument,
    targetSlideCount,
    audience,
    focus,
    ownerId,
    provider,
    repository,
    maxInputChars,
  } = params;

  const ctx = buildDocumentContext(extractedDocument, { maxInputChars });
  const { systemInstruction, userPrompt } = buildPresentationOutlinePrompt({
    ctx,
    targetSlideCount,
    audience,
    focus,
  });

  const gen = await provider.generateStructured({
    systemInstruction,
    userPrompt,
    schema: presentationOutlineSchema,
    temperature: 0.25,
  });

  let droppedCitationsCount = 0;
  const slides = gen.data.slides.map((slide, idx) => {
    const check = verifyCitations(slide.citations, extractedDocument);
    droppedCitationsCount += check.droppedCount;
    return {
      ...slide,
      slideNumber: idx + 1,
      citations: check.verified,
    };
  });

  const verifiedData: PresentationOutline = {
    ...gen.data,
    slides,
  };

  const analyzedAt = new Date().toISOString();
  const sourceSha256 = computeSourceFingerprint(record, extractedDocument);
  const provenance: AiProvenance = {
    provider: gen.provider,
    model: gen.model,
    sourceSha256,
    analyzedAt,
    sectionsIncluded: ctx.includedSectionIds,
    sectionsOmitted: ctx.omittedSectionIds,
    contextTruncated: ctx.truncated,
    contextChars: ctx.totalChars,
    ocrPagesIncluded: ctx.ocrPagesIncluded,
    droppedCitationsCount,
  };

  const existing = await getOrInitAnalysisRecord(
    repository,
    record.id,
    ownerId,
    analyzedAt
  );
  await repository.saveAnalysisRecord(record.id, ownerId, {
    ...existing,
    presentationOutline: { data: verifiedData, provenance },
    updatedAt: analyzedAt,
  });

  return { data: verifiedData, provenance, droppedCitationsCount, stale: false };
}

