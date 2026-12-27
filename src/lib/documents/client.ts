"use client";

import { useCallback, useEffect, useState } from "react";
import type { SelectedLocalFile } from "@/components/app/FileUploadZone";
import type {
  AiProvenance,
  AnalysisKind,
  KeyFindingsAnalysis,
  PresentationOutline,
  QaTurn,
  ResearchGapsAnalysis,
  ResumeAnalysis,
  SavedWritingRevision,
  SummaryAnalysis,
  WritingAction,
} from "@/lib/ai/schemas";
import type {
  DocumentExtractionState,
  DocumentStatus,
  DocumentStudio,
  NormalizedDocument,
  PublicDocumentDTO,
} from "./types";

/**
 * Safely normalizes legacy extraction statuses stored in pre-Stage-3.2 metadata
 * (such as `"pending_stage_3_2"`) without crashing or falsely claiming extraction.
 */
export function normalizeExtractionStatus(
  raw: string | undefined
): DocumentExtractionState {
  switch (raw) {
    case "extracted":
    case "needs_ocr":
    case "partial":
    case "extracting":
    case "failed":
    case "pending":
      return raw;
    case "pending_stage_3_2":
    default:
      return "pending";
  }
}

export function isLegacyPendingDocument(doc: {
  extractionStatus?: string;
  status?: DocumentStatus;
}): boolean {
  return (
    doc.extractionStatus === "pending_stage_3_2" ||
    (doc.status === "uploaded" && normalizeExtractionStatus(doc.extractionStatus) === "pending")
  );
}

/**
 * Formats an ISO timestamp into a concise, readable local string.
 */
export function formatDocumentTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Maps a persisted `PublicDocumentDTO` returned by `/api/documents`
 * into the `SelectedLocalFile` view model rendered by `FileUploadZone`.
 */
export function mapPublicDocumentToSelectedFile(
  doc: PublicDocumentDTO
): SelectedLocalFile {
  const normalizedExtraction = normalizeExtractionStatus(doc.extractionStatus);
  const summary = doc.extractionSummary
    ? {
        ...doc.extractionSummary,
        extractionStatus: normalizeExtractionStatus(
          doc.extractionSummary.extractionStatus
        ),
      }
    : undefined;

  return {
    id: `persisted-${doc.id}`,
    name: doc.originalName,
    size: doc.sizeBytes,
    type: doc.detectedMime,
    addedAt: `Uploaded ${formatDocumentTimestamp(doc.createdAt)}`,
    documentId: doc.id,
    sha256Prefix: doc.sha256Prefix,
    status: doc.status,
    extractionStatus: normalizedExtraction,
    extractionSummary: summary,
    progress: 100,
    stageNote: doc.stageNote,
    error: doc.error,
    isPersisted: true,
    createdAt: doc.createdAt,
  };
}

/**
 * Removes duplicate entries referring to the same server `documentId`,
 * keeping the first (most up-to-date) occurrence.
 */
export function dedupeSelectedFiles(
  items: SelectedLocalFile[]
): SelectedLocalFile[] {
  const seenDocIds = new Set<string>();
  const seenLocalIds = new Set<string>();
  const result: SelectedLocalFile[] = [];

  for (const item of items) {
    if (item.documentId) {
      if (seenDocIds.has(item.documentId)) continue;
      seenDocIds.add(item.documentId);
    } else {
      if (seenLocalIds.has(item.id)) continue;
      seenLocalIds.add(item.id);
    }
    result.push(item);
  }

  return result;
}

export interface ListDocumentsApiResponse {
  ok: boolean;
  documents?: PublicDocumentDTO[];
  error?: { code?: string; message?: string };
}

export interface DocumentDetailApiResponse {
  ok: boolean;
  document?: PublicDocumentDTO;
  extractedContent?: NormalizedDocument | null;
  error?: { code?: string; message?: string };
}

