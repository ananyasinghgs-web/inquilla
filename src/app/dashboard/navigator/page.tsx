"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  FileText,
  GitBranch,
  Loader2,
  PenLine,
  RotateCcw,
  ScanText,
} from "lucide-react";
import { NAVIGATOR_NODES, type NavigatorNode } from "@/data/previewData";
import { AiAnalysisPanel } from "@/components/app/AiAnalysisPanel";
import { DocumentQaPanel } from "@/components/app/DocumentQaPanel";
import { FileUploadZone } from "@/components/app/FileUploadZone";
import { WritingImprovementPanel } from "@/components/app/WritingImprovementPanel";
import {
  fetchDocumentWithContent,
  getStudioLabel,
  normalizeExtractionStatus,
  triggerDocumentOcr,
  usePersistedDocuments,
} from "@/lib/documents/client";
import {
  OCR_LANGUAGE_LABELS,
  SUPPORTED_OCR_LANGUAGES,
  formatBytes,
} from "@/lib/documents/constants";
import type {
  NormalizedDocument,
  NormalizedSection,
  PublicDocumentDTO,
} from "@/lib/documents/types";

interface FlatSection {
  section: NormalizedSection;
  depth: number;
}

function flattenSections(
  nodes: NormalizedSection[],
  depth = 0
): FlatSection[] {
  const result: FlatSection[] = [];
  for (const node of nodes) {
    result.push({ section: node, depth });
    if (node.children && node.children.length > 0) {
      result.push(...flattenSections(node.children, depth + 1));
    }
  }
  return result;
}

type SampleStatusFilter = "All" | NavigatorNode["status"];

const SAMPLE_STATUS_BADGES: Record<NavigatorNode["status"], string> = {
  Strong: "bg-[#F5F2FC] text-[#5832A8] border-[#DCD2F2]",
  "Needs citation": "bg-[#15131B] text-white border-[#15131B]",
  Tighten: "bg-[#FAF9FC] text-[#4A4557] border-[#CFC4E8]",
};

const HEADING_SOURCE_LABEL: Record<
  NormalizedSection["headingSource"],
  { label: string; style: string }
> = {
  source: {
    label: "Source heading",
    style: "bg-[#F5F2FC] text-[#5832A8] border-[#DCD2F2]",
  },
  inferred: {
    label: "Inferred heading",
    style: "bg-[#FAF9FC] text-[#4A4557] border-[#CFC4E8]",
  },
  none: {
    label: "Untitled block",
    style: "bg-[#FAF9FC] text-[#6E6880] border-[#E8E4EF]",
  },
};

