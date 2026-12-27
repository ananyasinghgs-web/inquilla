"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, Layers, Search } from "lucide-react";
import { RESEARCH_SAMPLE_SOURCES } from "@/data/appData";
import { AiAnalysisPanel } from "@/components/app/AiAnalysisPanel";
import { DocumentQaPanel } from "@/components/app/DocumentQaPanel";
import { FileUploadZone } from "@/components/app/FileUploadZone";
import { WritingImprovementPanel } from "@/components/app/WritingImprovementPanel";
import { usePersistedDocuments } from "@/lib/documents/client";

export default function ResearchStudioPage() {
  const searchParams = useSearchParams();
  const initialTitle = searchParams.get("title") ?? "";

  const { files, setFiles, isLoading, loadError, reload } =
    usePersistedDocuments("research");
  const [question, setQuestion] = useState(initialTitle);
  const [selectedAiDocId, setSelectedAiDocId] = useState<string | null>(null);

  const savedCount = files.filter((f) => f.documentId).length;
  const analyzableSources = files.filter(
    (f) =>
      f.documentId && (f.status === "extracted" || f.status === "partial")
  );
  const activeAiDoc =
    analyzableSources.find((f) => f.documentId === selectedAiDocId) ??
    analyzableSources[0] ??
    null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5832A8]">
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>Research Studio</span>
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.025em] text-[#15131B] sm:text-[1.85rem]">
            Gather sources and prepare a synthesis
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#565066]">
            Define your research focus and upload multiple reference documents.
            All extracted sources persist across refreshes.
          </p>
        </div>

        {!isLoading && (
          <span className="font-mono text-xs text-[#565066]">
            {savedCount} saved source{savedCount === 1 ? "" : "s"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <label
              htmlFor="research-question"
              className="block font-display text-base font-semibold text-[#15131B]"
            >
              Research topic or central question
            </label>
            <p className="mt-1 text-xs text-[#565066]">
              Frame the specific question your uploaded sources should answer.
              Notes stay in this browser view only.
            </p>
            <textarea
              id="research-question"
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., How do reflective roofing and canopy programs compare for urban heat reduction over a 10-year horizon?"
              className="mt-4 w-full resize-y rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
            />
          </section>

          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <h2 className="font-display text-base font-semibold text-[#15131B]">
              Reference documents
            </h2>
            <p className="mt-1 text-xs text-[#565066]">
              Upload papers, reports, or markdown notes. Saved sources reload
              automatically on refresh.
            </p>
            <div className="mt-5">
              <FileUploadZone
                studio="research"
                title="Drop one or more source documents"
                description="Extract PDFs, papers, memos, or notes for side-by-side synthesis."
                acceptedFormatsLabel="PDF, DOCX, MD, TXT · Multiple"
                accept=".pdf,.docx,.md,.txt"
                multiple
                files={files}
                onFilesChange={setFiles}
                isLoading={isLoading}
                loadError={loadError}
                onRetryLoad={reload}
                emptyPersistedMessage="No research sources uploaded yet. Upload one or more documents above."
              />
            </div>
          </section>

          {activeAiDoc?.documentId && (
            <>
              <AiAnalysisPanel
                documentId={activeAiDoc.documentId}
                documentName={activeAiDoc.name}
                extractionStatus={activeAiDoc.status ?? "extracted"}
                documentOptions={analyzableSources.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedAiDocId}
              />
              <DocumentQaPanel
                documentId={activeAiDoc.documentId}
                documentName={activeAiDoc.name}
                extractionStatus={activeAiDoc.status ?? "extracted"}
                documentOptions={analyzableSources.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedAiDocId}
              />
              <WritingImprovementPanel
                documentId={activeAiDoc.documentId}
                documentName={activeAiDoc.name}
                defaultAction="rewrite_academic"
                heading="Academic writing improvement"
                subtitle="Refine passages into clear, rigorous scholarly prose without inventing claims or citations."
                documentOptions={analyzableSources.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedAiDocId}
              />
            </>
          )}
        </div>

        <aside className="space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-[#E8E4EF] bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#15131B]">
                Sample reference shelf
              </h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6880]">
                Example
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#6E6880]">
              Static illustration only — not your uploaded files.
            </p>
            <ul className="mt-4 space-y-3">
              {RESEARCH_SAMPLE_SOURCES.map((source) => (
                <li
                  key={source.id}
                  className="flex items-start gap-3 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-3.5"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#DCD2F2] bg-white font-mono text-[11px] font-semibold text-[#6D42C7]">
                    {source.id}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-snug text-[#15131B]">
                      {source.title}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#565066]">
                      <BookOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {source.publisher} · {source.year}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[#E8E4EF] bg-white p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#15131B]">
              <Layers className="h-4 w-4 text-[#6D42C7]" aria-hidden="true" />
              <span>Synthesis pipeline status</span>
            </div>
            <ol className="mt-4 space-y-2.5 text-xs text-[#565066]">
              <li className="flex items-center justify-between">
                <span>1. Source extraction & storage</span>
                <span className="font-mono text-[10px] uppercase text-[#5832A8]">
                  Active
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span>2. Summary, findings & gap analysis</span>
                <span className="font-mono text-[10px] uppercase text-[#5832A8]">
                  Active
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span>3. Streaming Q&A & academic rewriting</span>
                <span className="font-mono text-[10px] uppercase text-[#5832A8]">
                  Active
                </span>
              </li>
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}