export async function fetchPersistedDocuments(
  studio?: DocumentStudio,
  signal?: AbortSignal
): Promise<PublicDocumentDTO[]> {
  const url = studio
    ? `/api/documents?studio=${encodeURIComponent(studio)}`
    : "/api/documents";

  const response = await fetch(url, {
    cache: "no-store",
    signal,
  });

  let payload: ListDocumentsApiResponse;
  try {
    payload = (await response.json()) as ListDocumentsApiResponse;
  } catch {
    throw new Error("Server returned an unreadable document list response.");
  }

  if (!response.ok || !payload.ok || !Array.isArray(payload.documents)) {
    throw new Error(
      payload.error?.message ?? "Could not load saved documents from the server."
    );
  }

  return payload.documents;
}

export async function fetchDocumentWithContent(
  id: string,
  signal?: AbortSignal
): Promise<{
  document: PublicDocumentDTO;
  extractedContent: NormalizedDocument | null;
}> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(id)}?includeContent=true`,
    {
      cache: "no-store",
      signal,
    }
  );

  let payload: DocumentDetailApiResponse;
  try {
    payload = (await response.json()) as DocumentDetailApiResponse;
  } catch {
    throw new Error("Server returned an unreadable document detail response.");
  }

  if (!response.ok || !payload.ok || !payload.document) {
    throw new Error(
      payload.error?.message ?? "Could not load extracted document content."
    );
  }

  return {
    document: payload.document,
    extractedContent: payload.extractedContent ?? null,
  };
}

export async function triggerDocumentOcr(
  id: string,
  language = "eng"
): Promise<{
  document: PublicDocumentDTO;
  extractedContent: NormalizedDocument;
}> {
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}/ocr`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language }),
    cache: "no-store",
  });

  let payload: DocumentDetailApiResponse;
  try {
    payload = (await response.json()) as DocumentDetailApiResponse;
  } catch {
    throw new Error("Server returned an unreadable OCR response.");
  }

  if (
    !response.ok ||
    !payload.ok ||
    !payload.document ||
    !payload.extractedContent
  ) {
    throw new Error(
      payload.error?.message ?? "OCR processing failed on this PDF."
    );
  }

  return {
    document: payload.document,
    extractedContent: payload.extractedContent,
  };
}

export interface StoredAnalysisEntry<T> {
  data: T;
  provenance: AiProvenance;
  stale: boolean;
}

export interface StoredWritingRevision extends SavedWritingRevision {
  stale?: boolean;
}

export interface DocumentAiOverview {
  aiConfigured: boolean;
  aiReady: boolean;
  hasSummary: boolean;
  hasKeyFindings: boolean;
  hasResearchGaps: boolean;
  hasResumeAnalysis: boolean;
  hasPresentationOutline: boolean;
  writingRevisionsCount: number;
  qaTurnsCount: number;
  summarySnippet: string | null;
  updatedAt: string | null;
}

export interface DocumentAnalysesResponse {
  ok: boolean;
  documentId?: string;
  currentSourceSha256?: string | null;
  analyses?: {
    summary: StoredAnalysisEntry<SummaryAnalysis> | null;
    keyFindings: StoredAnalysisEntry<KeyFindingsAnalysis> | null;
    researchGaps: StoredAnalysisEntry<ResearchGapsAnalysis> | null;
    resumeAnalysis?: StoredAnalysisEntry<ResumeAnalysis> | null;
    presentationOutline?: StoredAnalysisEntry<PresentationOutline> | null;
  };
  writingRevisions?: StoredWritingRevision[];
  updatedAt?: string | null;
  error?: { code?: string; message?: string };
}

export interface AiStatusResponse {
  ok: boolean;
  configured: boolean;
  provider: "gemini";
  model: string;
  maxInputChars: number;
  missingConfigMessage?: string;
}

