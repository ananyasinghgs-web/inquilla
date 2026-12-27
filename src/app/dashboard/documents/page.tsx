"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  FileText,
  FolderOpen,
  GitBranch,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  SAMPLE_DOCUMENTS,
  type DocumentStudioFilter,
} from "@/data/appData";
import {
  FileUploadZone,
  type SelectedLocalFile,
} from "@/components/app/FileUploadZone";
import {
  fetchDocumentAiOverviews,
  formatDocumentTimestamp,
  getStudioHref,
  getStudioLabel,
  normalizeExtractionStatus,
  usePersistedDocuments,
  type DocumentAiOverview,
} from "@/lib/documents/client";
import { formatBytes } from "@/lib/documents/constants";
import type { DocumentStudio, PublicDocumentDTO } from "@/lib/documents/types";

const FILTERS: DocumentStudioFilter[] = [
  "All",
  "Resume",
  "Report",
  "Presentation",
  "Research",
];

function getStatusBadge(status: string, extractionStatus?: string) {
  const norm = normalizeExtractionStatus(extractionStatus);
  if (status === "extracted" || norm === "extracted") {
    return {
      label: "Extracted",
      style: "bg-[#F5F2FC] text-[#5832A8] border-[#DCD2F2]",
    };
  }
  if (status === "needs_ocr" || norm === "needs_ocr") {
    return {
      label: "Needs OCR",
      style: "bg-[#15131B] text-white border-[#15131B]",
    };
  }
  if (status === "partial" || norm === "partial") {
    return {
      label: "Partial",
      style: "bg-[#ECE5FA] text-[#5832A8] border-[#CFC4E8]",
    };
  }
  if (status === "failed" || norm === "failed") {
    return {
      label: "Failed",
      style: "bg-[#FBECEF] text-[#8E2A4A] border-[#D9A7B8]",
    };
  }
  return {
    label: "Pending",
    style: "bg-[#FAF9FC] text-[#565066] border-[#E8E4EF]",
  };
}

function matchesStudioFilter(
  studio: DocumentStudio,
  filter: DocumentStudioFilter
): boolean {
  if (filter === "All") return true;
  if (filter === "Resume") return studio === "resume";
  if (filter === "Report") return studio === "report";
  if (filter === "Presentation") return studio === "presentation";
  if (filter === "Research") return studio === "research";
  return true;
}

