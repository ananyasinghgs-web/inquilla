"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  GitBranch,
  Loader2,
  PenLine,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AiCitation, ResumeAnalysis } from "@/lib/ai/schemas";
import {
  fetchDocumentAnalyses,
  formatDocumentTimestamp,
  runResumeAnalysisRequest,
  type StoredAnalysisEntry,
} from "@/lib/documents/client";

interface ResumeAnalysisPanelProps {
  documentId: string;
  documentName: string;
  extractionStatus: string;
  targetRole?: string;
  jobDescription?: string;
  documentOptions?: { id: string; name: string }[];
  onSelectDocument?: (id: string) => void;
  onSendToRewriter?: (text: string, label: string) => void;
}

function CitationRow({
  documentId,
  citations,
}: {
  documentId: string;
  citations: AiCitation[];
}) {
  if (!citations.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {citations.map((c, idx) => (
        <Link
          key={`${c.sectionId}-${idx}`}
          href={`/dashboard/navigator?doc=${encodeURIComponent(documentId)}&section=${encodeURIComponent(c.sectionId)}`}
          title={`"${c.quote}"`}
          className="inline-flex items-center gap-1 rounded-md border border-[#DCD2F2] bg-[#F5F2FC] px-2 py-0.5 font-mono text-[10px] text-[#5832A8] hover:bg-[#ECE5FA]"
        >
          <GitBranch className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
          <span className="truncate max-w-[200px]">
            {c.title ?? c.index ?? c.sectionId}
          </span>
        </Link>
      ))}
    </div>
  );
}

