"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  PenLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { WritingAction } from "@/lib/ai/schemas";
import {
  fetchAiStatus,
  fetchDocumentAnalyses,
  formatDocumentTimestamp,
  markWritingRevisionAppliedRequest,
  runWritingImprovementRequest,
  type AiStatusResponse,
  type StoredWritingRevision,
} from "@/lib/documents/client";

interface WritingImprovementPanelProps {
  documentId: string;
  documentName: string;
  defaultAction?: WritingAction;
  heading?: string;
  subtitle?: string;
  /** Optional external text pushed in from another panel (e.g., active Navigator section or slide). */
  seedText?: { value: string; token: number; label?: string } | null;
  documentOptions?: { id: string; name: string }[];
  onSelectDocument?: (id: string) => void;
  /** Optional explicit callback when user applies an improved draft back to an editor. */
  onApplyText?: (text: string) => void;
}

const ACTION_OPTIONS: {
  key: WritingAction;
  label: string;
  hint: string;
}[] = [
  {
    key: "clarity",
    label: "Clarity & flow",
    hint: "Tighten readability without losing facts",
  },
  {
    key: "grammar",
    label: "Grammar & spelling",
    hint: "Fix mechanics while preserving tone",
  },
  {
    key: "rewrite_professional",
    label: "Professional tone",
    hint: "Polished workplace register",
  },
  {
    key: "rewrite_academic",
    label: "Academic tone",
    hint: "Objective scholarly phrasing",
  },
  {
    key: "rewrite_simple",
    label: "Simple tone",
    hint: "Plain, accessible language",
  },
  {
    key: "expand",
    label: "Expand (grounded)",
    hint: "Add structure without inventing facts",
  },
  {
    key: "shorten",
    label: "Shorten",
    hint: "Preserve key details concisely",
  },
  {
    key: "resume_bullets",
    label: "Resume bullets",
    hint: "Action-oriented bullets, no fake metrics",
  },
];

function getActionLabel(action: WritingAction): string {
  return ACTION_OPTIONS.find((a) => a.key === action)?.label ?? action;
}

/**
 * Shared Stage 3.5d AI Writing Improvement panel.
 * Reused across Report, Research, Resume, Presentation, and Document Navigator.
 * - Never sends content automatically to Gemini; requires explicit consent.
 * - Never overwrites original uploaded files.
 * - Side-by-side Original vs Improved with alternatives, Copy, explicit Apply, and saved history.
 */