export async function fetchAiStatus(
  signal?: AbortSignal
): Promise<AiStatusResponse> {
  const response = await fetch("/api/ai/status", {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error("Could not check server AI configuration status.");
  }
  return (await response.json()) as AiStatusResponse;
}

export async function fetchDocumentAnalyses(
  id: string,
  signal?: AbortSignal
): Promise<DocumentAnalysesResponse> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(id)}/analysis`,
    {
      cache: "no-store",
      signal,
    }
  );
  let payload: DocumentAnalysesResponse;
  try {
    payload = (await response.json()) as DocumentAnalysesResponse;
  } catch {
    throw new Error("Server returned an unreadable analysis response.");
  }
  if (!response.ok || !payload.ok) {
    throw new Error(
      payload.error?.message ?? "Could not load saved AI analysis."
    );
  }
  return payload;
}

export async function runDocumentAnalysisRequest(
  id: string,
  type: AnalysisKind,
  consentConfirmed: true
): Promise<{
  type: AnalysisKind;
  data: SummaryAnalysis | KeyFindingsAnalysis | ResearchGapsAnalysis;
  provenance: AiProvenance;
  stale: boolean;
  droppedCitationsCount: number;
}> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(id)}/analyze`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, consentConfirmed }),
      cache: "no-store",
    }
  );
  let payload: {
    ok?: boolean;
    type?: AnalysisKind;
    data?: SummaryAnalysis | KeyFindingsAnalysis | ResearchGapsAnalysis;
    provenance?: AiProvenance;
    stale?: boolean;
    droppedCitationsCount?: number;
    error?: { code?: string; message?: string };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("Server returned an unreadable AI analysis response.");
  }
  if (!response.ok || !payload.ok || !payload.data || !payload.provenance) {
    throw new Error(
      payload.error?.message ?? "AI analysis failed. Please try again."
    );
  }
  return {
    type: payload.type ?? type,
    data: payload.data,
    provenance: payload.provenance,
    stale: Boolean(payload.stale),
    droppedCitationsCount: payload.droppedCitationsCount ?? 0,
  };
}

export async function runWritingImprovementRequest(params: {
  id: string;
  text: string;
  action: WritingAction;
  consentConfirmed: true;
  contextHint?: string;
  includeAlternatives?: boolean;
}): Promise<{ revision: StoredWritingRevision; stale: false }> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(params.id)}/improve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: params.text,
        action: params.action,
        consentConfirmed: params.consentConfirmed,
        contextHint: params.contextHint,
        includeAlternatives: params.includeAlternatives ?? true,
      }),
      cache: "no-store",
    }
  );
  let payload: {
    ok?: boolean;
    revision?: StoredWritingRevision;
    error?: { message?: string };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("Server returned an unreadable writing improvement response.");
  }
  if (!response.ok || !payload.ok || !payload.revision) {
    throw new Error(
      payload.error?.message ?? "Writing improvement failed. Please try again."
    );
  }
  return { revision: payload.revision, stale: false };
}

export async function markWritingRevisionAppliedRequest(
  documentId: string,
  revisionId: string
): Promise<StoredWritingRevision> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(documentId)}/improve`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionId }),
      cache: "no-store",
    }
  );
  let payload: {
    ok?: boolean;
    revision?: StoredWritingRevision;
    error?: { message?: string };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("Server returned an unreadable revision update response.");
  }
  if (!response.ok || !payload.ok || !payload.revision) {
    throw new Error(
      payload.error?.message ?? "Could not record applied revision."
    );
  }
  return payload.revision;
}

export async function runResumeAnalysisRequest(params: {
  id: string;
  consentConfirmed: true;
  targetRole?: string;
  jobDescription?: string;
}): Promise<{
  data: ResumeAnalysis;
  provenance: AiProvenance;
  stale: boolean;
  droppedCitationsCount: number;
}> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(params.id)}/resume-analyze`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        consentConfirmed: params.consentConfirmed,
        targetRole: params.targetRole || undefined,
        jobDescription: params.jobDescription || undefined,
      }),
      cache: "no-store",
    }
  );
  let payload: {
    ok?: boolean;
    data?: ResumeAnalysis;
    provenance?: AiProvenance;
    stale?: boolean;
    droppedCitationsCount?: number;
    error?: { message?: string };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("Server returned an unreadable resume analysis response.");
  }
  if (!response.ok || !payload.ok || !payload.data || !payload.provenance) {
    throw new Error(
      payload.error?.message ?? "Resume analysis failed. Please try again."
    );
  }
  return {
    data: payload.data,
    provenance: payload.provenance,
    stale: Boolean(payload.stale),
    droppedCitationsCount: payload.droppedCitationsCount ?? 0,
  };
}

