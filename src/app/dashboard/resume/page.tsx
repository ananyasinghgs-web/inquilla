"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, FileText } from "lucide-react";
import { FileUploadZone } from "@/components/app/FileUploadZone";
import { ResumeAnalysisPanel } from "@/components/app/ResumeAnalysisPanel";
import { WritingImprovementPanel } from "@/components/app/WritingImprovementPanel";
import { usePersistedDocuments } from "@/lib/documents/client";

const REVIEW_DIMENSIONS = [
  {
    title: "Role alignment",
    detail: "Compare resume phrasing directly against the optional target role.",
  },
  {
    title: "Missing sections & gaps",
    detail: "Spot absent or thin core sections without fabricating content.",
  },
  {
    title: "Stronger bullet wording",
    detail: "Rewrite vague tasks into sharper bullets using supplied facts only.",
  },
  {
    title: "Skills & achievements",
    detail: "Surface practical suggestions for clarity, ordering, and outcomes.",
  },
];

export default function ResumeStudioPage() {
  const searchParams = useSearchParams();
  const initialTitle = searchParams.get("title") ?? "";

  const { files, setFiles, isLoading, loadError, reload } =
    usePersistedDocuments("resume");
  const [roleTitle, setRoleTitle] = useState(initialTitle);
  const [jobDescription, setJobDescription] = useState("");
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null);
  const [rewriterSeed, setRewriterSeed] = useState<{
    value: string;
    token: number;
    label?: string;
  } | null>(null);

  const savedCount = files.filter((f) => f.documentId).length;
  const analyzableResumes = files.filter(
    (f) =>
      f.documentId && (f.status === "extracted" || f.status === "partial")
  );
  const activeResume =
    analyzableResumes.find((f) => f.documentId === selectedResumeId) ??
    analyzableResumes[0] ??
    null;
  const latestSaved = files.find((f) => f.documentId);

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5832A8]">
            <FileText className="h-3 w-3" aria-hidden="true" />
            <span>Resume Studio</span>
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.025em] text-[#15131B] sm:text-[1.85rem]">
            Prepare a resume for focused review
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#565066]">
            Upload your current resume draft and optionally add a target role
            description to set up your workspace.
          </p>
        </div>

        <Link
          href="/dashboard/documents"
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2 text-xs font-medium text-[#15131B] hover:border-[#DCD2F2] hover:bg-[#FAF9FC] transition-colors"
        >
          <span>View library</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Setup Canvas */}
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#15131B]">
                1. Resume documents
              </h2>
              {!isLoading && (
                <span className="font-mono text-[11px] text-[#6E6880]">
                  {savedCount} saved
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#565066]">
              Uploaded resumes persist across refreshes and are extracted
              server-side.
            </p>
            <div className="mt-5">
              <FileUploadZone
                studio="resume"
                title="Drop your resume file"
                description="Upload a single-page or multi-page resume to extract and inspect its content."
                acceptedFormatsLabel="PDF, DOCX, TXT"
                accept=".pdf,.docx,.txt"
                files={files}
                onFilesChange={setFiles}
                isLoading={isLoading}
                loadError={loadError}
                onRetryLoad={reload}
                emptyPersistedMessage="No resumes uploaded yet. Upload a PDF, DOCX, or TXT resume above to get started."
              />
            </div>
          </section>

          <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
            <h2 className="font-display text-base font-semibold text-[#15131B]">
              2. Target role brief (optional)
            </h2>
            <p className="mt-1 text-xs text-[#565066]">
              Optional context sent with your resume only after you confirm
              Gemini analysis.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="resume-role-title"
                  className="block text-xs font-medium text-[#4A4557]"
                >
                  Target role or draft label
                </label>
                <input
                  id="resume-role-title"
                  type="text"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="e.g., Senior Product Manager — Enterprise SaaS"
                  className="mt-1.5 w-full rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="resume-jd"
                  className="block text-xs font-medium text-[#4A4557]"
                >
                  Job description notes
                </label>
                <textarea
                  id="resume-jd"
                  rows={5}
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste key responsibilities, qualifications, or positioning goals..."
                  className="mt-1.5 w-full resize-y rounded-lg border border-[#E8E4EF] bg-white px-3.5 py-2.5 text-sm leading-relaxed text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
                />
              </div>
            </div>
          </section>

          {activeResume?.documentId && (
            <>
              <ResumeAnalysisPanel
                documentId={activeResume.documentId}
                documentName={activeResume.name}
                extractionStatus={activeResume.status ?? "extracted"}
                targetRole={roleTitle}
                jobDescription={jobDescription}
                documentOptions={analyzableResumes.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedResumeId}
                onSendToRewriter={(text, label) =>
                  setRewriterSeed({ value: text, token: Date.now(), label })
                }
              />
              <WritingImprovementPanel
                documentId={activeResume.documentId}
                documentName={activeResume.name}
                defaultAction="resume_bullets"
                heading="Improve resume wording & bullet points"
                subtitle="Paste any summary or bullet to rewrite cleanly in a professional tone without inventing qualifications or metrics."
                seedText={rewriterSeed}
                documentOptions={analyzableResumes.map((f) => ({
                  id: f.documentId!,
                  name: f.name,
                }))}
                onSelectDocument={setSelectedResumeId}
              />
            </>
          )}
        </div>

        {/* Right Review Scope Rail */}
        <aside className="space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-[#E8E4EF] bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#15131B]">
                Review scope
              </h2>
              <span className="rounded bg-[#F5F2FC] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#5832A8]">
                Active
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#565066]">
              Resume Studio evaluates extracted drafts across four grounded
              dimensions (explicit consent required):
            </p>
            <ul className="mt-5 space-y-4">
              {REVIEW_DIMENSIONS.map((item) => (
                <li key={item.title} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#6D42C7]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-medium text-[#15131B]">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#565066]">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-[#15131B] p-6 text-white">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#C4B0F2]">
              Workspace Status
            </p>
            <p className="mt-2 text-sm font-medium">
              {latestSaved
                ? `${latestSaved.name}`
                : isLoading
                  ? "Checking saved resumes…"
                  : "No resume uploaded yet"}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A9A1BE]">
              {savedCount > 0
                ? `${savedCount} persisted resume${savedCount === 1 ? "" : "s"} stored privately. AI review and rewriting require explicit consent before contacting Gemini.`
                : "Upload a resume to enable grounded AI audits and wording improvements without modifying your original file."}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
