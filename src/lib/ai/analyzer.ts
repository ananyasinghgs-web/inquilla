import { createHash } from "node:crypto";
import type { DocumentRepository } from "@/lib/documents/repository";
import type {
  DocumentRecord,
  NormalizedDocument,
} from "@/lib/documents/types";
import { buildDocumentContext } from "./contextBuilder";
import { buildAnalysisPrompt } from "./prompts";
import type { AiProvider } from "./provider";
import {
  keyFindingsAnalysisSchema,
  researchGapsAnalysisSchema,
  summaryAnalysisSchema,
  verifyCitations,
  type AiCitation,
  type AiProvenance,
  type AnalysisKind,
  type DocumentAnalysisRecord,
  type KeyFindingsAnalysis,
  type ResearchGapsAnalysis,
  type SummaryAnalysis,
} from "./schemas";

/**
 * Computes a deterministic fingerprint over BOTH the raw file SHA-256 and
 * the extracted text content so either file replacement OR post-upload OCR
 * automatically flags prior analyses as potentially outdated (stale).
 */
export function computeSourceFingerprint(
  record: Pick<DocumentRecord, "sha256">,
  extracted: Pick<NormalizedDocument, "extractedText">
): string {
  return createHash("sha256")
    .update(record.sha256)
    .update("\0")
    .update(extracted.extractedText)
    .digest("hex");
}

export function isProvenanceStale(
  provenance: Pick<AiProvenance, "sourceSha256"> | undefined,
  currentSourceSha256: string | null
): boolean {
  if (!provenance || !currentSourceSha256) return false;
  return provenance.sourceSha256 !== currentSourceSha256;
}

function verifyCitationList(
  citations: AiCitation[],
  document: NormalizedDocument
): { verified: AiCitation[]; dropped: number } {
  const res = verifyCitations(citations, document);
  return { verified: res.verified, dropped: res.droppedCount };
}

function verifySummaryCitations(
  data: SummaryAnalysis,
  document: NormalizedDocument
): { data: SummaryAnalysis; droppedCount: number } {
  let droppedCount = 0;
  const bulletHighlights = data.bulletHighlights.map((item) => {
    const { verified, dropped } = verifyCitationList(item.citations, document);
    droppedCount += dropped;
    return { ...item, citations: verified };
  });
  return { data: { ...data, bulletHighlights }, droppedCount };
}

function verifyKeyFindingsCitations(
  data: KeyFindingsAnalysis,
  document: NormalizedDocument
): { data: KeyFindingsAnalysis; droppedCount: number } {
  let droppedCount = 0;
  const findings = data.findings.map((f) => {
    const { verified, dropped } = verifyCitationList(f.citations, document);
    droppedCount += dropped;
    return { ...f, citations: verified };
  });
  const conclusions = data.conclusions.map((c) => {
    const { verified, dropped } = verifyCitationList(c.citations, document);
    droppedCount += dropped;
    return { ...c, citations: verified };
  });
  return { data: { findings, conclusions }, droppedCount };
}

function verifyResearchGapsCitations(
  data: ResearchGapsAnalysis,
  document: NormalizedDocument
): { data: ResearchGapsAnalysis; droppedCount: number } {
  let droppedCount = 0;
  const gaps = data.gaps.map((g) => {
    const { verified, dropped } = verifyCitationList(g.citations, document);
    droppedCount += dropped;
    return { ...g, citations: verified };
  });
  return { data: { ...data, gaps }, droppedCount };
}

export interface RunDocumentAnalysisInput {
  type: AnalysisKind;
  record: DocumentRecord;
  extractedDocument: NormalizedDocument;
  ownerId: string;
  provider: AiProvider;
  repository: DocumentRepository;
  maxInputChars: number;
}

export interface RunDocumentAnalysisResult {
  type: AnalysisKind;
  data: SummaryAnalysis | KeyFindingsAnalysis | ResearchGapsAnalysis;
  provenance: AiProvenance;
  droppedCitationsCount: number;
  stale: false;
}

/**
 * Orchestrates one grounded, citation-verified analysis run and persists ONLY
 * into `.inquilla-data/analysis/<documentId>.json`.
 * Never modifies original uploaded files or extracted JSON.
 */
export async function runDocumentAnalysis(
  input: RunDocumentAnalysisInput
): Promise<RunDocumentAnalysisResult> {
  const {
    type,
    record,
    extractedDocument,
    ownerId,
    provider,
    repository,
    maxInputChars,
  } = input;

  const ctx = buildDocumentContext(extractedDocument, { maxInputChars });
  const { systemInstruction, userPrompt } = buildAnalysisPrompt(type, ctx);
  const sourceSha256 = computeSourceFingerprint(record, extractedDocument);
  const analyzedAt = new Date().toISOString();

  const existingRecord =
    (await repository.getAnalysisRecord(record.id, ownerId)) ??
    ({
      documentId: record.id,
      ownerId,
      updatedAt: analyzedAt,
    } satisfies DocumentAnalysisRecord);

  let droppedCitationsCount = 0;
  let resultData: SummaryAnalysis | KeyFindingsAnalysis | ResearchGapsAnalysis;
  let provenance: AiProvenance;

  if (type === "summary") {
    const gen = await provider.generateStructured({
      systemInstruction,
      userPrompt,
      schema: summaryAnalysisSchema,
      temperature: 0.2,
    });
    const checked = verifySummaryCitations(gen.data, extractedDocument);
    droppedCitationsCount = checked.droppedCount;
    resultData = checked.data;
    provenance = {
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
    await repository.saveAnalysisRecord(record.id, ownerId, {
      ...existingRecord,
      summary: { data: checked.data, provenance },
      updatedAt: analyzedAt,
    });
  } else if (type === "key_findings") {
    const gen = await provider.generateStructured({
      systemInstruction,
      userPrompt,
      schema: keyFindingsAnalysisSchema,
      temperature: 0.2,
    });
    const checked = verifyKeyFindingsCitations(gen.data, extractedDocument);
    droppedCitationsCount = checked.droppedCount;
    resultData = checked.data;
    provenance = {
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
    await repository.saveAnalysisRecord(record.id, ownerId, {
      ...existingRecord,
      keyFindings: { data: checked.data, provenance },
      updatedAt: analyzedAt,
    });
  } else {
    const gen = await provider.generateStructured({
      systemInstruction,
      userPrompt,
      schema: researchGapsAnalysisSchema,
      temperature: 0.2,
    });
    const checked = verifyResearchGapsCitations(gen.data, extractedDocument);
    droppedCitationsCount = checked.droppedCount;
    resultData = checked.data;
    provenance = {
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
    await repository.saveAnalysisRecord(record.id, ownerId, {
      ...existingRecord,
      researchGaps: { data: checked.data, provenance },
      updatedAt: analyzedAt,
    });
  }

  return {
    type,
    data: resultData,
    provenance,
    droppedCitationsCount,
    stale: false,
  };
}

