"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CornerDownLeft,
  GitBranch,
  Info,
  Loader2,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import type { AiCitation } from "@/lib/ai/schemas";
import {
  clearDocumentQaHistory,
  fetchAiStatus,
  fetchDocumentQaHistory,
  formatDocumentTimestamp,
  streamDocumentAsk,
  type AiStatusResponse,
  type QaStreamStartPayload,
  type StoredQaTurn,
} from "@/lib/documents/client";

interface DocumentQaPanelProps {
  documentId: string;
  documentName: string;
  extractionStatus: string;
  documentOptions?: { id: string; name: string }[];
  onSelectDocument?: (id: string) => void;
  onJumpToSection?: (sectionId: string) => void;
}

function CitationChips({
  documentId,
  citations,
  onJumpToSection,
}: {
  documentId: string;
  citations: AiCitation[];
  onJumpToSection?: (sectionId: string) => void;
}) {
  if (!citations || citations.length === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {citations.map((cite, idx) => {
        const loc =
          cite.pageNumber !== undefined
            ? `p. ${cite.pageNumber}`
            : cite.slideNumber !== undefined
              ? `slide ${cite.slideNumber}`
              : cite.index
                ? `sec ${cite.index}`
                : cite.sectionId;

        const label = cite.title ? `${loc} · ${cite.title}` : loc;
        const ocrTag =
          cite.textSource === "ocr"
            ? ` · OCR${cite.ocrConfidence !== undefined ? ` ${cite.ocrConfidence}%` : ""}`
            : "";

        const chipClasses = `inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors ${
          cite.quoteMatched
            ? "border-[#DCD2F2] bg-[#F5F2FC] text-[#5832A8] hover:bg-[#ECE5FA]"
            : "border-[#E8E4EF] bg-[#FAF9FC] text-[#565066] hover:bg-[#F5F2FC]"
        }`;

        if (onJumpToSection) {
          return (
            <button
              key={`${cite.sectionId}-${idx}`}
              type="button"
              title={`"${cite.quote}"${cite.quoteMatched ? " (verified match)" : " (section verified)"}`}
              onClick={() => onJumpToSection(cite.sectionId)}
              className={chipClasses}
            >
              <GitBranch className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[240px]">
                {label}
                {ocrTag}
              </span>
            </button>
          );
        }

        return (
          <Link
            key={`${cite.sectionId}-${idx}`}
            href={`/dashboard/navigator?doc=${encodeURIComponent(documentId)}&section=${encodeURIComponent(cite.sectionId)}`}
            title={`"${cite.quote}"${cite.quoteMatched ? " (verified match)" : " (section verified)"}`}
            className={chipClasses}
          >
            <GitBranch className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-[240px]">
              {label}
              {ocrTag}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Shared Stage 3.5c Grounded Document Q&A Panel with SSE Streaming.
 * - Strictly scoped to the active `documentId` (never mixes history across documents).
 * - Requires explicit user consent before sending document content to Google Gemini.
 * - Streams answers progressively with AbortController stop/cancel support.
 * - Displays verified citations, insufficient-evidence notices, OCR caveats, and staleness flags.
 * - Persists Q&A turns privately via `/api/documents/[id]/qa`.
 */
export function DocumentQaPanel({
  documentId,
  documentName,
  extractionStatus,
  documentOptions,
  onSelectDocument,
  onJumpToSection,
}: DocumentQaPanelProps) {
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [consentGranted, setConsentGranted] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [questionInput, setQuestionInput] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [reloadCounter, setReloadCounter] = useState(0);

  const [historyState, setHistoryState] = useState<{
    docId: string;
    loading: boolean;
    error: string | null;
    turns: StoredQaTurn[];
  } | null>(null);

  const [streamState, setStreamState] = useState<{
    docId: string;
    phase: "connecting" | "streaming";
    question: string;
    partialText: string;
    meta: QaStreamStartPayload | null;
  } | null>(null);

  const [actionError, setActionError] = useState<{
    docId: string;
    message: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const docIdRef = useRef(documentId);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    docIdRef.current = documentId;
  }, [documentId]);

  // Abort any in-flight stream when switching documents or unmounting
  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [documentId]);

  // Check server AI configuration status (read-only, zero secrets)
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadStatus() {
      try {
        const res = await fetchAiStatus(controller.signal);
        if (active) setAiStatus(res);
      } catch {
        // Leave null silently; POST route reports accurate configuration state
      }
    }

    void loadStatus();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Load persisted document-scoped Q&A history (never calls Gemini)
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadHistory() {
      setHistoryState({
        docId: documentId,
        loading: true,
        error: null,
        turns: [],
      });
      try {
        const res = await fetchDocumentQaHistory(documentId, controller.signal);
        if (!active) return;
        setHistoryState({
          docId: documentId,
          loading: false,
          error: null,
          turns: res.turns,
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setHistoryState({
          docId: documentId,
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not load saved Q&A history.",
          turns: [],
        });
      }
    }

    void loadHistory();
    return () => {
      active = false;
      controller.abort();
    };
  }, [documentId, reloadCounter]);

  const currentHistory =
    historyState && historyState.docId === documentId ? historyState : null;
  const turns = currentHistory?.turns ?? [];
  const isLoadingHistory = !currentHistory || currentHistory.loading;

  const activeStream =
    streamState && streamState.docId === documentId ? streamState : null;
  const isStreaming = activeStream !== null;

  const currentError =
    actionError && actionError.docId === documentId
      ? actionError.message
      : null;

  const canAsk =
    extractionStatus === "extracted" || extractionStatus === "partial";

  const scrollToLatest = () => {
    threadEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const handleStopStream = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStreamState((prev) => (prev?.docId === documentId ? null : prev));
  };

  const executeAsk = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 2 || !canAsk) return;

    const targetDocId = documentId;
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setPendingQuestion(null);
    setActionError(null);
    setConfirmClear(false);
    setQuestionInput("");
    setStreamState({
      docId: targetDocId,
      phase: "connecting",
      question: trimmed,
      partialText: "",
      meta: null,
    });

    try {
      await streamDocumentAsk({
        id: targetDocId,
        question: trimmed,
        consentConfirmed: true,
        signal: controller.signal,
        onStart: (meta) => {
          if (docIdRef.current !== targetDocId) return;
          setStreamState((prev) =>
            prev && prev.docId === targetDocId
              ? { ...prev, phase: "streaming", meta }
              : prev
          );
          scrollToLatest();
        },
        onDelta: (delta) => {
          if (docIdRef.current !== targetDocId) return;
          setStreamState((prev) =>
            prev && prev.docId === targetDocId
              ? {
                  ...prev,
                  phase: "streaming",
                  partialText: prev.partialText + delta,
                }
              : prev
          );
        },
        onDone: ({ turn, stale }) => {
          if (docIdRef.current !== targetDocId) return;
          setStreamState((prev) =>
            prev && prev.docId === targetDocId ? null : prev
          );
          setHistoryState((prev) => {
            const baseTurns =
              prev && prev.docId === targetDocId ? prev.turns : [];
            return {
              docId: targetDocId,
              loading: false,
              error: null,
              turns: [...baseTurns, { ...turn, stale }],
            };
          });
          scrollToLatest();
        },
        onError: ({ message }) => {
          if (docIdRef.current !== targetDocId) return;
          setStreamState((prev) =>
            prev && prev.docId === targetDocId ? null : prev
          );
          setActionError({ docId: targetDocId, message });
          // Restore question so the user can retry without retyping
          setQuestionInput(trimmed);
        },
      });
    } catch (err) {
      if (controller.signal.aborted || docIdRef.current !== targetDocId) {
        return;
      }
      setStreamState((prev) =>
        prev && prev.docId === targetDocId ? null : prev
      );
      setActionError({
        docId: targetDocId,
        message:
          err instanceof Error
            ? err.message
            : "Could not complete the Q&A request.",
      });
      setQuestionInput(trimmed);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  const requestAsk = (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 2) {
      setActionError({
        docId: documentId,
        message: "Please enter a question of at least 2 characters.",
      });
      return;
    }
    if (trimmed.length > 2000) {
      setActionError({
        docId: documentId,
        message: "Questions must be 2,000 characters or fewer.",
      });
      return;
    }
    if (!canAsk || isStreaming) return;

    setActionError(null);
    if (!consentGranted) {
      setPendingQuestion(trimmed);
      return;
    }
    void executeAsk(trimmed);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    requestAsk(questionInput);
  };

  const handleClearHistory = async () => {
    setClearing(true);
    setActionError(null);
    try {
      await clearDocumentQaHistory(documentId);
      setHistoryState({
        docId: documentId,
        loading: false,
        error: null,
        turns: [],
      });
      setConfirmClear(false);
    } catch (err) {
      setActionError({
        docId: documentId,
        message:
          err instanceof Error
            ? err.message
            : "Could not clear Q&A history.",
      });
    } finally {
      setClearing(false);
    }
  };

  const lastTurn = turns.length > 0 ? turns[turns.length - 1] : null;

  return (
    <section
      aria-label="Grounded document Q&A"
      className="rounded-2xl border border-[#DCD2F2] bg-white p-6 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-5 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
            <MessageSquareText className="h-3 w-3" aria-hidden="true" />
            <span>Ask Document · Streaming Q&A</span>
          </span>
          <h2 className="mt-2.5 font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]">
            Questions about {documentName}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#565066]">
            Answers stream from Google Gemini (
            {aiStatus?.model ?? "gemini-3.5-flash-lite"}) strictly from this
            document’s extracted sections with verified citations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {documentOptions && documentOptions.length > 1 && onSelectDocument && (
            <div>
              <label htmlFor="qa-doc-selector" className="sr-only">
                Select document for Q&A
              </label>
              <select
                id="qa-doc-selector"
                value={documentId}
                onChange={(e) => {
                  setPendingQuestion(null);
                  setConfirmClear(false);
                  onSelectDocument(e.target.value);
                }}
                className="max-w-[240px] rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] px-3 py-1.5 text-xs font-medium text-[#15131B] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
              >
                {documentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {turns.length > 0 && !confirmClear && (
            <button
              type="button"
              disabled={isStreaming || clearing}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E4EF] bg-white px-3 py-1.5 text-xs font-medium text-[#565066] hover:border-[#D9A7B8] hover:text-[#7A203E] disabled:opacity-50 transition-colors"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Clear history</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Clear Confirmation */}
      {confirmClear && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]">
          <span>
            Clear all {turns.length} saved Q&A turn
            {turns.length === 1 ? "" : "s"} for{" "}
            <strong>{documentName}</strong>? Your uploaded file and analyses
            will stay untouched.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={clearing}
              onClick={() => void handleClearHistory()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#7A203E] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              {clearing && (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              )}
              <span>Confirm clear</span>
            </button>
            <button
              type="button"
              disabled={clearing}
              onClick={() => setConfirmClear(false)}
              className="rounded-md border border-[#D9A7B8] bg-white px-3 py-1.5 text-xs font-medium text-[#7A203E]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Server key unconfigured honest notice */}
      {aiStatus && !aiStatus.configured && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">Gemini API key not configured</p>
            <p className="mt-0.5">
              {aiStatus.missingConfigMessage ??
                "Add GEMINI_API_KEY to .env.local on the server to enable grounded Q&A."}
            </p>
          </div>
        </div>
      )}

      {/* Not extractable guard */}
      {!canAsk && (
        <div className="mt-4 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] px-4 py-3.5 text-xs text-[#4A4557]">
          Document Q&A requires extracted text. Complete text extraction (or run
          local OCR for scanned PDFs) before asking questions.
        </div>
      )}

      {/* Conversation Thread */}
      <div className="mt-5 space-y-4">
        {isLoadingHistory && turns.length === 0 && !isStreaming ? (
          <div className="flex items-center gap-2 py-6 text-xs text-[#565066]">
            <Loader2
              className="h-4 w-4 animate-spin text-[#6D42C7]"
              aria-hidden="true"
            />
            <span>Loading saved Q&A history…</span>
          </div>
        ) : currentHistory?.error && turns.length === 0 && !isStreaming ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]">
            <span>{currentHistory.error}</span>
            <button
              type="button"
              onClick={() => setReloadCounter((c) => c + 1)}
              className="rounded-md border border-[#D9A7B8] bg-white px-2.5 py-1 font-medium"
            >
              Retry
            </button>
          </div>
        ) : turns.length === 0 && !isStreaming ? (
          <div className="rounded-xl border border-dashed border-[#E8E4EF] bg-[#FAF9FC] px-5 py-8 text-center">
            <MessageSquareText
              className="mx-auto h-6 w-6 text-[#8E86A6]"
              aria-hidden="true"
            />
            <p className="mt-2.5 text-sm font-medium text-[#15131B]">
              Ask a question grounded in this document
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#565066]">
              If the source lacks evidence, Inquilla will state that honestly
              instead of inventing an answer. History stays scoped to{" "}
              <strong>{documentName}</strong> and persists across refreshes.
            </p>
          </div>
        ) : (
          <div className="max-h-[32rem] space-y-5 overflow-y-auto pr-1">
            {turns.map((turn) => (
              <article key={turn.id} className="space-y-2.5">
                {/* User question bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#15131B] px-4 py-2.5 text-sm leading-relaxed text-white">
                    <p className="whitespace-pre-wrap">{turn.question}</p>
                  </div>
                </div>

                {/* Grounded AI answer card */}
                <div className="rounded-2xl rounded-bl-md border border-[#E8E4EF] bg-[#FAF9FC] p-4 sm:p-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {turn.answerStatus === "insufficient_evidence" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#CFC4E8] bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#4A4557]">
                          <Info className="h-3 w-3 text-[#6D42C7]" aria-hidden="true" />
                          <span>Insufficient evidence in document</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 text-[10px] font-medium text-[#5832A8]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>Grounded answer</span>
                        </span>
                      )}

                      {turn.stale && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#D9A7B8] bg-[#FDF8FA] px-2 py-0.5 text-[10px] font-medium text-[#7A203E]">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          <span>Source changed</span>
                        </span>
                      )}
                    </div>

                    <span className="font-mono text-[10px] text-[#6E6880]">
                      {turn.model} · {formatDocumentTimestamp(turn.createdAt)}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#15131B]">
                    {turn.answer}
                  </p>

                  {turn.ocrCaveat && (
                    <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-[#565066]">
                      <AlertTriangle
                        className="mt-0.5 h-3 w-3 shrink-0 text-[#6D42C7]"
                        aria-hidden="true"
                      />
                      <span>{turn.ocrCaveat}</span>
                    </p>
                  )}

                  {turn.answerStatus !== "insufficient_evidence" && (
                    <CitationChips
                      documentId={documentId}
                      citations={turn.citations}
                      onJumpToSection={onJumpToSection}
                    />
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E8E4EF] pt-2.5 font-mono text-[10px] text-[#6E6880]">
                    <span>
                      Sections read: {turn.sectionsIncluded.length}
                      {turn.contextTruncated ? " (ranked excerpt)" : ""}
                    </span>
                    {turn.ocrPagesIncluded.length > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          OCR pages: {turn.ocrPagesIncluded.join(", ")}
                        </span>
                      </>
                    )}
                    {turn.droppedCitationsCount > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-[#5832A8]">
                          {turn.droppedCitationsCount} invalid citation(s) removed
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}

            {/* Active Streaming Turn */}
            {activeStream && (
              <article className="space-y-2.5" aria-live="polite">
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#15131B] px-4 py-2.5 text-sm leading-relaxed text-white">
                    <p className="whitespace-pre-wrap">{activeStream.question}</p>
                  </div>
                </div>

                <div className="rounded-2xl rounded-bl-md border border-[#DCD2F2] bg-[#F5F2FC]/40 p-4 sm:p-5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#5832A8]">
                      <Loader2
                        className="h-3 w-3 animate-spin"
                        aria-hidden="true"
                      />
                      <span>
                        {activeStream.phase === "connecting"
                          ? "Searching sections…"
                          : "Streaming answer…"}
                      </span>
                    </span>
                    {activeStream.meta && (
                      <span className="font-mono text-[10px] text-[#6E6880]">
                        {activeStream.meta.model} ·{" "}
                        {activeStream.meta.sectionsIncluded} section
                        {activeStream.meta.sectionsIncluded === 1 ? "" : "s"}
                        {activeStream.meta.contextTruncated ? " (ranked)" : ""}
                      </span>
                    )}
                  </div>

                  {activeStream.partialText ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#15131B]">
                      {activeStream.partialText}
                      <span
                        aria-hidden="true"
                        className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-[#6D42C7] align-middle"
                      />
                    </p>
                  ) : (
                    <p className="text-xs italic text-[#565066]">
                      Waiting for first streamed tokens from Gemini…
                    </p>
                  )}
                </div>
              </article>
            )}

            <div ref={threadEndRef} />
          </div>
        )}

        {/* Follow-up Suggestions from Latest Completed Turn */}
        {!isStreaming &&
          lastTurn &&
          lastTurn.followUpSuggestions.length > 0 &&
          canAsk && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6880]">
                Follow-ups:
              </span>
              {lastTurn.followUpSuggestions.map((suggestion, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => requestAsk(suggestion)}
                  className="rounded-full border border-[#DCD2F2] bg-white px-3 py-1 text-left text-xs text-[#5832A8] hover:border-[#6D42C7] hover:bg-[#F5F2FC] transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
      </div>

      {/* Explicit Consent Confirmation */}
      {pendingQuestion && (
        <div
          role="region"
          aria-label="External AI Q&A consent"
          className="mt-5 rounded-xl border border-[#6D42C7]/40 bg-[#F5F2FC] p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[#6D42C7]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#15131B]">
                Confirm sending document content to Google Gemini
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#4A4557]">
                Asking a question transmits relevant extracted sections of{" "}
                <strong>{documentName}</strong> (plus recent Q&A turns for this
                document only) to Google Gemini. Your original file and
                extracted JSON remain untouched, and API keys stay strictly on
                the server.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConsentGranted(true);
                    void executeAsk(pendingQuestion);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D42C7] px-4 py-2 text-xs font-medium text-white hover:bg-[#5832A8] transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Confirm & ask question</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingQuestion(null)}
                  className="rounded-lg border border-[#DCD2F2] bg-white px-3.5 py-2 text-xs font-medium text-[#4A4557] hover:bg-[#FAF9FC] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error Display */}
      {currentError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{currentError}</span>
        </div>
      )}

      {/* Question Input Form */}
      <form onSubmit={handleFormSubmit} className="mt-5 space-y-2.5">
        <label htmlFor={`qa-input-${documentId}`} className="sr-only">
          Ask a question about {documentName}
        </label>
        <div className="relative">
          <textarea
            id={`qa-input-${documentId}`}
            rows={2}
            disabled={!canAsk || isStreaming}
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                requestAsk(questionInput);
              }
            }}
            placeholder={
              canAsk
                ? `Ask anything covered in ${documentName}… (Enter to ask, Shift+Enter for new line)`
                : "Extract readable text first to ask questions."
            }
            className="w-full resize-y rounded-xl border border-[#E8E4EF] bg-white px-4 py-3 pr-28 text-sm leading-relaxed text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20 disabled:bg-[#FAF9FC] disabled:text-[#8E86A6]"
          />

          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStream}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#15131B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2A2635] transition-colors"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canAsk || questionInput.trim().length < 2}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D42C7] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#5832A8] disabled:opacity-50 transition-colors"
              >
                <span>Ask</span>
                <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <p className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6880]">
          <span>
            Answers rely strictly on extracted text from this document.
          </span>
          <span className="font-mono">{questionInput.length}/2000</span>
        </p>
      </form>
    </section>
  );
}