export default function MyDocumentsPage() {
  const [query, setQuery] = useState("");
  const [studioFilter, setStudioFilter] =
    useState<DocumentStudioFilter>("All");
  const [showUpload, setShowUpload] = useState(false);
  const [showSamples, setShowSamples] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [aiOverviews, setAiOverviews] = useState<
    Record<string, DocumentAiOverview>
  >({});
  const [expandedSummaryId, setExpandedSummaryId] = useState<string | null>(
    null
  );

  const {
    documents,
    files,
    setFiles,
    isLoading,
    loadError,
    reload,
  } = usePersistedDocuments();

  // Load real per-document AI status & saved summary snippets without calling Gemini
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchDocumentAiOverviews(controller.signal)
      .then((map) => {
        if (active) setAiOverviews(map);
      })
      .catch(() => {
        // Non-fatal: library still lists documents cleanly
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [documents]);

  // Combine persisted API records with any newly uploaded items in this session without duplicates
  const realDocuments = useMemo<PublicDocumentDTO[]>(() => {
    const byId = new Map<string, PublicDocumentDTO>();
    for (const f of files) {
      if (!f.documentId) continue;
      if (
        f.status !== "extracted" &&
        f.status !== "partial" &&
        f.status !== "needs_ocr" &&
        f.status !== "uploaded" &&
        f.status !== "failed"
      ) {
        continue;
      }
      const existingApi = documents.find((d) => d.id === f.documentId);
      if (existingApi) {
        byId.set(existingApi.id, existingApi);
      } else {
        byId.set(f.documentId, {
          id: f.documentId,
          originalName: f.name,
          format: (f.name.split(".").pop()?.toLowerCase() ?? "txt") as PublicDocumentDTO["format"],
          detectedMime: f.type,
          sizeBytes: f.size,
          sha256Prefix: f.sha256Prefix ?? "",
          studio: "library",
          status: f.status,
          stageNote: f.stageNote ?? "",
          isSample: false,
          createdAt: f.createdAt ?? new Date().toISOString(),
          updatedAt: f.createdAt ?? new Date().toISOString(),
          extractionStatus: normalizeExtractionStatus(f.extractionStatus),
          extractionSummary: f.extractionSummary,
          analysisStatus: "pending_stage_3_5",
          error: f.error,
        });
      }
    }
    for (const d of documents) {
      if (!byId.has(d.id)) {
        byId.set(d.id, d);
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }, [documents, files]);

  const filteredReal = useMemo(() => {
    const q = query.trim().toLowerCase();
    return realDocuments.filter((doc) => {
      const studioOk = matchesStudioFilter(doc.studio, studioFilter);
      const queryOk =
        !q ||
        doc.originalName.toLowerCase().includes(q) ||
        getStudioLabel(doc.studio).toLowerCase().includes(q) ||
        doc.format.toLowerCase().includes(q);
      return studioOk && queryOk;
    });
  }, [realDocuments, query, studioFilter]);

  const handleDelete = async (doc: PublicDocumentDTO) => {
    setDeleteError(null);
    setDeletingId(doc.id);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}`, {
        method: "DELETE",
      });
      if (!res.ok && res.status !== 404) {
        setDeleteError(`Could not delete "${doc.originalName}". Please retry.`);
        return;
      }
      setFiles(files.filter((item) => item.documentId !== doc.id));
      reload();
    } catch {
      setDeleteError(`Network error while deleting "${doc.originalName}".`);
    } finally {
      setDeletingId(null);
    }
  };

  // Only show new uploads (not the entire library) inside the compact upload drawer
  const [uploadDrawerFiles, setUploadDrawerFiles] = useState<
    SelectedLocalFile[]
  >([]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5832A8]">
            <FolderOpen className="h-3 w-3" aria-hidden="true" />
            <span>My Documents</span>
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.025em] text-[#15131B] sm:text-[1.85rem]">
            Your document library
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#565066]">
            All real documents uploaded across your studios persist privately in{" "}
            <code className="font-mono text-xs">.inquilla-data/</code> and reload
            on refresh.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowUpload((v) => !v)}
          className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#6D42C7] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors"
        >
          {showUpload ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close uploader</span>
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload document</span>
            </>
          )}
        </button>
      </div>

      {/* Expandable Upload Panel */}
      {showUpload && (
        <section className="rounded-2xl border border-[#DCD2F2] bg-white p-6">
          <FileUploadZone
            studio="library"
            title="Upload documents to your library"
            description="Uploaded files are validated, extracted server-side, and immediately appear in the table below."
            acceptedFormatsLabel="PDF, DOCX, PPTX, MD, TXT"
            accept=".pdf,.docx,.pptx,.md,.txt"
            multiple
            files={uploadDrawerFiles}
            onFilesChange={(next) => {
              setUploadDrawerFiles(next);
              if (
                next.some(
                  (f) =>
                    f.documentId &&
                    !documents.some((d) => d.id === f.documentId)
                )
              ) {
                reload();
              }
            }}
            compact
          />
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="relative max-w-md flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E6880]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search uploaded documents..."
            aria-label="Search uploaded documents"
            className="w-full rounded-lg border border-[#E8E4EF] bg-white py-2 pl-10 pr-4 text-sm text-[#15131B] placeholder:text-[#8E86A6] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20"
          />
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter documents by studio"
        >
          {FILTERS.map((item) => {
            const active = studioFilter === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={active}
                onClick={() => setStudioFilter(item)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#6D42C7] bg-[#6D42C7] text-white"
                    : "border-[#E8E4EF] bg-white text-[#4A4557] hover:border-[#DCD2F2] hover:bg-[#F5F2FC]"
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{deleteError}</span>
        </div>
      )}

      {/* Real Uploaded Documents Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white">
        <div className="flex items-center justify-between border-b border-[#E8E4EF] bg-[#FAF9FC] px-6 py-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#565066]">
            Uploaded documents ({filteredReal.length})
          </p>
          <button
            type="button"
            onClick={reload}
            disabled={isLoading}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#6D42C7] hover:text-[#5832A8] disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        {isLoading && realDocuments.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-14 text-sm text-[#565066]">
            <Loader2 className="h-4 w-4 animate-spin text-[#6D42C7]" aria-hidden="true" />
            <span>Loading saved documents…</span>
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <AlertCircle className="h-6 w-6 text-[#8E2A4A]" aria-hidden="true" />
            <p className="text-sm text-[#7A203E]">{loadError}</p>
            <button
              type="button"
              onClick={reload}
              className="rounded-lg border border-[#DCD2F2] bg-white px-4 py-2 text-xs font-medium text-[#5832A8] hover:bg-[#F5F2FC]"
            >
              Retry
            </button>
          </div>
        ) : filteredReal.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-[#15131B]">
              {realDocuments.length === 0
                ? "No real documents uploaded yet"
                : "No matching documents"}
            </p>
            <p className="mt-1 text-sm text-[#565066]">
              {realDocuments.length === 0
                ? "Upload a PDF, DOCX, PPTX, MD, or TXT file to populate your library."
                : "Try adjusting your search query or studio filter."}
            </p>
            {realDocuments.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setStudioFilter("All");
                }}
                className="mt-4 rounded-lg border border-[#DCD2F2] bg-white px-4 py-2 text-xs font-medium text-[#5832A8] hover:bg-[#F5F2FC]"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E8E4EF] bg-white font-mono text-[11px] uppercase tracking-[0.08em] text-[#6E6880]">
                  <th className="px-6 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium">Workspace</th>
                  <th className="px-4 py-3 font-medium">Extraction / OCR</th>
                  <th className="px-4 py-3 font-medium">AI & Saved Outputs</th>
                  <th className="px-4 py-3 font-medium">Uploaded</th>
                  <th className="px-6 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4EF]">
                {filteredReal.map((doc) => {
                  const badge = getStatusBadge(
                    doc.status,
                    doc.extractionStatus
                  );
                  const summary = doc.extractionSummary;
                  const aiInfo = aiOverviews[doc.id];
                  const savedTags: string[] = [];
                  if (aiInfo?.hasSummary) savedTags.push("Summary");
                  if (aiInfo?.hasKeyFindings) savedTags.push("Findings");
                  if (aiInfo?.hasResearchGaps) savedTags.push("Gaps");
                  if (aiInfo?.hasResumeAnalysis) savedTags.push("Resume audit");
                  if (aiInfo?.hasPresentationOutline) savedTags.push("Deck outline");
                  if ((aiInfo?.qaTurnsCount ?? 0) > 0)
                    savedTags.push(`${aiInfo!.qaTurnsCount} Q&A`);
                  if ((aiInfo?.writingRevisionsCount ?? 0) > 0)
                    savedTags.push(`${aiInfo!.writingRevisionsCount} edit${aiInfo!.writingRevisionsCount === 1 ? "" : "s"}`);

                  const canOpenAi =
                    doc.status === "extracted" || doc.status === "partial";
                  const showSnippet =
                    expandedSummaryId === doc.id && Boolean(aiInfo?.summarySnippet);

                  return (
                    <React.Fragment key={doc.id}>
                      <tr className="transition-colors hover:bg-[#FAF9FC]/70">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F5F2FC] text-[#6D42C7]">
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-medium text-[#15131B]">
                                {doc.originalName}
                              </p>
                              <p className="text-xs text-[#565066]">
                                <span className="font-mono uppercase">{doc.format}</span> ·{" "}
                                {formatBytes(doc.sizeBytes)}
                                {summary
                                  ? ` · ${summary.wordCount.toLocaleString()} words · ${summary.sectionCount} sections${
                                      summary.tableCount > 0
                                        ? ` · ${summary.tableCount} tables`
                                        : ""
                                    }`
                                  : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-[#4A4557]">
                          {getStudioLabel(doc.studio)}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.style}`}
                            >
                              {badge.label}
                            </span>
                            {summary?.ocrPageCount ? (
                              <span className="inline-flex rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2 py-0.5 font-mono text-[10px] text-[#5832A8]">
                                OCR {summary.ocrPageCount}p
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1">
                            {savedTags.length > 0 ? (
                              <>
                                {savedTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex rounded border border-[#DCD2F2] bg-[#F5F2FC] px-1.5 py-0.5 font-mono text-[10px] text-[#5832A8]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {aiInfo?.summarySnippet && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSummaryId((prev) =>
                                        prev === doc.id ? null : doc.id
                                      )
                                    }
                                    className="ml-1 text-[10px] font-medium text-[#6D42C7] underline-offset-2 hover:underline"
                                  >
                                    {showSnippet ? "Hide summary" : "View summary"}
                                  </button>
                                )}
                              </>
                            ) : aiInfo ? (
                              <span className="text-xs text-[#6E6880]">
                                {!aiInfo.aiConfigured
                                  ? "API key missing"
                                  : aiInfo.aiReady
                                    ? "Ready for AI"
                                    : doc.status === "needs_ocr"
                                      ? "Run OCR first"
                                      : "Extract first"}
                              </span>
                            ) : (
                              <span className="text-xs text-[#8E86A6]">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4 font-mono text-xs text-[#6E6880]">
                          {formatDocumentTimestamp(doc.createdAt)}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Link
                              href={getStudioHref(doc.studio)}
                              className="rounded-md px-2.5 py-1 text-xs font-medium text-[#6D42C7] hover:bg-[#F5F2FC] transition-colors"
                            >
                              Open
                            </Link>
                            {canOpenAi && (
                              <Link
                                href={`/dashboard/navigator?doc=${encodeURIComponent(doc.id)}`}
                                title="Open AI tools & Navigator"
                                className="inline-flex items-center gap-1 rounded-md border border-[#DCD2F2] bg-[#F5F2FC] px-2 py-1 text-[11px] font-medium text-[#5832A8] hover:bg-[#ECE5FA] transition-colors"
                              >
                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                                <span>AI</span>
                              </Link>
                            )}
                            <Link
                              href={`/dashboard/navigator?doc=${encodeURIComponent(doc.id)}`}
                              aria-label={`Open ${doc.originalName} in Document Navigator`}
                              className="inline-flex items-center rounded-md p-1.5 text-[#565066] hover:bg-[#F5F2FC] hover:text-[#6D42C7] transition-colors"
                            >
                              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                            <button
                              type="button"
                              disabled={deletingId === doc.id}
                              onClick={() => void handleDelete(doc)}
                              aria-label={`Delete ${doc.originalName}`}
                              className="inline-flex items-center rounded-md p-1.5 text-[#6E6880] hover:bg-[#FBECEF] hover:text-[#8E2A4A] disabled:opacity-50 transition-colors"
                            >
                              {deletingId === doc.id ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {showSnippet && aiInfo?.summarySnippet && (
                        <tr className="bg-[#FAF9FC]">
                          <td colSpan={6} className="px-6 py-3 text-xs text-[#322E3D]">
                            <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.06em] text-[#5832A8]">
                              Saved summary preview:
                            </span>
                            {aiInfo.summarySnippet}
                            {aiInfo.summarySnippet.length >= 220 ? "…" : ""}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Clearly Separated Optional Sample Reference Items */}
      <section className="rounded-2xl border border-[#E8E4EF] bg-[#FAF9FC]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div>
            <p className="text-xs font-medium text-[#4A4557]">
              Example sample records{" "}
              <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6880]">
                · Not real uploads
              </span>
            </p>
            <p className="text-[11px] text-[#6E6880]">
              Kept separate from your real uploaded library for reference only.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSamples((v) => !v)}
            className="rounded-lg border border-[#E8E4EF] bg-white px-3 py-1.5 text-xs font-medium text-[#4A4557] hover:bg-[#F5F2FC] hover:text-[#5832A8]"
          >
            {showSamples ? "Hide samples" : "Show samples"}
          </button>
        </div>

        {showSamples && (
          <div className="overflow-x-auto border-t border-[#E8E4EF] bg-white">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <tbody className="divide-y divide-[#E8E4EF]">
                {SAMPLE_DOCUMENTS.map((doc) => (
                  <tr key={doc.id} className="text-[#565066]">
                    <td className="px-6 py-3 font-medium text-[#15131B]">
                      {doc.title}
                    </td>
                    <td className="px-4 py-3">{doc.studio} Studio</td>
                    <td className="px-4 py-3 font-mono">{doc.format}</td>
                    <td className="px-6 py-3 text-right font-mono text-[10px] uppercase text-[#6E6880]">
                      Sample
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
