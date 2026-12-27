"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownToLine,
  Check,
  Copy,
  GitBranch,
  Info,
  Loader2,
  PenLine,
  Presentation,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { PresentationOutline } from "@/lib/ai/schemas";
import {
  fetchDocumentAnalyses,
  formatDocumentTimestamp,
  runPresentationOutlineRequest,
  type StoredAnalysisEntry,
} from "@/lib/documents/client";

interface PresentationOutlinePanelProps {
  documentId: string;
  documentName: string;
  extractionStatus: string;
  documentOptions?: { id: string; name: string }[];
  onSelectDocument?: (id: string) => void;
  onLoadIntoScratchpad?: (outline: PresentationOutline) => void;
  onSendSlideToRewriter?: (text: string, label: string) => void;
}

export function PresentationOutlinePanel({
  documentId,
  documentName,
  extractionStatus,
  documentOptions,
  onSelectDocument,
  onLoadIntoScratchpad,
  onSendSlideToRewriter,
}: PresentationOutlinePanelProps) {
  const [consentGranted, setConsentGranted] = useState(false);
  const [pendingRun, setPendingRun] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetSlideCount, setTargetSlideCount] = useState(8);
  const [audience, setAudience] = useState("");
  const [focus, setFocus] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [loadedState, setLoadedState] = useState<{
    docId: string;
    loading: boolean;
    entry: StoredAnalysisEntry<PresentationOutline> | null;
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
          entry: res.analyses?.presentationOutline ?? null,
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
  const canGenerate =
    extractionStatus === "extracted" || extractionStatus === "partial";

  const executeGenerate = async () => {
    setPendingRun(false);
    setError(null);
    setRunning(true);
    try {
      const res = await runPresentationOutlineRequest({
        id: documentId,
        consentConfirmed: true,
        targetSlideCount,
        audience: audience.trim() || undefined,
        focus: focus.trim() || undefined,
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
        err instanceof Error
          ? err.message
          : "Presentation outline generation failed."
      );
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore silently
    }
  };

  const copyFullDeck = (outline: PresentationOutline) => {
    const md = [
      `# ${outline.deckTitle}`,
      "",
      outline.executiveAngle,
      "",
      ...outline.slides.flatMap((s) => [
        `## Slide ${s.slideNumber}: ${s.title}`,
        ...s.bullets.map((b) => `- ${b}`),
        `Speaker notes: ${s.speakerNotes}`,
        "",
      ]),
    ].join("\n");
    void handleCopy(md, "all");
  };

  return (
    <section
      aria-label="AI presentation outline generator"
      className="rounded-2xl border border-[#DCD2F2] bg-white p-6 sm:p-7"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-5 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
            <Presentation className="h-3 w-3" aria-hidden="true" />
            <span>AI Deck Architect</span>
          </span>
          <h2 className="mt-2.5 font-display text-lg font-semibold tracking-[-0.02em] text-[#15131B]">
            Build slides from {documentName}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#565066]">
            Distills uploaded content into slide-by-slide titles, concise
            bullets, and speaker notes with verified source citations.
          </p>
        </div>

        {documentOptions && documentOptions.length > 1 && onSelectDocument && (
          <select
            aria-label="Select source document for deck"
            value={documentId}
            onChange={(e) => {
              setPendingRun(false);
              onSelectDocument(e.target.value);
            }}
            className="max-w-[240px] shrink-0 rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] px-3 py-1.5 text-xs font-medium text-[#15131B]"
          >
            {documentOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Honest export disclaimer */}
      <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] px-3.5 py-2.5 text-[11px] text-[#565066]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6D42C7]" aria-hidden="true" />
        <span>
          Generates structured slide copy and speaker notes only. Downloadable
          binary <code>.pptx</code> file export is not implemented yet — copy
          the Markdown outline or load slides into the scratchpad below.
        </span>
      </div>

      {/* Preferences Row */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-2">
          <label
            htmlFor="deck-slide-count"
            className="block text-[11px] font-medium text-[#4A4557]"
          >
            Slides
          </label>
          <input
            id="deck-slide-count"
            type="number"
            min={3}
            max={20}
            value={targetSlideCount}
            onChange={(e) =>
              setTargetSlideCount(
                Math.min(20, Math.max(3, Number(e.target.value) || 8))
              )
            }
            className="mt-1 w-full rounded-lg border border-[#E8E4EF] bg-white px-3 py-2 text-xs text-[#15131B]"
          />
        </div>
        <div className="sm:col-span-4">
          <label
            htmlFor="deck-audience"
            className="block text-[11px] font-medium text-[#4A4557]"
          >
            Audience (optional)
          </label>
          <input
            id="deck-audience"
            type="text"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            placeholder="e.g., Executive leadership"
            className="mt-1 w-full rounded-lg border border-[#E8E4EF] bg-white px-3 py-2 text-xs text-[#15131B]"
          />
        </div>
        <div className="sm:col-span-4">
          <label
            htmlFor="deck-focus"
            className="block text-[11px] font-medium text-[#4A4557]"
          >
            Focus (optional)
          </label>
          <input
            id="deck-focus"
            type="text"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="e.g., Key findings & roadmap"
            className="mt-1 w-full rounded-lg border border-[#E8E4EF] bg-white px-3 py-2 text-xs text-[#15131B]"
          />
        </div>
        <div className="flex items-end sm:col-span-2">
          <button
            type="button"
            disabled={!canGenerate || running}
            onClick={() => {
              setError(null);
              if (!consentGranted) {
                setPendingRun(true);
                return;
              }
              void executeGenerate();
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#6D42C7] px-3 py-2 text-xs font-medium text-white hover:bg-[#5832A8] disabled:opacity-55 transition-colors"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : entry ? (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{running ? "Building…" : entry ? "Rebuild" : "Generate"}</span>
          </button>
        </div>
      </div>

      {pendingRun && (
        <div
          role="region"
          aria-label="External AI presentation consent"
          className="mt-4 rounded-xl border border-[#6D42C7]/40 bg-[#F5F2FC] p-4"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-[#6D42C7]"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-[#15131B]">
                Confirm sending document content to Google Gemini
              </p>
              <p className="mt-1 text-xs text-[#4A4557]">
                Extracted text from <strong>{documentName}</strong> will be sent
                to Google Gemini to build your grounded slide outline.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConsentGranted(true);
                    void executeGenerate();
                  }}
                  className="rounded-lg bg-[#6D42C7] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#5832A8]"
                >
                  Confirm & generate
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

      {current && !current.loading && entry && (
        <div className="mt-6 space-y-4 border-t border-[#E8E4EF] pt-5">
          {entry.stale && (
            <div className="flex items-center gap-2 rounded-lg border border-[#D9A7B8] bg-[#FDF8FA] px-3 py-2 text-xs text-[#7A203E]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Source document changed since this deck outline was generated.</span>
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#15131B]">
                {entry.data.deckTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#4A4557]">
                {entry.data.executiveAngle}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => copyFullDeck(entry.data)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD2F2] bg-white px-3 py-1.5 text-xs font-medium text-[#15131B] hover:bg-[#F5F2FC]"
              >
                {copiedKey === "all" ? (
                  <Check className="h-3.5 w-3.5 text-[#5832A8]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copiedKey === "all" ? "Copied Markdown" : "Copy outline"}</span>
              </button>
              {onLoadIntoScratchpad && (
                <button
                  type="button"
                  onClick={() => onLoadIntoScratchpad(entry.data)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#15131B] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2A2635]"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Load into scratchpad</span>
                </button>
              )}
            </div>
          </div>

          <ol className="space-y-3">
            {entry.data.slides.map((slide) => {
              const copyText = `${slide.title}\n${slide.bullets.map((b) => `- ${b}`).join("\n")}\n\nSpeaker notes: ${slide.speakerNotes}`;
              return (
                <li
                  key={slide.slideNumber}
                  className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#DCD2F2] bg-white font-mono text-[11px] font-semibold text-[#5832A8]">
                        {String(slide.slideNumber).padStart(2, "0")}
                      </span>
                      <p className="text-sm font-semibold text-[#15131B]">
                        {slide.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(copyText, `s-${slide.slideNumber}`)
                        }
                        className="rounded-md border border-[#E8E4EF] bg-white px-2 py-1 text-[10px] font-medium text-[#4A4557] hover:bg-[#F5F2FC]"
                      >
                        {copiedKey === `s-${slide.slideNumber}` ? "Copied" : "Copy"}
                      </button>
                      {onSendSlideToRewriter && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendSlideToRewriter(
                              `${slide.title}\n${slide.bullets.map((b) => `- ${b}`).join("\n")}`,
                              `Slide ${slide.slideNumber}`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCD2F2] bg-white px-2 py-1 text-[10px] font-medium text-[#5832A8] hover:bg-[#F5F2FC]"
                        >
                          <PenLine className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>Improve</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <ul className="mt-2.5 list-disc space-y-1 pl-9 text-xs leading-relaxed text-[#322E3D]">
                    {slide.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>

                  <p className="mt-3 ml-4 border-l-2 border-[#DCD2F2] pl-3 text-[11px] italic leading-relaxed text-[#565066]">
                    Speaker notes: {slide.speakerNotes}
                  </p>

                  {slide.citations.length > 0 && (
                    <div className="mt-2.5 ml-4 flex flex-wrap gap-1.5">
                      {slide.citations.map((c, ci) => (
                        <Link
                          key={`${c.sectionId}-${ci}`}
                          href={`/dashboard/navigator?doc=${encodeURIComponent(documentId)}&section=${encodeURIComponent(c.sectionId)}`}
                          title={`"${c.quote}"`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCD2F2] bg-white px-2 py-0.5 font-mono text-[10px] text-[#5832A8] hover:bg-[#ECE5FA]"
                        >
                          <GitBranch className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span className="truncate max-w-[180px]">
                            {c.pageNumber
                              ? `p. ${c.pageNumber}`
                              : c.title ?? c.index ?? c.sectionId}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8E4EF] pt-3 font-mono text-[10px] text-[#6E6880]">
            <span>{entry.data.groundedCaveat ?? entry.data.summaryNote}</span>
            <span>
              {entry.provenance.model} ·{" "}
              {formatDocumentTimestamp(entry.provenance.analyzedAt)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

