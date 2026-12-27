"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  GitBranch,
  Loader2,
  PenLine,
  Plus,
  Presentation,
  Trash2,
} from "lucide-react";
import { INITIAL_SLIDE_DRAFT, type SlideDraft } from "@/data/appData";
import { FileUploadZone } from "@/components/app/FileUploadZone";
import { PresentationOutlinePanel } from "@/components/app/PresentationOutlinePanel";
import { WritingImprovementPanel } from "@/components/app/WritingImprovementPanel";
import {
  fetchDocumentWithContent,
  usePersistedDocuments,
} from "@/lib/documents/client";
import type { NormalizedDocument } from "@/lib/documents/types";

export default function PresentationStudioPage() {
  const searchParams = useSearchParams();
  const initialTitle = searchParams.get("title") ?? "";

  const { files, setFiles, isLoading, loadError, reload } =
    usePersistedDocuments("presentation");
  const [deckTitle, setDeckTitle] = useState(
    initialTitle || "Product Narrative Deck"
  );
  const [slides, setSlides] = useState<SlideDraft[]>(INITIAL_SLIDE_DRAFT);
  const [newSlideTitle, setNewSlideTitle] = useState("");
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [rewriterSeed, setRewriterSeed] = useState<{
    value: string;
    token: number;
    label?: string;
  } | null>(null);

  const analyzableFiles = files.filter(
    (f) =>
      f.documentId && (f.status === "extracted" || f.status === "partial")
  );
  const activeDoc =
    analyzableFiles.find((f) => f.documentId === selectedDocId) ??
    analyzableFiles[0] ??
    null;

  // Load real extracted slides for the newest persisted PPTX deck when present
  const [deckState, setDeckState] = useState<{
    docId: string;
    content: NormalizedDocument | null;
    loading: boolean;
  } | null>(null);

  const latestPptxId = files.find(
    (f) =>
      f.documentId &&
      f.name.toLowerCase().endsWith(".pptx") &&
      (f.status === "extracted" || f.status === "partial")
  )?.documentId;

  useEffect(() => {
    if (!latestPptxId) return;

    const controller = new AbortController();
    let active = true;

    async function loadDeck() {
      setDeckState({ docId: latestPptxId!, content: null, loading: true });
      try {
        const res = await fetchDocumentWithContent(
          latestPptxId!,
          controller.signal
        );
        if (!active) return;
        setDeckState({
          docId: latestPptxId!,
          content: res.extractedContent,
          loading: false,
        });
      } catch {
        if (!active || controller.signal.aborted) return;
        setDeckState({ docId: latestPptxId!, content: null, loading: false });
      }
    }

    void loadDeck();

    return () => {
      active = false;
      controller.abort();
    };
  }, [latestPptxId]);

  const extractedDeck =
    latestPptxId && deckState?.docId === latestPptxId
      ? deckState.content
      : null;
  const deckContentLoading = Boolean(
    latestPptxId && (!deckState || (deckState.docId === latestPptxId && deckState.loading))
  );

  const savedCount = files.filter((f) => f.documentId).length;

  const addSlide = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSlideTitle.trim();
    if (!cleaned) return;
    setSlides((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}`,
        title: cleaned,
        purpose: "Draft slide placeholder — add talking points later.",
        duration: "60s",
      },
    ]);
    setNewSlideTitle("");
  };

  const removeSlide = (id: string) => {
    setSlides((prev) => prev.filter((slide) => slide.id !== id));
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5832A8]">
            <Presentation className="h-3 w-3" aria-hidden="true" />
            <span>Presentation Studio</span>
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.025em] text-[#15131B] sm:text-[1.85rem]">
            Shape clear slide arcs and pacing
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#565066]">
            Upload source notes or an existing PPTX deck to extract slides in
            true presentation order alongside speaker notes.
          </p>
        </div>

        <span className="font-mono text-xs text-[#565066]">
          {savedCount} saved · {slides.length} outline slides
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* Upload Source Deck or Notes */}
          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <h2 className="font-display text-base font-semibold text-[#15131B]">
              Source decks or briefing notes
            </h2>
            <p className="mt-1 text-xs text-[#565066]">
              Saved presentations persist across refreshes with real slide
              ordering, titles, bullets, and speaker notes.
            </p>
            <div className="mt-5">
              <FileUploadZone
                studio="presentation"
                title="Drop a deck or outline document"
                description="Upload a PPTX, PDF, DOCX, MD, or TXT file to extract its real structure."
                acceptedFormatsLabel="PPTX, PDF, DOCX, MD, TXT"
                accept=".pptx,.pdf,.docx,.md,.txt"
                files={files}
                onFilesChange={setFiles}
                isLoading={isLoading}
                loadError={loadError}
                onRetryLoad={reload}
                emptyPersistedMessage="No presentation files uploaded yet. Upload a PPTX deck or briefing notes above."
                compact
              />
            </div>
          </section>

          {/* Real Extracted PPTX Slide Breakdown (only shown when a real PPTX exists) */}
          {deckContentLoading && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[#E8E4EF] bg-white px-6 py-4 text-xs text-[#565066]">
              <Loader2 className="h-4 w-4 animate-spin text-[#6D42C7]" aria-hidden="true" />
              <span>Loading extracted slide content…</span>
            </div>
          )}

          {extractedDeck && extractedDeck.sections.length > 0 && (
            <section className="rounded-2xl border border-[#DCD2F2] bg-white p-6 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#6D42C7]">
                    Extracted from uploaded file
                  </span>
                  <h2 className="mt-1 font-display text-base font-semibold text-[#15131B]">
                    {extractedDeck.fileName}
                  </h2>
                </div>
                <Link
                  href={`/dashboard/navigator?doc=${encodeURIComponent(extractedDeck.documentId)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD2F2] bg-[#F5F2FC] px-3 py-1.5 text-xs font-medium text-[#5832A8] hover:bg-[#ECE5FA] transition-colors"
                >
                  <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open in Navigator</span>
                </Link>
              </div>

              <ol className="mt-5 space-y-2.5">
                {extractedDeck.sections.map((slide) => (
                  <li
                    key={slide.id}
                    className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DCD2F2] bg-white font-mono text-xs font-semibold text-[#5832A8]">
                          {String(slide.slideNumber ?? slide.index).padStart(
                            2,
                            "0"
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#15131B]">
                            {slide.title}
                          </p>
                          {slide.lowText && (
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#6D42C7]">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              <span>Little or no extractable text on this slide</span>
                            </p>
                          )}
                          {slide.paragraphs.length > 0 && (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#4A4557]">
                              {slide.paragraphs.join(" ")}
                            </p>
                          )}
                          {slide.speakerNotes && (
                            <p className="mt-2 border-l-2 border-[#DCD2F2] pl-2.5 text-[11px] italic text-[#565066]">
                              Notes: {slide.speakerNotes}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-[#6E6880]">
                          {slide.wordCount}w
                        </span>
                        {(slide.paragraphs.length > 0 || slide.title) && (
                          <button
                            type="button"
                            onClick={() =>
                              setRewriterSeed({
                                value: `${slide.title}\n${slide.paragraphs.join("\n")}`.trim(),
                                token: Date.now(),
                                label: `Slide ${slide.slideNumber ?? slide.index}`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCD2F2] bg-white px-2 py-1 text-[10px] font-medium text-[#5832A8] hover:bg-[#F5F2FC]"
                          >
                            <PenLine className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Improve</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* AI Presentation Outline & Slide Writing Improvement */}
          {activeDoc?.documentId && (
            <>
              <PresentationOutlinePanel
                documentId={activeDoc.documentId}
                documentName={activeDoc.name}
                extractionStatus={activeDoc.status ?? "extracted"}
                documentOptions={analyzableFiles.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedDocId}
                onLoadIntoScratchpad={(outline) => {
                  setDeckTitle(outline.deckTitle);
                  setSlides(
                    outline.slides.map((s) => ({
                      id: `ai-s-${s.slideNumber}-${Date.now()}`,
                      title: s.title,
                      purpose: s.bullets.join(" • "),
                      duration: "60s",
                    }))
                  );
                }}
                onSendSlideToRewriter={(text, label) =>
                  setRewriterSeed({ value: text, token: Date.now(), label })
                }
              />
              <WritingImprovementPanel
                documentId={activeDoc.documentId}
                documentName={activeDoc.name}
                defaultAction="shorten"
                heading="Improve slide text"
                subtitle="Tighten slide bullets for readability or rewrite titles and speaker notes while keeping source facts intact."
                seedText={rewriterSeed}
                documentOptions={analyzableFiles.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedDocId}
              />
            </>
          )}

          {/* Local Interactive Slide Sequence Outline (Clearly labeled as scratchpad) */}
          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#15131B]">
                  Sample outline scratchpad
                </h2>
                <p className="mt-0.5 text-xs text-[#565066]">
                  Local browser scratchpad (example seed). Not saved to the
                  database and separate from uploaded decks above.
                </p>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#6E6880]">
                Example · 16:9
              </span>
            </div>

            <div className="mt-4">
              <label
                htmlFor="deck-title-input"
                className="block text-xs font-medium text-[#4A4557]"
              >
                Scratchpad title
              </label>
              <input
                id="deck-title-input"
                type="text"
                value={deckTitle}
                onChange={(e) => setDeckTitle(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2 text-sm text-[#15131B] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
              />
            </div>

            <ol className="mt-5 space-y-2.5">
              {slides.map((slide, idx) => (
                <li
                  key={slide.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DCD2F2] bg-white font-mono text-xs font-semibold text-[#5832A8]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#15131B]">
                        {slide.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#565066]">
                        {slide.purpose}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-[#6E6880]">
                      {slide.duration}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSlide(slide.id)}
                      aria-label={`Remove slide ${slide.title}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#6E6880] hover:bg-white hover:text-[#15131B] transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>

            <form
              onSubmit={addSlide}
              className="mt-4 flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={newSlideTitle}
                onChange={(e) => setNewSlideTitle(e.target.value)}
                placeholder="Add a slide heading..."
                aria-label="New slide heading"
                className="flex-1 rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2 text-sm text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6D42C7] px-4 py-2 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add slide</span>
              </button>
            </form>
          </section>
        </div>

        {/* Right Deck Preview Card */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="overflow-hidden rounded-2xl bg-[#15131B] p-6 text-white">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#C4B0F2]">
              {extractedDeck ? "Latest Uploaded Deck" : "Scratchpad Preview"}
            </p>
            <h3 className="mt-4 font-display text-xl font-semibold leading-tight tracking-[-0.02em]">
              {extractedDeck
                ? extractedDeck.metadata.title || extractedDeck.fileName
                : deckTitle || "Untitled Presentation"}
            </h3>
            <div className="mt-6 flex items-center justify-between border-t border-white/15 pt-4 font-mono text-[11px] text-[#A9A1BE]">
              <span>
                {extractedDeck
                  ? `${extractedDeck.stats.slideCount ?? extractedDeck.sections.length} slides`
                  : `${slides.length} slides`}
              </span>
              <span>{extractedDeck ? "Real file" : "Example"}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E8E4EF] bg-white p-6">
            <h2 className="font-display text-sm font-semibold text-[#15131B]">
              Capabilities & limits
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#565066]">
              <li>• Grounded slide outlines & speaker notes active (consent required).</li>
              <li>• Improve existing PPTX slide copy side by side.</li>
              <li>• Binary <code>.pptx</code> file export is not generated yet — copy Markdown outline instead.</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
