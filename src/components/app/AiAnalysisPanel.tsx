"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  GitBranch,
  Lightbulb,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  AiCitation,
  AiProvenance,
  AnalysisKind,
  KeyFindingsAnalysis,
  ResearchGapsAnalysis,
  SummaryAnalysis,
} from "@/lib/ai/schemas";
import {
  fetchAiStatus,
  fetchDocumentAnalyses,
  formatDocumentTimestamp,
  runDocumentAnalysisRequest,
  type AiStatusResponse,
  type StoredAnalysisEntry,
} from "@/lib/documents/client";

interface AiAnalysisPanelProps {
  documentId: string;
  documentName: string;
  extractionStatus: string;
  /** Optional list of documents allowing users to switch right inside Studio pages. */
  documentOptions?: { id: string; name: string }[];
  onSelectDocument?: (id: string) => void;
  /** Optional callback when a citation inside Document Navigator is clicked directly. */
  onJumpToSection?: (sectionId: string) => void;
}

const ANALYSIS_TABS: {
  key: AnalysisKind;
  label: string;
  buttonLabel: string;
  description: string;
}[] = [
  {
    key: "summary",
    label: "Summary",
    buttonLabel: "Generate Summary",
    description: "Topic, objectives, methodology, key results, and conclusions grounded in the text.",
  },
  {
    key: "key_findings",
    label: "Key Findings",
    buttonLabel: "Extract Key Findings",
    description: "Important observations and conclusions paired with verifiable section citations.",
  },
  {
    key: "research_gaps",
    label: "Research Gaps",
    buttonLabel: "Identify Research Gaps",
    description: "Explicit source limitations vs. inferred gaps, missing evidence, and next steps.",
  },
];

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
    <div className="mt-2.5 flex flex-wrap gap-1.5">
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
              <span className="truncate max-w-[220px]">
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
            <span className="truncate max-w-[220px]">
              {label}
              {ocrTag}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

function ProvenanceFooter({
  provenance,
  stale,
}: {
  provenance: AiProvenance;
  stale: boolean;
}) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E4EF] pt-3.5 font-mono text-[10px] text-[#6E6880]">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          Model: {provenance.model} · {formatDocumentTimestamp(provenance.analyzedAt)}
        </span>
        <span>·</span>
        <span>
          Sections: {provenance.sectionsIncluded.length}
          {provenance.contextTruncated
            ? ` of ${provenance.sectionsIncluded.length + provenance.sectionsOmitted.length} (truncated)`
            : ""}
        </span>
        {provenance.ocrPagesIncluded.length > 0 && (
          <>
            <span>·</span>
            <span>OCR pages: {provenance.ocrPagesIncluded.join(", ")}</span>
          </>
        )}
        {Boolean(provenance.droppedCitationsCount) && (
          <>
            <span>·</span>
            <span className="text-[#5832A8]">
              {provenance.droppedCitationsCount} invalid citation(s) removed
            </span>
          </>
        )}
      </div>

      {stale && (
        <span className="inline-flex items-center gap-1 rounded border border-[#D9A7B8] bg-[#FDF8FA] px-2 py-0.5 text-[#7A203E]">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          <span>Potentially outdated</span>
        </span>
      )}
    </div>
  );
}

/**
 * Shared Stage 3.5b AI Analysis panel for Report Studio, Research Studio,
 * and Document Navigator.
 * - Never sends document content automatically on load, upload, or refresh.
 * - Requires explicit user consent confirmation before calling Google Gemini.
 * - Loads persisted analysis results from `.inquilla-data/analysis/` on mount.
 * - Flags outdated (`stale`) analyses when the underlying file or OCR text changes.
 */