export default function DocumentNavigatorPage() {
  const searchParams = useSearchParams();
  const requestedDocId = searchParams.get("doc");
  const requestedSectionId = searchParams.get("section");

  // Load ALL real persisted documents across workspaces
  const {
    files,
    setFiles,
    documents,
    isLoading: docsLoading,
    loadError: docsError,
    reload: reloadDocs,
  } = usePersistedDocuments();

  const [viewMode, setViewMode] = useState<"real" | "sample">("real");
  const [manualDocId, setManualDocId] = useState<string | null>(null);

  // Full normalized AST state keyed by documentId so no synchronous reset effect is needed
  const [detailState, setDetailState] = useState<{
    docId: string;
    meta: PublicDocumentDTO | null;
    content: NormalizedDocument | null;
    error: string | null;
    loading: boolean;
  } | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    null
  );
  const [ocrLanguage, setOcrLanguage] = useState<string>("eng");
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [rewriterSeed, setRewriterSeed] = useState<{
    value: string;
    token: number;
    label?: string;
  } | null>(null);

  const handleRunOcr = async () => {
    if (!selectedDocId) return;
    setOcrError(null);
    setOcrRunning(true);
    try {
      const res = await triggerDocumentOcr(selectedDocId, ocrLanguage);
      setDetailState({
        docId: selectedDocId,
        meta: res.document,
        content: res.extractedContent,
        error: null,
        loading: false,
      });
      reloadDocs();
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : "OCR processing failed.");
    } finally {
      setOcrRunning(false);
    }
  };

  // Sample mode state (kept cleanly isolated from real data)
  const [sampleFilter, setSampleFilter] = useState<SampleStatusFilter>("All");
  const [sampleNodeId, setSampleNodeId] = useState<string>(
    NAVIGATOR_NODES[2].id
  );

  // Derive available real persisted records (including newly uploaded ones from FileUploadZone)
  const selectableDocs = useMemo(() => {
    const byId = new Map<string, PublicDocumentDTO>();
    for (const d of documents) {
      byId.set(d.id, d);
    }
    for (const f of files) {
      if (f.documentId && !byId.has(f.documentId)) {
        byId.set(f.documentId, {
          id: f.documentId,
          originalName: f.name,
          format: (f.name.split(".").pop()?.toLowerCase() ?? "txt") as PublicDocumentDTO["format"],
          detectedMime: f.type,
          sizeBytes: f.size,
          sha256Prefix: f.sha256Prefix ?? "",
          studio: "navigator",
          status: f.status ?? "uploaded",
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
    return Array.from(byId.values());
  }, [documents, files]);

  // Purely derived active document ID: manual choice -> URL `?doc=` -> newest extracted -> null
  let selectedDocId: string | null = null;
  if (manualDocId && selectableDocs.some((d) => d.id === manualDocId)) {
    selectedDocId = manualDocId;
  } else if (requestedDocId) {
    selectedDocId = requestedDocId;
  } else if (selectableDocs.length > 0) {
    const preferred =
      selectableDocs.find(
        (d) =>
          d.status === "extracted" ||
          d.status === "partial" ||
          d.status === "needs_ocr"
      ) ?? selectableDocs[0];
    selectedDocId = preferred.id;
  }

  const setSelectedDocId = (nextId: string | null) => {
    setManualDocId(nextId);
    setSelectedSectionId(null);
  };

  // Fetch full extracted structure for the selected real document
  useEffect(() => {
    if (viewMode !== "real" || !selectedDocId) return;

    const controller = new AbortController();
    let active = true;

    async function loadContent() {
      setDetailState({
        docId: selectedDocId!,
        meta: null,
        content: null,
        error: null,
        loading: true,
      });
      try {
        const res = await fetchDocumentWithContent(
          selectedDocId!,
          controller.signal
        );
        if (!active) return;
        setDetailState({
          docId: selectedDocId!,
          meta: res.document,
          content: res.extractedContent,
          error: null,
          loading: false,
        });
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setDetailState({
          docId: selectedDocId!,
          meta: null,
          content: null,
          error:
            err instanceof Error
              ? err.message
              : "Could not load document structure.",
          loading: false,
        });
      }
    }

    void loadContent();

    return () => {
      active = false;
      controller.abort();
    };
  }, [viewMode, selectedDocId]);

  const activeDetail =
    viewMode === "real" && selectedDocId && detailState?.docId === selectedDocId
      ? detailState
      : null;
  const activeDocMeta = activeDetail?.meta ?? null;
  const activeContent = activeDetail?.content ?? null;
  const contentError = activeDetail?.error ?? null;
  const contentLoading = Boolean(
    viewMode === "real" &&
      selectedDocId &&
      (!activeDetail || activeDetail.loading)
  );

  const flatRealSections = useMemo(
    () => (activeContent ? flattenSections(activeContent.sections) : []),
    [activeContent]
  );

  const activeRealSection =
    flatRealSections.find(
      (item) =>
        item.section.id === (selectedSectionId ?? requestedSectionId)
    )?.section ??
    flatRealSections[0]?.section ??
    null;

  const visibleSampleNodes = useMemo(
    () =>
      sampleFilter === "All"
        ? NAVIGATOR_NODES
        : NAVIGATOR_NODES.filter((n) => n.status === sampleFilter),
    [sampleFilter]
  );

  const activeSampleNode =
    visibleSampleNodes.find((n) => n.id === sampleNodeId) ??
    visibleSampleNodes[0] ??
    NAVIGATOR_NODES[0];

  const sampleTotalWords = NAVIGATOR_NODES.reduce((sum, n) => sum + n.words, 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E4EF] pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5832A8]">
            <GitBranch className="h-3 w-3" aria-hidden="true" />
            <span>Document Navigator</span>
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-[-0.025em] text-[#15131B] sm:text-[1.85rem]">
            Inspect hierarchy and extracted structure
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#565066]">
            Browse the real extracted hierarchy of your uploaded documents, or
            switch to the labelled sample brief for illustration.
          </p>
        </div>

        {/* Clean Real vs Sample Toggle */}
        <div
          className="inline-flex rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] p-1"
          role="group"
          aria-label="Navigator data source"
        >
          <button
            type="button"
            aria-pressed={viewMode === "real"}
            onClick={() => setViewMode("real")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === "real"
                ? "bg-white text-[#5832A8] shadow-xs"
                : "text-[#565066] hover:text-[#15131B]"
            }`}
          >
            My uploads ({selectableDocs.length})
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "sample"}
            onClick={() => setViewMode("sample")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === "sample"
                ? "bg-white text-[#5832A8] shadow-xs"
                : "text-[#565066] hover:text-[#15131B]"
            }`}
          >
            Sample brief (Example)
          </button>
        </div>
      </div>

      {/* ========================= REAL UPLOADED DOCUMENTS MODE ========================= */}
      {viewMode === "real" && (
        <section
          aria-label="Uploaded document structure explorer"
          className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white"
        >
          {/* Document Selector Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E4EF] bg-[#FAF9FC] px-6 py-4">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <label
                htmlFor="navigator-doc-select"
                className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6E6880]"
              >
                Document
              </label>
              <select
                id="navigator-doc-select"
                disabled={docsLoading || selectableDocs.length === 0}
                value={selectedDocId ?? ""}
                onChange={(e) => setSelectedDocId(e.target.value || null)}
                className="max-w-full rounded-lg border border-[#E8E4EF] bg-white px-3 py-1.5 text-sm font-medium text-[#15131B] focus:border-[#6D42C7] focus:outline-none focus:ring-2 focus:ring-[#6D42C7]/20 disabled:opacity-60 sm:min-w-[280px]"
              >
                {selectableDocs.length === 0 ? (
                  <option value="">No uploaded documents yet</option>
                ) : (
                  selectableDocs.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.originalName} ({getStudioLabel(doc.studio)} ·{" "}
                      {doc.status === "uploaded"
                        ? "pending"
                        : doc.status.replace("_", " ")}
                      )
                    </option>
                  ))
                )}
              </select>
            </div>

            {activeContent && (
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#565066]">
                <span className="rounded bg-[#F5F2FC] px-2 py-0.5 text-[#5832A8] font-medium">
                  Real file
                </span>
                <span>
                  {activeContent.stats.wordCount.toLocaleString()} words
                </span>
                <span>·</span>
                <span>{activeContent.stats.sectionCount} sections</span>
                {activeContent.stats.tableCount > 0 && (
                  <>
                    <span>·</span>
                    <span>{activeContent.stats.tableCount} tables</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Loading list */}
          {docsLoading && selectableDocs.length === 0 && (
            <div className="flex items-center justify-center gap-2.5 px-6 py-16 text-sm text-[#565066]">
              <Loader2 className="h-4 w-4 animate-spin text-[#6D42C7]" aria-hidden="true" />
              <span>Loading persisted documents…</span>
            </div>
          )}

          {/* Error loading list */}
          {!docsLoading && docsError && (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <AlertCircle className="h-6 w-6 text-[#8E2A4A]" aria-hidden="true" />
              <p className="text-sm text-[#7A203E]">{docsError}</p>
              <button
                type="button"
                onClick={reloadDocs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD2F2] bg-white px-4 py-2 text-xs font-medium text-[#5832A8] hover:bg-[#F5F2FC]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Empty state when no uploads exist */}
          {!docsLoading && !docsError && selectableDocs.length === 0 && (
            <div className="px-6 py-16 text-center">
              <FileText
                className="mx-auto h-7 w-7 text-[#8E86A6]"
                aria-hidden="true"
              />
              <h2 className="mt-3 font-display text-base font-semibold text-[#15131B]">
                No uploaded documents to navigate yet
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-[#565066]">
                Upload a PDF, DOCX, MD, or TXT document below (or from any
                studio) to inspect its real extracted structure here.
              </p>
              <button
                type="button"
                onClick={() => setViewMode("sample")}
                className="mt-4 rounded-lg border border-[#DCD2F2] bg-white px-4 py-2 text-xs font-medium text-[#5832A8] hover:bg-[#F5F2FC]"
              >
                View labelled sample brief
              </button>
            </div>
          )}

          {/* Loading selected document content */}
          {!docsError && selectedDocId && contentLoading && (
            <div className="flex items-center justify-center gap-2.5 px-6 py-16 text-sm text-[#565066]">
              <Loader2 className="h-4 w-4 animate-spin text-[#6D42C7]" aria-hidden="true" />
              <span>Loading extracted document structure…</span>
            </div>
          )}

          {/* Error loading selected document */}
          {!contentLoading && contentError && (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-[#7A203E]">{contentError}</p>
            </div>
          )}

          {/* Legacy / Pending Extraction State (e.g., Stage 3.1 records with pending_stage_3_2) */}
          {!contentLoading &&
            !contentError &&
            activeDocMeta &&
            !activeContent && (
              <div className="px-6 py-14 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] text-[#565066]">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-base font-semibold text-[#15131B]">
                  {activeDocMeta.originalName}
                </h2>
                <p className="mt-1 font-mono text-xs text-[#6E6880]">
                  {activeDocMeta.format.toUpperCase()} ·{" "}
                  {formatBytes(activeDocMeta.sizeBytes)} · Pending extraction
                </p>
                <p className="mx-auto mt-3 max-w-md text-sm text-[#565066]">
                  {activeDocMeta.stageNote ||
                    "This document was uploaded before Stage 3.2 extraction was enabled. Re-upload it to generate a real navigable hierarchy."}
                </p>
              </div>
            )}

          {/* Scanned PDF needing OCR */}
          {!contentLoading &&
            !contentError &&
            activeContent &&
            activeContent.extractionStatus === "needs_ocr" && (
              <div className="px-6 py-14 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#15131B] text-white">
                  <ScanText className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-base font-semibold text-[#15131B]">
                  Scanned PDF detected — OCR available
                </h2>
                <p className="mx-auto mt-2 max-w-lg text-sm text-[#565066]">
                  {activeContent.warnings[0] ??
                    "This PDF contains little or no selectable text. Run local OCR below to extract readable text."}
                </p>
                <p className="mt-2 font-mono text-[11px] text-[#6E6880]">
                  {activeContent.stats.pageCount ?? 0} page(s) · Processed
                  locally with tesseract.js (pre-OCR snapshot preserved)
                </p>
                <div className="mt-5 inline-flex flex-wrap items-center justify-center gap-2">
                  <select
                    aria-label="Select OCR language"
                    value={ocrLanguage}
                    disabled={ocrRunning}
                    onChange={(e) => setOcrLanguage(e.target.value)}
                    className="rounded-lg border border-[#E8E4EF] bg-white px-3 py-2 text-xs text-[#15131B]"
                  >
                    {SUPPORTED_OCR_LANGUAGES.map((code) => (
                      <option key={code} value={code}>
                        {OCR_LANGUAGE_LABELS[code]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={ocrRunning}
                    onClick={() => void handleRunOcr()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#6D42C7] px-4 py-2 text-xs font-medium text-white hover:bg-[#5832A8] disabled:opacity-60 transition-colors"
                  >
                    {ocrRunning ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Running local OCR…</span>
                      </>
                    ) : (
                      <>
                        <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Run local OCR</span>
                      </>
                    )}
                  </button>
                </div>
                {ocrError && (
                  <p role="alert" className="mt-3 text-xs text-[#7A203E]">
                    {ocrError}
                  </p>
                )}
              </div>
            )}

          {/* Failed Extraction */}
          {!contentLoading &&
            !contentError &&
            activeContent &&
            activeContent.extractionStatus === "failed" && (
              <div className="px-6 py-14 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#FBECEF] text-[#8E2A4A]">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-base font-semibold text-[#15131B]">
                  Extraction failed for {activeContent.fileName}
                </h2>
                <p className="mx-auto mt-2 max-w-lg text-sm text-[#7A203E]">
                  {activeContent.error?.message ??
                    "This file could not be extracted into sections."}
                </p>
              </div>
            )}

          {/* Real Extracted Hierarchy Tree + Inspector */}
          {!contentLoading &&
            !contentError &&
            activeContent &&
            (activeContent.extractionStatus === "extracted" ||
              activeContent.extractionStatus === "partial") &&
            flatRealSections.length > 0 && (
              <>
                {activeContent.warnings.length > 0 && (
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E4EF] bg-[#FAF9FC] px-6 py-3">
                    <ul className="space-y-1 text-xs text-[#4A4557]">
                      {activeContent.warnings.map((w) => (
                        <li key={w} className="flex items-start gap-2">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6D42C7]"
                            aria-hidden="true"
                          />
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>

                    {activeContent.pagesNeedingOcr &&
                      activeContent.pagesNeedingOcr.length > 0 &&
                      activeContent.format === "pdf" && (
                        <div className="inline-flex shrink-0 flex-wrap items-center gap-2">
                          <select
                            aria-label="Select OCR language"
                            value={ocrLanguage}
                            disabled={ocrRunning}
                            onChange={(e) => setOcrLanguage(e.target.value)}
                            className="rounded-md border border-[#E8E4EF] bg-white px-2.5 py-1 text-[11px] text-[#15131B]"
                          >
                            {SUPPORTED_OCR_LANGUAGES.map((code) => (
                              <option key={code} value={code}>
                                {OCR_LANGUAGE_LABELS[code]}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={ocrRunning}
                            onClick={() => void handleRunOcr()}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#15131B] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#2A2635] disabled:opacity-60 transition-colors"
                          >
                            {ocrRunning ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                <span>Running OCR…</span>
                              </>
                            ) : (
                              <>
                                <ScanText className="h-3 w-3" aria-hidden="true" />
                                <span>
                                  OCR {activeContent.pagesNeedingOcr.length}p
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                  </div>
                )}

                {ocrError && (
                  <p
                    role="alert"
                    className="border-b border-[#D9A7B8] bg-[#FDF8FA] px-6 py-2 text-xs text-[#7A203E]"
                  >
                    {ocrError}
                  </p>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Left Real Hierarchy Tree */}
                  <div className="max-h-[34rem] overflow-y-auto border-b border-[#E8E4EF] p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
                    <p className="mb-3 px-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[#6E6880]">
                      Extracted structure ({flatRealSections.length})
                    </p>

                    <ul className="space-y-0.5">
                      {flatRealSections.map(({ section, depth }) => {
                        const isSelected = activeRealSection?.id === section.id;
                        return (
                          <li
                            key={section.id}
                            style={{
                              paddingLeft: `${Math.min(depth, 4) * 16}px`,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedSectionId(section.id)}
                              aria-pressed={isSelected}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                                isSelected
                                  ? "bg-[#F5F2FC] text-[#5832A8]"
                                  : "text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B]"
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[10px] text-[#6D42C7] shrink-0">
                                  {section.index}
                                </span>
                                <span className="truncate text-sm font-medium">
                                  {section.title}
                                </span>
                              </span>
                              <span className="font-mono text-[10px] text-[#6E6880] shrink-0">
                                {section.wordCount}w
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Right Real Section Content Inspector */}
                  {activeRealSection && (
                    <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7 max-h-[34rem] overflow-y-auto">
                      <div className="space-y-5">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs text-[#6D42C7]">
                              Section {activeRealSection.index}
                              {activeRealSection.pageNumber !== undefined
                                ? ` · Page ${activeRealSection.pageNumber}`
                                : activeRealSection.slideNumber !== undefined
                                  ? ` · Slide ${activeRealSection.slideNumber}`
                                  : ` · H${activeRealSection.level}`}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                                HEADING_SOURCE_LABEL[
                                  activeRealSection.headingSource
                                ].style
                              }`}
                            >
                              {
                                HEADING_SOURCE_LABEL[
                                  activeRealSection.headingSource
                                ].label
                              }
                            </span>
                            {activeRealSection.textSource === "ocr" && (
                              <span className="inline-flex rounded-full border border-[#DCD2F2] bg-[#F5F2FC] px-2.5 py-0.5 text-[11px] font-medium text-[#5832A8]">
                                OCR
                                {activeRealSection.ocrConfidence !== undefined
                                  ? ` · ${activeRealSection.ocrConfidence}% conf`
                                  : ""}
                              </span>
                            )}
                          </div>

                          <h2 className="mt-2.5 font-display text-xl font-semibold text-[#15131B]">
                            {activeRealSection.title}
                          </h2>
                        </div>

                        {activeRealSection.lowText && (
                          <div className="flex items-start gap-2 rounded-lg border border-[#DCD2F2] bg-[#FAF9FC] p-3 text-xs text-[#4A4557]">
                            <AlertTriangle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6D42C7]"
                              aria-hidden="true"
                            />
                            <span>
                              This {activeRealSection.kind === "slide" ? "slide" : "page"} contains little or no extractable text.
                            </span>
                          </div>
                        )}

                        {activeRealSection.paragraphs.length > 0 && (
                          <div className="space-y-3 text-sm leading-relaxed text-[#322E3D]">
                            {activeRealSection.paragraphs.map((p, idx) => (
                              <p key={idx} className="whitespace-pre-line">
                                {p}
                              </p>
                            ))}
                          </div>
                        )}

                        {activeRealSection.lists &&
                          activeRealSection.lists.map((list, lIdx) =>
                            list.ordered ? (
                              <ol
                                key={lIdx}
                                className="list-decimal space-y-1.5 pl-5 text-sm text-[#322E3D]"
                              >
                                {list.items.map((it, i) => (
                                  <li key={i}>{it}</li>
                                ))}
                              </ol>
                            ) : (
                              <ul
                                key={lIdx}
                                className="list-disc space-y-1.5 pl-5 text-sm text-[#322E3D]"
                              >
                                {list.items.map((it, i) => (
                                  <li key={i}>{it}</li>
                                ))}
                              </ul>
                            )
                          )}

                        {activeRealSection.tables &&
                          activeRealSection.tables.map((table, tIdx) => (
                            <div
                              key={tIdx}
                              className="overflow-x-auto rounded-xl border border-[#E8E4EF]"
                            >
                              <table className="w-full border-collapse text-left text-xs">
                                {table.headers && (
                                  <thead className="bg-[#FAF9FC] text-[#4A4557]">
                                    <tr>
                                      {table.headers.map((h, hi) => (
                                        <th
                                          key={hi}
                                          className="border-b border-[#E8E4EF] px-3 py-2 font-semibold"
                                        >
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                )}
                                <tbody className="divide-y divide-[#E8E4EF]">
                                  {table.rows.map((row, ri) => (
                                    <tr key={ri}>
                                      {row.map((cell, ci) => (
                                        <td
                                          key={ci}
                                          className="px-3 py-2 text-[#322E3D]"
                                        >
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ))}

                        {activeRealSection.codeBlocks &&
                          activeRealSection.codeBlocks.map((cb, cIdx) => (
                            <pre
                              key={cIdx}
                              className="overflow-x-auto rounded-xl border border-[#E8E4EF] bg-[#15131B] p-4 font-mono text-xs text-[#E7DEFC]"
                            >
                              <code>{cb.code}</code>
                            </pre>
                          ))}

                        {activeRealSection.speakerNotes && (
                          <div className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4">
                            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6880]">
                              Speaker notes
                            </p>
                            <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-[#4A4557]">
                              {activeRealSection.speakerNotes}
                            </p>
                          </div>
                        )}

                        {activeRealSection.paragraphs.length === 0 &&
                          !activeRealSection.lists?.length &&
                          !activeRealSection.tables?.length &&
                          !activeRealSection.codeBlocks?.length &&
                          !activeRealSection.speakerNotes && (
                            <p className="text-xs italic text-[#6E6880]">
                              Heading container only — select a child subsection
                              for body text.
                            </p>
                          )}
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E8E4EF] pt-4 text-xs text-[#565066]">
                        <span>
                          Section length:{" "}
                          <strong className="font-mono text-[#15131B]">
                            {activeRealSection.wordCount.toLocaleString()} words
                          </strong>
                        </span>
                        <div className="flex flex-wrap items-center gap-3">
                          {activeRealSection.paragraphs.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setRewriterSeed({
                                  value: activeRealSection.paragraphs.join("\n\n"),
                                  token: Date.now(),
                                  label: `Sec ${activeRealSection.index} · ${activeRealSection.title}`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD2F2] bg-[#F5F2FC] px-3 py-1 text-[11px] font-medium text-[#5832A8] hover:bg-[#ECE5FA] transition-colors"
                            >
                              <PenLine className="h-3 w-3" aria-hidden="true" />
                              <span>Improve this section</span>
                            </button>
                          )}
                          <span className="font-mono text-[11px] text-[#6E6880]">
                            AI tools active below
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
        </section>
      )}

      {/* ========================= LABELLED SAMPLE BRIEF MODE ========================= */}
      {viewMode === "sample" && (
        <section
          aria-label="Sample document structure explorer"
          className="overflow-hidden rounded-2xl border border-[#E8E4EF] bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E4EF] bg-[#FAF9FC] px-6 py-4">
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-[#15131B]">
                Q4 Grid Resilience Strategy Brief
              </p>
              <p className="text-xs text-[#565066]">
                Example sample structure only — not a real uploaded document
              </p>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter sample sections by status"
            >
              {(["All", "Strong", "Needs citation", "Tighten"] as const).map(
                (status) => {
                  const active = sampleFilter === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSampleFilter(status)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-[#6D42C7] bg-[#6D42C7] text-white"
                          : "border-[#E8E4EF] bg-white text-[#4A4557] hover:border-[#DCD2F2] hover:bg-[#F5F2FC]"
                      }`}
                    >
                      {status}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="border-b border-[#E8E4EF] p-5 lg:col-span-5 lg:border-b-0 lg:border-r">
              <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.08em] text-[#6E6880]">
                Sample outline ({visibleSampleNodes.length})
              </p>

              <ul className="space-y-1">
                {visibleSampleNodes.map((node) => {
                  const isSelected = node.id === activeSampleNode.id;
                  return (
                    <li
                      key={node.id}
                      className={
                        sampleFilter === "All" && node.level === 2
                          ? "relative pl-5 before:absolute before:left-2 before:top-0 before:bottom-0 before:w-px before:bg-[#E8E4EF]"
                          : ""
                      }
                    >
                      <button
                        type="button"
                        onClick={() => setSampleNodeId(node.id)}
                        aria-pressed={isSelected}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? "bg-[#F5F2FC] text-[#5832A8]"
                            : "text-[#4A4557] hover:bg-[#FAF9FC] hover:text-[#15131B]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] text-[#6D42C7] shrink-0">
                            {node.index}
                          </span>
                          <span className="truncate text-sm font-medium">
                            {node.title}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-[#6E6880] shrink-0">
                          {node.words}w
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[#6D42C7]">
                    Section {activeSampleNode.index} · Sample
                  </span>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      SAMPLE_STATUS_BADGES[activeSampleNode.status]
                    }`}
                  >
                    {activeSampleNode.status}
                  </span>
                </div>

                <h2 className="mt-3 font-display text-xl font-semibold text-[#15131B]">
                  {activeSampleNode.title}
                </h2>

                <blockquote className="mt-4 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] p-4 text-sm italic leading-relaxed text-[#4A4557]">
                  “{activeSampleNode.excerpt}”
                </blockquote>

                <div className="mt-6">
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6E6880]">
                    Example observation (Sample)
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[#15131B]">
                    {activeSampleNode.note}
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#E8E4EF] pt-4 text-xs text-[#565066]">
                <span>Section length: {activeSampleNode.words} words</span>
                <span>
                  Share of brief:{" "}
                  <strong className="font-mono text-[#15131B]">
                    {Math.round((activeSampleNode.words / sampleTotalWords) * 100)}%
                  </strong>
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* AI Analysis & Streaming Q&A Panels for Active Real Document (Stages 3.5b & 3.5c) */}
      {viewMode === "real" &&
        activeContent &&
        (activeContent.extractionStatus === "extracted" ||
          activeContent.extractionStatus === "partial") && (
          <>
            <AiAnalysisPanel
              documentId={activeContent.documentId}
              documentName={activeContent.fileName}
              extractionStatus={activeContent.extractionStatus}
              onJumpToSection={(sectionId) => {
                setSelectedSectionId(sectionId);
              }}
            />
            <DocumentQaPanel
              documentId={activeContent.documentId}
              documentName={activeContent.fileName}
              extractionStatus={activeContent.extractionStatus}
              onJumpToSection={(sectionId) => {
                setSelectedSectionId(sectionId);
              }}
            />
            <WritingImprovementPanel
              documentId={activeContent.documentId}
              documentName={activeContent.fileName}
              defaultAction="clarity"
              heading="Improve selected section"
              subtitle="Click 'Improve this section' above or paste any passage to rewrite cleanly side by side."
              seedText={rewriterSeed}
            />
          </>
        )}

      {/* Upload Directly Into Navigator */}
      <section className="rounded-2xl border border-[#E8E4EF] bg-white p-6 sm:p-7">
        <h2 className="font-display text-base font-semibold text-[#15131B]">
          Upload a document to navigate
        </h2>
        <p className="mt-1 text-xs text-[#565066]">
          Newly uploaded files are extracted server-side and become immediately
          selectable above.
        </p>
        <div className="mt-5">
          <FileUploadZone
            studio="navigator"
            title="Drop a document to inspect in Navigator"
            description="Supports PDF, DOCX, MD, and TXT extraction."
            acceptedFormatsLabel="PDF, DOCX, MD, TXT"
            accept=".pdf,.docx,.md,.txt"
            files={files}
            onFilesChange={(next) => {
              setFiles(next);
              const newest = next.find(
                (item) =>
                  item.documentId &&
                  item.documentId !== selectedDocId &&
                  (item.status === "extracted" ||
                    item.status === "partial" ||
                    item.status === "needs_ocr")
              );
              if (newest?.documentId) {
                setViewMode("real");
                setSelectedDocId(newest.documentId);
              }
            }}
            showNavigatorLink={false}
            compact
          />
        </div>
      </section>
    </div>
  );
}
