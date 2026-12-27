"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GitBranch, Sparkles } from "lucide-react";
import { AiAnalysisPanel } from "@/components/app/AiAnalysisPanel";
import { DocumentQaPanel } from "@/components/app/DocumentQaPanel";
import { FileUploadZone } from "@/components/app/FileUploadZone";
import { WritingImprovementPanel } from "@/components/app/WritingImprovementPanel";
import { usePersistedDocuments } from "@/lib/documents/client";

const REPORT_BLUEPRINT = [
  { index: "01", name: "Executive Summary", note: "Core decision & scope" },
  { index: "02", name: "Context & Baseline", note: "Current metrics & framing" },
  { index: "03", name: "Analytical Findings", note: "Evidence-backed insights" },
  { index: "04", name: "Recommendations", note: "Actionable next steps" },
  { index: "05", name: "Appendix & Sources", note: "Supporting references" },
];

export default function ReportStudioPage() {
  const searchParams = useSearchParams();
  const initialTitle = searchParams.get("title") ?? "";

  const { files, setFiles, isLoading, loadError, reload } =
    usePersistedDocuments("report");
  const [title, setTitle] = useState(initialTitle);
  const [audience, setAudience] = useState("Executive leadership");
  const [tone, setTone] = useState("Analytical & concise");
  const [selectedAiDocId, setSelectedAiDocId] = useState<string | null>(null);

  const savedCount = files.filter((f) => f.documentId).length;
  const analyzableReports = files.filter(
    (f) =>
      f.documentId && (f.status === "extracted" || f.status === "partial")
  );
  const activeAiDoc =
    analyzableReports.find((f) => f.documentId === selectedAiDocId) ??
    analyzableReports[0] ??
    null;
  const newestNavigable = files.find(
    (f) =>
      f.documentId &&
      (f.status === "extracted" ||
        f.status === "partial" ||
        f.status === "needs_ocr")
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5832A8]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>Report Studio</span>
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.025em] text-[#15131B] sm:text-[1.85rem]">
            Structure briefs and strategic reports
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#565066]">
            Upload an existing draft or supporting brief to extract headings,
            tables, and text ready for structural inspection.
          </p>
        </div>

        <Link
          href={
            newestNavigable?.documentId
              ? `/dashboard/navigator?doc=${encodeURIComponent(newestNavigable.documentId)}`
              : "/dashboard/navigator"
          }
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#DCD2F2] bg-white px-3.5 py-2 text-xs font-medium text-[#15131B] hover:border-[#6D42C7] hover:bg-[#F5F2FC] transition-colors"
        >
          <GitBranch className="h-3.5 w-3.5 text-[#6D42C7]" aria-hidden="true" />
          <span>
            {newestNavigable ? "Open latest in Navigator" : "Open Navigator"}
          </span>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#15131B]">
                Report drafts
              </h2>
              {!isLoading && (
                <span className="font-mono text-[11px] text-[#6E6880]">
                  {savedCount} saved
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#565066]">
              Saved reports reload automatically from private local storage and
              display real extraction stats and text previews.
            </p>
            <div className="mt-5">
              <FileUploadZone
                studio="report"
                title="Drop your report or brief"
                description="Supports executive reports, whitepapers, policy memos, and working drafts."
                acceptedFormatsLabel="PDF, DOCX, MD, TXT"
                accept=".pdf,.docx,.md,.txt"
                files={files}
                onFilesChange={setFiles}
                isLoading={isLoading}
                loadError={loadError}
                onRetryLoad={reload}
                emptyPersistedMessage="No report drafts uploaded yet. Upload a PDF, DOCX, MD, or TXT report above."
              />
            </div>
          </section>

          {activeAiDoc?.documentId && (
            <>
              <AiAnalysisPanel
                documentId={activeAiDoc.documentId}
                documentName={activeAiDoc.name}
                extractionStatus={activeAiDoc.status ?? "extracted"}
                documentOptions={analyzableReports.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedAiDocId}
              />
              <DocumentQaPanel
                documentId={activeAiDoc.documentId}
                documentName={activeAiDoc.name}
                extractionStatus={activeAiDoc.status ?? "extracted"}
                documentOptions={analyzableReports.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedAiDocId}
              />
              <WritingImprovementPanel
                documentId={activeAiDoc.documentId}
                documentName={activeAiDoc.name}
                defaultAction="clarity"
                documentOptions={analyzableReports.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedAiDocId}
              />
            </>
          )}

          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <h2 className="font-display text-base font-semibold text-[#15131B]">
              Report configuration
            </h2>
            <p className="mt-1 text-xs text-[#565066]">
              Define framing preferences for this browser view.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="report-title"
                  className="block text-xs font-medium text-[#4A4557]"
                >
                  Document title
                </label>
                <input
                  id="report-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Annual Renewable Grid Transition Report 2026"
                  className="mt-1.5 w-full rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="report-audience"
                  className="block text-xs font-medium text-[#4A4557]"
                >
                  Primary audience
                </label>
                <select
                  id="report-audience"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm text-[#15131B] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
                >
                  <option>Executive leadership</option>
                  <option>Board of directors</option>
                  <option>Client stakeholders</option>
                  <option>Policy & regulatory team</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="report-tone"
                  className="block text-xs font-medium text-[#4A4557]"
                >
                  Target register
                </label>
                <select
                  id="report-tone"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm text-[#15131B] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
                >
                  <option>Analytical & concise</option>
                  <option>Strategic & persuasive</option>
                  <option>Technical & detailed</option>
                  <option>Neutral briefing</option>
                </select>
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-[#E8E4EF] bg-white p-6">
            <h2 className="font-display text-sm font-semibold text-[#15131B]">
              Reference blueprint
            </h2>
            <p className="mt-1 text-xs text-[#565066]">
              Example hierarchy used to frame clarity and section balance.
            </p>
            <ol className="mt-5 divide-y divide-[#E8E4EF]">
              {REPORT_BLUEPRINT.map((sec) => (
                <li
                  key={sec.index}
                  className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <span className="font-mono text-xs font-semibold text-[#6D42C7]">
                    {sec.index}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-[#15131B]">
                      {sec.name}
                    </p>
                    <p className="text-xs text-[#565066]">{sec.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-2xl border border-[#E8E4EF] bg-[#FAF9FC] p-5 text-xs leading-relaxed text-[#565066]">
            <p className="font-medium text-[#15131B]">
              Session state: {audience} · {tone}
            </p>
            <p className="mt-1">
              Grounded summaries, findings, research gaps, streaming Q&A, and
              writing improvement are active with verified citations.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