export async function runPresentationOutlineRequest(params: {
  id: string;
  consentConfirmed: true;
  targetSlideCount: number;
  audience?: string;
  focus?: string;
}): Promise<{
  data: PresentationOutline;
  provenance: AiProvenance;
  stale: boolean;
  droppedCitationsCount: number;
}> {
  const response = await fetch(
    `/api/documents/${encodeURIComponent(params.id)}/presentation-outline`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        consentConfirmed: params.consentConfirmed,
        targetSlideCount: params.targetSlideCount,
        audience: params.audience || undefined,
        focus: params.focus || undefined,
      }),
      cache: "no-store",
    }
  );
  let payload: {
    ok?: boolean;
    data?: PresentationOutline;
    provenance?: AiProvenance;
    stale?: boolean;
    droppedCitationsCount?: number;
    error?: { message?: string };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error(
      "Server returned an unreadable presentation outline response."
    );
  }
  if (!response.ok || !payload.ok || !payload.data || !payload.provenance) {
    throw new Error(
      payload.error?.message ??
        "Presentation outline generation failed. Please try again."
    );
  }
  return {
    data: payload.data,
    provenance: payload.provenance,
    stale: Boolean(payload.stale),
    droppedCitationsCount: payload.droppedCitationsCount ?? 0,
  };
}

export async function fetchDocumentAiOverviews(
  signal?: AbortSignal
): Promise<Record<string, DocumentAiOverview>> {
  const response = await fetch("/api/documents?includeAiStatus=true", {
    cache: "no-store",
    signal,
  });
  let payload: {
    ok?: boolean;
    aiOverviews?: Record<string, DocumentAiOverview>;
    error?: { message?: string };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("Server returned an unreadable AI overview response.");
  }
  if (!response.ok || !payload.ok) {
    throw new Error(
      payload.error?.message ?? "Could not load document AI statuses."
    );
  }
  return payload.aiOverviews ?? {};
}

export type StoredQaTurn = QaTurn & { stale: boolean };

export interface DocumentQaHistoryResponse {
  ok: boolean;
  documentId?: string;
  turns?: StoredQaTurn[];
  updatedAt?: string | null;
  error?: { code?: string; message?: string };
}

export interface QaStreamStartPayload {
  documentId: string;
  model: string;
  sectionsIncluded: number;
  contextTruncated: boolean;
  ocrPagesIncluded: number[];
}