export function AiAnalysisPanel({
  documentId,
  documentName,
  extractionStatus,
  documentOptions,
  onSelectDocument,
  onJumpToSection,
}: AiAnalysisPanelProps) {
  const [activeTab, setActiveTab] = useState<AnalysisKind>("summary");
  const [consentGranted, setConsentGranted] = useState(false);
  const [pendingAction, setPendingAction] = useState<AnalysisKind | null>(null);
  const [runningType, setRunningType] = useState<AnalysisKind | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [loadedState, setLoadedState] = useState<{
    docId: string;
    loading: boolean;
    error: string | null;
    summary: StoredAnalysisEntry<SummaryAnalysis> | null;
    keyFindings: StoredAnalysisEntry<KeyFindingsAnalysis> | null;
    researchGaps: StoredAnalysisEntry<ResearchGapsAnalysis> | null;
  } | null>(null);
  const [reloadCounter, setReloadCounter] = useState(0);

  // Check server AI configuration status (read-only, zero secrets)
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadStatus() {
      try {
        const res = await fetchAiStatus(controller.signal);
        if (active) setAiStatus(res);
      } catch {
        // Leave null silently; POST route still reports accurate status
      }
    }

    void loadStatus();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Load persisted analyses for this document (never calls Gemini)
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadSaved() {
      setLoadedState({
        docId: documentId,
        loading: true,
        error: null,
        summary: null,
        keyFindings: null,
        researchGaps: null,
      });
      try {
        const res = await fetchDocumentAnalyses(documentId, controller.signal);
        if (!active) return;
        setLoadedState({
          docId: documentId,
          loading: false,
          error: null,
          summary: res.analyses?.summary ?? null,
          keyFindings: res.analyses?.keyFindings ?? null,
          researchGaps: res.analyses?.researchGaps ?? null,
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setLoadedState({
          docId: documentId,
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not load saved AI analysis.",
          summary: null,
          keyFindings: null,
          researchGaps: null,
        });
      }
    }

    void loadSaved();
    return () => {
      active = false;
      controller.abort();
    };
  }, [documentId, reloadCounter]);

  const current =
    loadedState && loadedState.docId === documentId ? loadedState : null;
  const isLoadingSaved = !current || current.loading;

  const canAnalyze =
    extractionStatus === "extracted" || extractionStatus === "partial";

  const executeAnalysis = async (type: AnalysisKind) => {
    setRunError(null);
    setPendingAction(null);
    setRunningType(type);
    setActiveTab(type);

    try {
      const res = await runDocumentAnalysisRequest(documentId, type, true);
      setLoadedState((prev) => {
        const base =
          prev && prev.docId === documentId
            ? prev
            : {
                docId: documentId,
                loading: false,
                error: null,
                summary: null,
                keyFindings: null,
                researchGaps: null,
              };

        if (type === "summary") {
          return {
            ...base,
            summary: {
              data: res.data as SummaryAnalysis,
              provenance: res.provenance,
              stale: res.stale,
            },
          };
        }
        if (type === "key_findings") {
          return {
            ...base,
            keyFindings: {
              data: res.data as KeyFindingsAnalysis,
              provenance: res.provenance,
              stale: res.stale,
            },
          };
        }
        return {
          ...base,
          researchGaps: {
            data: res.data as ResearchGapsAnalysis,
            provenance: res.provenance,
            stale: res.stale,
          },
        };
      });
    } catch (err) {
      setRunError(
        err instanceof Error ? err.message : "AI analysis failed."
      );
    } finally {
      setRunningType(null);
    }
  };

  const handleActionClick = (type: AnalysisKind) => {
    setRunError(null);
    setActiveTab(type);
    if (!consentGranted) {
      setPendingAction(type);
      return;
    }
    void executeAnalysis(type);
  };

  const activeTabMeta =
    ANALYSIS_TABS.find((t) => t.key === activeTab) ?? ANALYSIS_TABS[0];

  const activeEntry =
    activeTab === "summary"
      ? current?.summary ?? null
      : activeTab === "key_findings"
        ? current?.keyFindings ?? null
        : current?.researchGaps ?? null;

  return (
    <section
      aria-label="AI document analysis"
      className="rounded-2xl border border-[#DCD2F2] bg-white p-6 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-5 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>AI Document Intelligence</span>
          </span>
          <h2 className="mt-2.5 font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]">
            Analyze {documentName}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#565066]">
            Powered by Google Gemini ({aiStatus?.model ?? "gemini-3.5-flash-lite"}).
            Results are grounded in extracted sections and saved separately from
            your original file.
          </p>
        </div>

        {documentOptions && documentOptions.length > 1 && onSelectDocument && (
          <div className="shrink-0">
            <label htmlFor="ai-doc-selector" className="sr-only">
              Select document to analyze
            </label>
            <select
              id="ai-doc-selector"
              value={documentId}
              onChange={(e) => {
                setPendingAction(null);
                setRunError(null);
                onSelectDocument(e.target.value);
              }}
              className="max-w-[260px] rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] px-3 py-1.5 text-xs font-medium text-[#15131B] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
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
                "Add GEMINI_API_KEY to .env.local on the server to enable real AI analysis."}
            </p>
          </div>
        </div>
      )}

      {/* Not extractable guard */}
      {!canAnalyze && (
        <div className="mt-4 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] px-4 py-3.5 text-xs text-[#4A4557]">
          AI analysis requires extracted text. Complete text extraction (or run
          local OCR for scanned PDFs) before running analysis.
        </div>
      )}

      {/* Explicit Consent Confirmation Panel */}
      {pendingAction && (
        <div
          role="region"
          aria-label="External AI processing consent"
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
                Running this analysis will transmit the extracted text of{" "}
                <strong>{documentName}</strong> from your private server storage
                to the Google Gemini API. Your original uploaded file and
                extracted JSON will remain untouched. API keys stay strictly on
                the server.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConsentGranted(true);
                    void executeAnalysis(pendingAction);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D42C7] px-4 py-2 text-xs font-medium text-white hover:bg-[#5832A8] transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Confirm & run analysis</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="rounded-lg border border-[#DCD2F2] bg-white px-3.5 py-2 text-xs font-medium text-[#4A4557] hover:bg-[#FAF9FC] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        {ANALYSIS_TABS.map((tab) => {
          const isRunningThis = runningType === tab.key;
          const isBusy = runningType !== null;
          const hasSaved =
            tab.key === "summary"
              ? Boolean(current?.summary)
              : tab.key === "key_findings"
                ? Boolean(current?.keyFindings)
                : Boolean(current?.researchGaps);
          const isSelected = activeTab === tab.key;

          return (
            <button
              key={tab.key}
              type="button"
              disabled={!canAnalyze || isBusy}
              onClick={() => handleActionClick(tab.key)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors disabled:opacity-55 ${
                isSelected
                  ? "bg-[#6D42C7] text-white hover:bg-[#5832A8]"
                  : "border border-[#DCD2F2] bg-white text-[#15131B] hover:border-[#6D42C7] hover:bg-[#F5F2FC]"
              }`}
            >
              {isRunningThis ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : hasSaved ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isRunningThis ? "Analyzing…" : tab.buttonLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Category Switcher Tabs for Viewing Saved Results */}
      <div
        role="tablist"
        aria-label="Analysis result views"
        className="mt-6 flex gap-5 overflow-x-auto border-b border-[#E8E4EF]"
      >
        {ANALYSIS_TABS.map((tab) => {
          const hasSaved =
            tab.key === "summary"
              ? Boolean(current?.summary)
              : tab.key === "key_findings"
                ? Boolean(current?.keyFindings)
                : Boolean(current?.researchGaps);
          const isStale =
            tab.key === "summary"
              ? Boolean(current?.summary?.stale)
              : tab.key === "key_findings"
                ? Boolean(current?.keyFindings?.stale)
                : Boolean(current?.researchGaps?.stale);
          const isSelected = activeTab === tab.key;

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.key)}
              className={`relative whitespace-nowrap pb-3 text-xs font-medium transition-colors ${
                isSelected
                  ? "text-[#5832A8]"
                  : "text-[#565066] hover:text-[#15131B]"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <span>{tab.label}</span>
                {hasSaved && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isStale ? "bg-[#8E2A4A]" : "bg-[#6D42C7]"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </span>
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#6D42C7]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Error Message */}
      {runError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{runError}</span>
        </div>
      )}

      {/* Results Body */}
      <div className="mt-5">
        {isLoadingSaved && !activeEntry && runningType !== activeTab ? (
          <div className="flex items-center gap-2 py-8 text-xs text-[#565066]">
            <Loader2 className="h-4 w-4 animate-spin text-[#6D42C7]" aria-hidden="true" />
            <span>Checking saved analyses…</span>
          </div>
        ) : current?.error && !activeEntry ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]">
            <span>{current.error}</span>
            <button
              type="button"
              onClick={() => setReloadCounter((c) => c + 1)}
              className="rounded-md border border-[#D9A7B8] bg-white px-2.5 py-1 font-medium"
            >
              Retry
            </button>
          </div>
        ) : runningType === activeTab ? (
          <div className="flex items-center gap-3 rounded-xl border border-[#DCD2F2] bg-[#FAF9FC] px-5 py-10 text-sm text-[#4A4557]">
            <Loader2 className="h-5 w-5 animate-spin text-[#6D42C7]" aria-hidden="true" />
            <div>
              <p className="font-medium text-[#15131B]">
                Running {activeTabMeta.label.toLowerCase()} with Gemini…
              </p>
              <p className="mt-0.5 text-xs text-[#565066]">
                Verifying section citations against the extracted document.
              </p>
            </div>
          </div>
        ) : !activeEntry ? (
          <div className="rounded-xl border border-dashed border-[#E8E4EF] bg-[#FAF9FC] px-5 py-10 text-center">
            <FileSearch
              className="mx-auto h-6 w-6 text-[#8E86A6]"
              aria-hidden="true"
            />
            <p className="mt-2.5 text-sm font-medium text-[#15131B]">
              No saved {activeTabMeta.label.toLowerCase()} yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#565066]">
              {activeTabMeta.description} Click{" "}
              <strong>{activeTabMeta.buttonLabel}</strong> above when ready.
            </p>
          </div>
        ) : (
          <div>
            {/* Outdated Banner + Rerun Action */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              {activeEntry.stale ? (
                <div className="flex items-center gap-2 rounded-lg border border-[#D9A7B8] bg-[#FDF8FA] px-3 py-1.5 text-xs text-[#7A203E]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Source document changed since this analysis was generated.
                    Rerun for updated results.
                  </span>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 text-[11px] font-medium text-[#5832A8]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>AI Analysis · Saved</span>
                </span>
              )}

              <button
                type="button"
                disabled={runningType !== null || !canAnalyze}
                onClick={() => handleActionClick(activeTab)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E4EF] bg-white px-3 py-1.5 text-xs font-medium text-[#4A4557] hover:border-[#DCD2F2] hover:bg-[#FAF9FC] hover:text-[#15131B] disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Rerun {activeTabMeta.label.toLowerCase()}</span>
              </button>
            </div>

            {/* A. Summary Rendering */}
            {activeTab === "summary" && current?.summary && (
              <div className="space-y-5">
                {current.summary.data.documentTypeNote && (
                  <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#6E6880]">
                    {current.summary.data.documentTypeNote}
                  </p>
                )}

                <p className="text-sm leading-relaxed text-[#15131B]">
                  {current.summary.data.executiveSummary}
                </p>

                {current.summary.data.mainTopic && (
                  <div className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                      Main topic
                    </p>
                    <p className="mt-1 text-sm text-[#15131B]">
                      {current.summary.data.mainTopic}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {current.summary.data.objectives &&
                    current.summary.data.objectives.length > 0 && (
                      <div className="rounded-xl border border-[#E8E4EF] bg-white p-4">
                        <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                          Objectives
                        </p>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#322E3D]">
                          {current.summary.data.objectives.map((obj, i) => (
                            <li key={i}>{obj}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {current.summary.data.methodology && (
                    <div className="rounded-xl border border-[#E8E4EF] bg-white p-4">
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                        Methodology
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#322E3D]">
                        {current.summary.data.methodology}
                      </p>
                    </div>
                  )}
                </div>

                {current.summary.data.keyResults &&
                  current.summary.data.keyResults.length > 0 && (
                    <div className="rounded-xl border border-[#E8E4EF] bg-white p-4">
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                        Key results
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#322E3D]">
                        {current.summary.data.keyResults.map((res, i) => (
                          <li key={i}>{res}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                {current.summary.data.conclusions && (
                  <div className="rounded-xl border border-[#DCD2F2] bg-[#F5F2FC]/60 p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5832A8]">
                      Conclusions
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#15131B]">
                      {current.summary.data.conclusions}
                    </p>
                  </div>
                )}

                <div>
                  <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                    Key highlights & citations
                  </p>
                  <ul className="space-y-3">
                    {current.summary.data.bulletHighlights.map((item, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-3.5"
                      >
                        <p className="text-sm text-[#15131B]">{item.point}</p>
                        <CitationChips
                          documentId={documentId}
                          citations={item.citations}
                          onJumpToSection={onJumpToSection}
                        />
                      </li>
                    ))}
                  </ul>
                </div>

                {current.summary.data.coverageCaveat && (
                  <p className="text-xs italic text-[#565066]">
                    Note: {current.summary.data.coverageCaveat}
                  </p>
                )}

                <ProvenanceFooter
                  provenance={current.summary.provenance}
                  stale={current.summary.stale}
                />
              </div>
            )}

            {/* B. Key Findings Rendering */}
            {activeTab === "key_findings" && current?.keyFindings && (
              <div className="space-y-5">
                <ul className="space-y-3">
                  {current.keyFindings.data.findings.map((finding, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.04em] ${
                            finding.kind === "source_fact"
                              ? "border-[#DCD2F2] bg-white text-[#5832A8]"
                              : "border-[#CFC4E8] bg-[#ECE5FA] text-[#5832A8]"
                          }`}
                        >
                          {finding.kind === "source_fact"
                            ? "Source fact"
                            : "AI synthesis"}
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-medium text-[#15131B]">
                        {finding.statement}
                      </p>
                      {finding.explanation && (
                        <p className="mt-1 text-xs leading-relaxed text-[#4A4557]">
                          {finding.explanation}
                        </p>
                      )}
                      <CitationChips
                        documentId={documentId}
                        citations={finding.citations}
                        onJumpToSection={onJumpToSection}
                      />
                    </li>
                  ))}
                </ul>

                {current.keyFindings.data.conclusions.length > 0 && (
                  <div className="rounded-xl border border-[#DCD2F2] bg-white p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5832A8]">
                      Conclusions
                    </p>
                    <ul className="mt-3 space-y-3">
                      {current.keyFindings.data.conclusions.map((c, idx) => (
                        <li key={idx} className="border-l-2 border-[#6D42C7] pl-3">
                          <p className="text-sm text-[#15131B]">{c.statement}</p>
                          <CitationChips
                            documentId={documentId}
                            citations={c.citations}
                            onJumpToSection={onJumpToSection}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <ProvenanceFooter
                  provenance={current.keyFindings.provenance}
                  stale={current.keyFindings.stale}
                />
              </div>
            )}

            {/* C. Research Gaps Rendering */}
            {activeTab === "research_gaps" && current?.researchGaps && (
              <div className="space-y-5">
                {current.researchGaps.data.gaps.length === 0 ? (
                  <p className="text-sm text-[#565066]">
                    No significant research gaps were identified within the
                    provided text.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {current.researchGaps.data.gaps.map((gap, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#15131B]">
                            {gap.area}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                gap.origin === "explicitly_mentioned"
                                  ? "border-[#DCD2F2] bg-white text-[#15131B]"
                                  : "border-[#CFC4E8] bg-[#ECE5FA] text-[#5832A8]"
                              }`}
                            >
                              {gap.origin === "explicitly_mentioned"
                                ? "Explicit in source"
                                : "AI-inferred gap"}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                                gap.severity === "high"
                                  ? "border-[#15131B] bg-[#15131B] text-white"
                                  : "border-[#E8E4EF] bg-white text-[#565066]"
                              }`}
                            >
                              {gap.severity}
                            </span>
                          </div>
                        </div>

                        <p className="mt-2 text-xs leading-relaxed text-[#322E3D]">
                          {gap.description}
                        </p>

                        <p className="mt-2.5 flex items-start gap-1.5 text-xs text-[#5832A8]">
                          <Lightbulb
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            <strong>Suggested direction:</strong>{" "}
                            {gap.suggestedAction}
                          </span>
                        </p>

                        <CitationChips
                          documentId={documentId}
                          citations={gap.citations}
                          onJumpToSection={onJumpToSection}
                        />
                      </li>
                    ))}
                  </ul>
                )}

                {current.researchGaps.data.limitationsNotedInSource.length >
                  0 && (
                  <div className="rounded-xl border border-[#E8E4EF] bg-white p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                      Limitations explicitly stated in source
                    </p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#322E3D]">
                      {current.researchGaps.data.limitationsNotedInSource.map(
                        (lim, idx) => (
                          <li key={idx}>{lim}</li>
                        )
                      )}
                    </ul>
                  </div>
                )}

                {current.researchGaps.data.futureDirections &&
                  current.researchGaps.data.futureDirections.length > 0 && (
                    <div className="rounded-xl border border-[#DCD2F2] bg-[#F5F2FC]/50 p-4">
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#5832A8]">
                        Potential future directions (AI suggestion)
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#322E3D]">
                        {current.researchGaps.data.futureDirections.map(
                          (dir, idx) => (
                            <li key={idx}>{dir}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}

                <ProvenanceFooter
                  provenance={current.researchGaps.provenance}
                  stale={current.researchGaps.stale}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