export function WritingImprovementPanel({
  documentId,
  documentName,
  defaultAction = "clarity",
  heading = "Writing Improvement & Rewriting",
  subtitle,
  seedText,
  documentOptions,
  onSelectDocument,
  onApplyText,
}: WritingImprovementPanelProps) {
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [consentGranted, setConsentGranted] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [action, setAction] = useState<WritingAction>(defaultAction);
  const [sourceText, setSourceText] = useState("");
  const [contextHint, setContextHint] = useState("");
  const [running, setRunning] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0); // 0 = primary, 1+ = alternatives
  const [lastSeedToken, setLastSeedToken] = useState<number | null>(null);

  const [historyState, setHistoryState] = useState<{
    docId: string;
    loading: boolean;
    revisions: StoredWritingRevision[];
    activeId: string | null;
  } | null>(null);

  // Sync incoming seed text cleanly during render adjustment when token changes
  if (seedText && seedText.token !== lastSeedToken) {
    setLastSeedToken(seedText.token);
    setSourceText(seedText.value.slice(0, 8000));
    setSelectedVariantIdx(0);
    setError(null);
  }

  // Read-only AI status check
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetchAiStatus(controller.signal)
      .then((res) => {
        if (active) setAiStatus(res);
      })
      .catch(() => {
        // Leave null; POST route reports accurate status
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Load saved writing revisions for this document (never calls Gemini)
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setHistoryState({
        docId: documentId,
        loading: true,
        revisions: [],
        activeId: null,
      });
      try {
        const res = await fetchDocumentAnalyses(documentId, controller.signal);
        if (!active) return;
        const revs = res.writingRevisions ?? [];
        setHistoryState({
          docId: documentId,
          loading: false,
          revisions: revs,
          activeId: revs[0]?.id ?? null,
        });
      } catch {
        if (!active || controller.signal.aborted) return;
        setHistoryState({
          docId: documentId,
          loading: false,
          revisions: [],
          activeId: null,
        });
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [documentId]);

  const currentHistory =
    historyState && historyState.docId === documentId ? historyState : null;
  const revisions = currentHistory?.revisions ?? [];
  const activeRevision =
    revisions.find((r) => r.id === currentHistory?.activeId) ??
    revisions[0] ??
    null;

  const variants = activeRevision
    ? [activeRevision.improved, ...activeRevision.alternatives]
    : [];
  const shownVariant =
    variants[selectedVariantIdx] ?? activeRevision?.improved ?? "";

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setError("Could not copy automatically. Select the text and copy manually.");
    }
  };

  const executeImprove = async () => {
    const trimmed = sourceText.trim();
    if (trimmed.length < 5) {
      setError("Enter at least 5 characters to improve.");
      return;
    }

    setPendingSubmit(false);
    setError(null);
    setRunning(true);

    try {
      const res = await runWritingImprovementRequest({
        id: documentId,
        text: trimmed,
        action,
        consentConfirmed: true,
        contextHint: contextHint.trim() || undefined,
        includeAlternatives: true,
      });

      setSelectedVariantIdx(0);
      setHistoryState((prev) => {
        const baseRevs =
          prev && prev.docId === documentId ? prev.revisions : [];
        return {
          docId: documentId,
          loading: false,
          revisions: [res.revision, ...baseRevs],
          activeId: res.revision.id,
        };
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Writing improvement failed."
      );
    } finally {
      setRunning(false);
    }
  };

  const handleSubmitClick = () => {
    setError(null);
    if (sourceText.trim().length < 5) {
      setError("Enter or paste at least 5 characters to improve.");
      return;
    }
    if (!consentGranted) {
      setPendingSubmit(true);
      return;
    }
    void executeImprove();
  };

  const handleApply = async (revision: StoredWritingRevision, textToApply: string) => {
    setApplyingId(revision.id);
    setError(null);
    try {
      const updated = await markWritingRevisionAppliedRequest(
        documentId,
        revision.id
      );
      setHistoryState((prev) => {
        if (!prev || prev.docId !== documentId) return prev;
        return {
          ...prev,
          revisions: prev.revisions.map((r) =>
            r.id === updated.id ? { ...r, appliedAt: updated.appliedAt } : r
          ),
        };
      });
      setSourceText(textToApply);
      onApplyText?.(textToApply);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not apply this revision."
      );
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <section
      aria-label="AI writing improvement"
      className="rounded-2xl border border-[#DCD2F2] bg-white p-6 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-5 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
            <PenLine className="h-3 w-3" aria-hidden="true" />
            <span>Writing Studio · Gemini</span>
          </span>
          <h2 className="mt-2.5 font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]">
            {heading}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#565066]">
            {subtitle ??
              `Polish selected passages from ${documentName} without inventing facts or overwriting your original uploaded file.`}
          </p>
        </div>

        {documentOptions && documentOptions.length > 1 && onSelectDocument && (
          <div className="shrink-0">
            <label htmlFor={`writing-doc-${defaultAction}`} className="sr-only">
              Select reference document
            </label>
            <select
              id={`writing-doc-${defaultAction}`}
              value={documentId}
              onChange={(e) => {
                setPendingSubmit(false);
                setError(null);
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
      </div>

      {/* Unconfigured warning */}
      {aiStatus && !aiStatus.configured && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {aiStatus.missingConfigMessage ??
              "Add GEMINI_API_KEY to .env.local to enable writing improvement."}
          </span>
        </div>
      )}

      {/* Mode Selector Chips */}
      <div className="mt-5">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
          Improvement mode
        </p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Writing improvement mode">
          {ACTION_OPTIONS.map((opt) => {
            const active = action === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                title={opt.hint}
                aria-pressed={active}
                onClick={() => setAction(opt.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#6D42C7] bg-[#6D42C7] text-white"
                    : "border-[#E8E4EF] bg-white text-[#4A4557] hover:border-[#DCD2F2] hover:bg-[#F5F2FC]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Input Area */}
      <div className="mt-4 space-y-3">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor={`writing-source-${documentId}`}
              className="text-xs font-medium text-[#4A4557]"
            >
              Original text to improve
              {seedText?.label ? (
                <span className="ml-2 font-mono text-[10px] text-[#6D42C7]">
                  Loaded: {seedText.label}
                </span>
              ) : null}
            </label>
            <span className="font-mono text-[10px] text-[#6E6880]">
              {sourceText.length}/8000
            </span>
          </div>
          <textarea
            id={`writing-source-${documentId}`}
            rows={4}
            maxLength={8000}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Paste a paragraph, executive summary, slide block, or resume bullet to rewrite..."
            className="w-full resize-y rounded-xl border border-[#E8E4EF] bg-white px-4 py-3 text-sm leading-relaxed text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={contextHint}
            onChange={(e) => setContextHint(e.target.value)}
            placeholder="Optional goal (e.g., audience is board members, keep under 60 words)"
            aria-label="Optional rewriting goal"
            className="flex-1 rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] px-3.5 py-2 text-xs text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
          />

          <button
            type="button"
            disabled={running || sourceText.trim().length < 5}
            onClick={handleSubmitClick}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#6D42C7] px-4 py-2 text-xs font-medium text-white hover:bg-[#5832A8] disabled:opacity-50 transition-colors"
          >
            {running ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Improving…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Improve writing</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Explicit Consent Confirmation */}
      {pendingSubmit && (
        <div
          role="region"
          aria-label="External AI writing improvement consent"
          className="mt-4 rounded-xl border border-[#6D42C7]/40 bg-[#F5F2FC] p-4"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[#6D42C7]"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#15131B]">
                Confirm sending text to Google Gemini
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#4A4557]">
                This sends your selected passage (and supporting context from{" "}
                <strong>{documentName}</strong>) to Google Gemini for rewriting.
                Your original uploaded file is never overwritten.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConsentGranted(true);
                    void executeImprove();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D42C7] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#5832A8]"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Confirm & improve</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSubmit(false)}
                  className="rounded-lg border border-[#DCD2F2] bg-white px-3 py-1.5 text-xs font-medium text-[#4A4557]"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Side-by-Side Original vs Improved Comparison */}
      {activeRevision && (
        <div className="mt-6 space-y-4 border-t border-[#E8E4EF] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 text-[10px] font-medium text-[#5832A8]">
                {getActionLabel(activeRevision.action)}
              </span>
              {activeRevision.appliedAt && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#CFC4E8] bg-white px-2 py-0.5 text-[10px] font-medium text-[#5832A8]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Applied draft</span>
                </span>
              )}
              {activeRevision.stale && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#D9A7B8] bg-[#FDF8FA] px-2 py-0.5 text-[10px] text-[#7A203E]">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  <span>Source changed</span>
                </span>
              )}
            </div>

            <span className="font-mono text-[10px] text-[#6E6880]">
              {activeRevision.model} ·{" "}
              {formatDocumentTimestamp(activeRevision.createdAt)}
            </span>
          </div>

          {/* Alternative Switcher */}
          {variants.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6880]">
                Versions:
              </span>
              {variants.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedVariantIdx(idx)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    selectedVariantIdx === idx
                      ? "border-[#6D42C7] bg-[#F5F2FC] text-[#5832A8]"
                      : "border-[#E8E4EF] bg-white text-[#565066] hover:bg-[#FAF9FC]"
                  }`}
                >
                  {idx === 0 ? "Recommended" : `Alternative ${idx}`}
                </button>
              ))}
            </div>
          )}

          {/* Side-by-Side Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                Original
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#4A4557]">
                {activeRevision.original}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[#DCD2F2] bg-[#F5F2FC]/40 p-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5832A8]">
                  {selectedVariantIdx === 0
                    ? "Improved version"
                    : `Alternative ${selectedVariantIdx}`}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#15131B]">
                  {shownVariant}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#DCD2F2]/70 pt-3">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(shownVariant, `${activeRevision.id}-${selectedVariantIdx}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD2F2] bg-white px-3 py-1.5 text-xs font-medium text-[#15131B] hover:bg-[#F5F2FC]"
                >
                  {copiedKey === `${activeRevision.id}-${selectedVariantIdx}` ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#5832A8]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy improved</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={applyingId === activeRevision.id}
                  onClick={() => void handleApply(activeRevision, shownVariant)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#15131B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2A2635] disabled:opacity-60"
                >
                  {applyingId === activeRevision.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>Apply to editor</span>
                </button>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#565066]">
            <strong className="text-[#15131B]">What changed:</strong>{" "}
            {activeRevision.changeSummary}
          </p>

          {activeRevision.groundedWarning && (
            <p className="flex items-start gap-1.5 rounded-lg border border-[#DCD2F2] bg-[#FAF9FC] px-3 py-2 text-xs text-[#4A4557]">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6D42C7]"
                aria-hidden="true"
              />
              <span>{activeRevision.groundedWarning}</span>
            </p>
          )}

          {/* Saved Revisions Switcher */}
          {revisions.length > 1 && (
            <div className="pt-1">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                Saved revisions ({revisions.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {revisions.slice(0, 6).map((rev) => {
                  const selected = rev.id === activeRevision.id;
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantIdx(0);
                        setHistoryState((prev) =>
                          prev && prev.docId === documentId
                            ? { ...prev, activeId: rev.id }
                            : prev
                        );
                      }}
                      className={`rounded-md border px-2.5 py-1 font-mono text-[10px] transition-colors ${
                        selected
                          ? "border-[#6D42C7] bg-[#F5F2FC] text-[#5832A8]"
                          : "border-[#E8E4EF] bg-white text-[#565066] hover:bg-[#FAF9FC]"
                      }`}
                    >
                      {getActionLabel(rev.action)} ·{" "}
                      {formatDocumentTimestamp(rev.createdAt)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