export async function fetchDocumentQaHistory(
  id: string,
  signal?: AbortSignal
): Promise<{
  turns: StoredQaTurn[];
  updatedAt: string | null;
}> {
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}/qa`, {
    cache: "no-store",
    signal,
  });

  let payload: DocumentQaHistoryResponse;
  try {
    payload = (await response.json()) as DocumentQaHistoryResponse;
  } catch {
    throw new Error("Server returned an unreadable Q&A history response.");
  }

  if (!response.ok || !payload.ok || !Array.isArray(payload.turns)) {
    throw new Error(
      payload.error?.message ?? "Could not load saved Q&A history."
    );
  }

  return {
    turns: payload.turns,
    updatedAt: payload.updatedAt ?? null,
  };
}

export async function clearDocumentQaHistory(id: string): Promise<void> {
  const response = await fetch(`/api/documents/${encodeURIComponent(id)}/qa`, {
    method: "DELETE",
    cache: "no-store",
  });

  if (!response.ok) {
    let message = "Could not clear Q&A history.";
    try {
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (payload.error?.message) message = payload.error.message;
    } catch {
      // Keep default error message
    }
    throw new Error(message);
  }
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  const lines = block.split(/\r?\n/);
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

/**
 * Streams a grounded Q&A answer from `POST /api/documents/[id]/ask` over SSE.
 * Handles JSON error responses before streaming starts as well as mid-stream `error` events.
 */
export async function streamDocumentAsk(params: {
  id: string;
  question: string;
  consentConfirmed: true;
  signal?: AbortSignal;
  onStart?: (payload: QaStreamStartPayload) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: { turn: QaTurn; stale: boolean }) => void;
  onError?: (payload: { code: string; message: string }) => void;
}): Promise<void> {
  const {
    id,
    question,
    consentConfirmed,
    signal,
    onStart,
    onDelta,
    onDone,
    onError,
  } = params;

  const response = await fetch(`/api/documents/${encodeURIComponent(id)}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, consentConfirmed }),
    cache: "no-store",
    signal,
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !contentType.includes("text/event-stream")) {
    let code = "AI_REQUEST_FAILED";
    let message = "Could not start the Q&A stream. Please try again.";
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (payload.error?.code) code = payload.error.code;
      if (payload.error?.message) message = payload.error.message;
    } catch {
      // Keep fallback message
    }
    onError?.({ code, message });
    return;
  }

  if (!response.body) {
    onError?.({
      code: "STREAM_UNAVAILABLE",
      message: "The browser did not receive a readable response stream.",
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let receivedTerminalEvent = false;

  const dispatchBlock = (block: string) => {
    const parsed = parseSseBlock(block);
    if (!parsed) return;

    let json: unknown;
    try {
      json = JSON.parse(parsed.data);
    } catch {
      return;
    }

    if (parsed.event === "start") {
      onStart?.(json as QaStreamStartPayload);
    } else if (parsed.event === "delta") {
      const text = (json as { text?: unknown }).text;
      if (typeof text === "string" && text.length > 0) {
        onDelta?.(text);
      }
    } else if (parsed.event === "done") {
      receivedTerminalEvent = true;
      onDone?.(json as { turn: QaTurn; stale: boolean });
    } else if (parsed.event === "error") {
      receivedTerminalEvent = true;
      const errObj = json as { code?: string; message?: string };
      onError?.({
        code: errObj.code ?? "AI_PROVIDER_ERROR",
        message: errObj.message ?? "An error occurred while streaming.",
      });
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepMatch = buffer.match(/\r?\n\r?\n/);
      while (sepMatch && sepMatch.index !== undefined) {
        const block = buffer.slice(0, sepMatch.index);
        buffer = buffer.slice(sepMatch.index + sepMatch[0].length);
        dispatchBlock(block);
        sepMatch = buffer.match(/\r?\n\r?\n/);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim().length > 0) {
      dispatchBlock(buffer);
    }

    if (!receivedTerminalEvent && !signal?.aborted) {
      onError?.({
        code: "STREAM_INTERRUPTED",
        message:
          "The connection closed before the answer finished. Please retry.",
      });
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already released lock
    }
  }
}

export function getStudioHref(studio: DocumentStudio): string {
  switch (studio) {
    case "resume":
      return "/dashboard/resume";
    case "report":
      return "/dashboard/report";
    case "presentation":
      return "/dashboard/presentation";
    case "research":
      return "/dashboard/research";
    case "navigator":
      return "/dashboard/navigator";
    case "library":
      return "/dashboard/documents";
  }
}

export function getStudioLabel(studio: DocumentStudio): string {
  switch (studio) {
    case "resume":
      return "Resume Studio";
    case "report":
      return "Report Studio";
    case "presentation":
      return "Presentation Studio";
    case "research":
      return "Research Studio";
    case "navigator":
      return "Document Navigator";
    case "library":
      return "My Documents";
  }
}

/**
 * Reusable React hook that hydrates a workspace's persisted server documents
 * from `GET /api/documents` with AbortController cleanup (no post-unmount updates).
 */
export function usePersistedDocuments(studio?: DocumentStudio) {
  const [documents, setDocuments] = useState<PublicDocumentDTO[]>([]);
  const [files, setFilesState] = useState<SelectedLocalFile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const setFiles = useCallback((next: SelectedLocalFile[]) => {
    setFilesState(dedupeSelectedFiles(next));
  }, []);

  const reload = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const docs = await fetchPersistedDocuments(studio, controller.signal);
        if (!active) return;
        setDocuments(docs);
        setFilesState((prev) => {
          // Preserve any in-flight or failed unsaved items during reload
          const unsaved = prev.filter(
            (item) =>
              item.status === "uploading" ||
              item.status === "extracting" ||
              item.status === "validating" ||
              (item.status === "failed" && !item.documentId)
          );
          const hydrated = docs.map(mapPublicDocumentToSelectedFile);
          return dedupeSelectedFiles([...unsaved, ...hydrated]);
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to load saved documents."
        );
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [studio, refreshToken]);

  return {
    documents,
    files,
    setFiles,
    isLoading,
    loadError,
    reload,
  };
}