export function ResumeAnalysisPanel({
  documentId,
  documentName,
  extractionStatus,
  targetRole,
  jobDescription,
  documentOptions,
  onSelectDocument,
  onSendToRewriter,
}: ResumeAnalysisPanelProps) {
  const [consentGranted, setConsentGranted] = useState(false);
  const [pendingRun, setPendingRun] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const [loadedState, setLoadedState] = useState<{
    docId: string;
    loading: boolean;
    entry: StoredAnalysisEntry<ResumeAnalysis> | null;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoadedState({ docId: documentId, loading: true, entry: null });
      try {
        const res = await fetchDocumentAnalyses(documentId, controller.signal);
        if (!active) return;
        setLoadedState({
          docId: documentId,
          loading: false,
          entry: res.analyses?.resumeAnalysis ?? null,
        });
      } catch {
        if (!active || controller.signal.aborted) return;
        setLoadedState({ docId: documentId, loading: false, entry: null });
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [documentId]);

  const current =
    loadedState && loadedState.docId === documentId ? loadedState : null;
  const entry = current?.entry ?? null;
  const canAnalyze =
    extractionStatus === "extracted" || extractionStatus === "partial";

  const executeAnalyze = async () => {
    setPendingRun(false);
    setError(null);
    setRunning(true);
    try {
      const res = await runResumeAnalysisRequest({
        id: documentId,
        consentConfirmed: true,
        targetRole: targetRole?.trim() || undefined,
        jobDescription: jobDescription?.trim() || undefined,
      });
      setLoadedState({
        docId: documentId,
        loading: false,
        entry: {
          data: res.data,
          provenance: res.provenance,
          stale: res.stale,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Resume analysis failed."
      );
    } finally {
      setRunning(false);
    }
  };

  const handleTrigger = () => {
    setError(null);
    if (!consentGranted) {
      setPendingRun(true);
      return;
    }
    void executeAnalyze();
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // Ignore copy failure silently
    }
  };

  return (
    <section
      aria-label="AI resume analysis"
      className="rounded-2xl border border-[#DCD2F2] bg-white p-6 sm:p-7"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-5 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>AI Resume Review</span>
          </span>
          <h2 className="mt-2.5 font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]">
            Audit {documentName}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#565066]">
            Identifies missing sections, weak descriptions, and stronger bullet
            wording strictly using supplied facts — never invents qualifications
            or metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {documentOptions && documentOptions.length > 1 && onSelectDocument && (
            <select
              aria-label="Select resume to audit"
              value={documentId}
              onChange={(e) => {
                setPendingRun(false);
                onSelectDocument(e.target.value);
              }}
              className="max-w-[220px] rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] px-3 py-1.5 text-xs font-medium text-[#15131B]"
            >
              {documentOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!canAnalyze || running}
            onClick={handleTrigger}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D42C7] px-4 py-2 text-xs font-medium text-white hover:bg-[#5832A8] disabled:opacity-55 transition-colors"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : entry ? (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {running
                ? "Analyzing…"
                : entry
                  ? "Rerun resume audit"
                  : "Analyze resume"}
            </span>
          </button>
        </div>
      </div>

      {!canAnalyze && (
        <div className="mt-4 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] px-4 py-3 text-xs text-[#4A4557]">
          Extract readable text (or run local OCR for scanned PDFs) before
          auditing this resume.
        </div>
      )}

      {pendingRun && (
        <div
          role="region"
          aria-label="External AI resume review consent"
          className="mt-4 rounded-xl border border-[#6D42C7]/40 bg-[#F5F2FC] p-4"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[#6D42C7]"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-[#15131B]">
                Confirm sending resume content to Google Gemini
              </p>
              <p className="mt-1 text-xs text-[#4A4557]">
                This sends extracted text from <strong>{documentName}</strong>{" "}
                (and optional role notes below) to Google Gemini for review.
                Original uploaded files are never modified.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConsentGranted(true);
                    void executeAnalyze();
                  }}
                  className="rounded-lg bg-[#6D42C7] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#5832A8]"
                >
                  Confirm & analyze
                </button>
                <button
                  type="button"
                  onClick={() => setPendingRun(false)}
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

      <div className="mt-5">
        {!current || current.loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-[#565066]">
            <Loader2 className="h-4 w-4 animate-spin text-[#6D42C7]" aria-hidden="true" />
            <span>Checking saved resume audit…</span>
          </div>
        ) : !entry ? (
          <div className="rounded-xl border border-dashed border-[#E8E4EF] bg-[#FAF9FC] px-5 py-8 text-center">
            <FileSearch className="mx-auto h-6 w-6 text-[#8E86A6]" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[#15131B]">
              No saved resume audit yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#565066]">
              Optionally add a target role below, then click{" "}
              <strong>Analyze resume</strong> for grounded feedback.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {entry.stale && (
              <div className="flex items-center gap-2 rounded-lg border border-[#D9A7B8] bg-[#FDF8FA] px-3 py-2 text-xs text-[#7A203E]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Source resume changed since this audit was saved.</span>
              </div>
            )}

            <p className="text-sm leading-relaxed text-[#15131B]">
              {entry.data.overallAssessment}
            </p>

            {entry.data.roleAlignmentNote && (
              <div className="rounded-xl border border-[#DCD2F2] bg-[#F5F2FC]/60 p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5832A8]">
                  Role alignment
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#15131B]">
                  {entry.data.roleAlignmentNote}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                  Detected sections
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {entry.data.detectedSections.map((sec, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DCD2F2] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#5832A8]"
                    >
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {sec}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E8E4EF] bg-white p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                  Missing or thin sections
                </p>
                {entry.data.missingSections.length === 0 ? (
                  <p className="mt-2 text-xs text-[#565066]">
                    Core resume sections appear present.
                  </p>
                ) : (
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#322E3D]">
                    {entry.data.missingSections.map((m, idx) => (
                      <li key={idx}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {entry.data.bulletImprovements.length > 0 && (
              <div>
                <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                  Stronger bullet wording (facts preserved)
                </p>
                <ul className="space-y-3">
                  {entry.data.bulletImprovements.map((item, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4"
                    >
                      <p className="text-xs italic text-[#6E6880]">
                        Before: “{item.original}”
                      </p>
                      <p className="mt-1.5 text-sm font-medium text-[#15131B]">
                        After: {item.improved}
                      </p>
                      <p className="mt-1 text-xs text-[#4A4557]">
                        {item.rationale}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.improved, idx)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCD2F2] bg-white px-2.5 py-1 text-[11px] font-medium text-[#15131B] hover:bg-[#F5F2FC]"
                        >
                          {copiedIdx === idx ? (
                            <Check className="h-3 w-3 text-[#5832A8]" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{copiedIdx === idx ? "Copied" : "Copy"}</span>
                        </button>
                        {onSendToRewriter && (
                          <button
                            type="button"
                            onClick={() =>
                              onSendToRewriter(item.original, `Bullet #${idx + 1}`)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#E8E4EF] bg-white px-2.5 py-1 text-[11px] font-medium text-[#5832A8] hover:border-[#DCD2F2]"
                          >
                            <PenLine className="h-3 w-3" aria-hidden="true" />
                            <span>Refine in Rewriter</span>
                          </button>
                        )}
                      </div>
                      <CitationRow documentId={documentId} citations={item.citations} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {entry.data.weakDescriptions.length > 0 && (
              <div>
                <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                  Weak descriptions flagged
                </p>
                <ul className="space-y-2.5">
                  {entry.data.weakDescriptions.map((w, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl border border-[#E8E4EF] bg-white p-3.5 text-xs"
                    >
                      <p className="font-medium text-[#15131B]">
                        “{w.originalSnippet}”
                      </p>
                      <p className="mt-1 text-[#7A203E]">Issue: {w.issue}</p>
                      <p className="mt-0.5 text-[#322E3D]">
                        Suggestion: {w.suggestion}
                      </p>
                      <CitationRow documentId={documentId} citations={w.citations} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                { label: "Skills", items: entry.data.skillsSuggestions },
                { label: "Experience", items: entry.data.experienceSuggestions },
                { label: "Achievements", items: entry.data.achievementSuggestions },
              ].map((col) => (
                <div
                  key={col.label}
                  className="rounded-xl border border-[#E8E4EF] bg-white p-4"
                >
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5832A8]">
                    {col.label}
                  </p>
                  {col.items.length === 0 ? (
                    <p className="mt-2 text-xs text-[#6E6880]">None noted.</p>
                  ) : (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#322E3D]">
                      {col.items.map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E4EF] pt-3 font-mono text-[10px] text-[#6E6880]">
              <span>{entry.data.groundedCaveat}</span>
              <span>
                {entry.provenance.model} ·{" "}
                {formatDocumentTimestamp(entry.provenance.analyzedAt)}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

