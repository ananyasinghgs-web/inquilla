"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  GitBranch,
  Info,
  Loader2,
  RotateCcw,
  ScanText,
  Upload,
  X,
} from "lucide-react";
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_FORMATS_BY_STUDIO,
  LEGACY_FORMAT_HINTS,
  MAX_FILES_PER_REQUEST,
  MAX_FILE_SIZE_BY_FORMAT,
  OCR_LANGUAGE_LABELS,
  SUPPORTED_OCR_LANGUAGES,
  formatBytes,
} from "@/lib/documents/constants";
import { triggerDocumentOcr } from "@/lib/documents/client";
import type {
  DocumentErrorInfo,
  DocumentExtractionState,
  DocumentStatus,
  DocumentStudio,
  ExtractionSummaryDTO,
  UploadApiResponse,
} from "@/lib/documents/types";

export interface SelectedLocalFile {
  id: string;
  name: string;
  size: number;
  type: string;
  addedAt: string;
  /** Retained browser File object enabling real upload & retry without re-picking. */
  file?: File;
  /** Real server document UUID once validated and stored in `.inquilla-data/`. */
  documentId?: string;
  sha256Prefix?: string;
  status?: DocumentStatus;
  extractionStatus?: DocumentExtractionState;
  extractionSummary?: ExtractionSummaryDTO;
  progress?: number;
  error?: DocumentErrorInfo;
  stageNote?: string;
  isDeleting?: boolean;
  /** True when hydrated from server storage after reload. */
  isPersisted?: boolean;
  createdAt?: string;
}

interface FileUploadZoneProps {
  studio?: DocumentStudio;
  title?: string;
  description?: string;
  acceptedFormatsLabel: string;
  accept: string;
  multiple?: boolean;
  files: SelectedLocalFile[];
  onFilesChange: (files: SelectedLocalFile[]) => void;
  compact?: boolean;
  isLoading?: boolean;
  loadError?: string | null;
  onRetryLoad?: () => void;
  showNavigatorLink?: boolean;
  emptyPersistedMessage?: string;
}

function precheckFile(
  file: File,
  studio: DocumentStudio
): DocumentErrorInfo | null {
  const dotIdx = file.name.lastIndexOf(".");
  const ext =
    dotIdx > 0 && dotIdx < file.name.length - 1
      ? file.name.slice(dotIdx + 1).toLowerCase()
      : "";

  if (!ext) {
    return {
      code: "UNSUPPORTED_FORMAT",
      message:
        "Files must include a supported extension (.pdf, .docx, .pptx, .txt, or .md).",
    };
  }

  if (ext in LEGACY_FORMAT_HINTS) {
    return {
      code: "LEGACY_FORMAT",
      message: LEGACY_FORMAT_HINTS[ext],
    };
  }

  const format = ALLOWED_EXTENSIONS[ext];
  if (!format) {
    return {
      code: "UNSUPPORTED_FORMAT",
      message: `Unsupported file type ".${ext}". Supported formats: PDF, DOCX, PPTX, TXT, and MD.`,
    };
  }

  const allowed = ALLOWED_FORMATS_BY_STUDIO[studio];
  if (!allowed.includes(format)) {
    return {
      code: "STUDIO_FORMAT_MISMATCH",
      message: `${format.toUpperCase()} files are not accepted in this workspace. Accepted: ${allowed
        .map((f) => f.toUpperCase())
        .join(", ")}.`,
    };
  }

  if (file.size === 0) {
    return {
      code: "EMPTY_FILE",
      message: "This file is empty (0 bytes) and cannot be uploaded.",
    };
  }

  const maxSize = MAX_FILE_SIZE_BY_FORMAT[format];
  if (file.size > maxSize) {
    return {
      code: "FILE_TOO_LARGE",
      message: `File exceeds the ${formatBytes(maxSize)} limit for ${format.toUpperCase()} files (${formatBytes(file.size)}).`,
    };
  }

  return null;
}

function dedupeItems(items: SelectedLocalFile[]): SelectedLocalFile[] {
  const seenDocIds = new Set<string>();
  const seenIds = new Set<string>();
  const out: SelectedLocalFile[] = [];

  for (const item of items) {
    if (item.documentId) {
      if (seenDocIds.has(item.documentId)) continue;
      seenDocIds.add(item.documentId);
    } else {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
    }
    out.push(item);
  }

  return out;
}

function uploadFileWithProgress(
  file: File,
  studio: DocumentStudio,
  onProgress: (percent: number) => void,
  onExtracting: () => void
): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents/upload");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
        if (pct >= 100) {
          onExtracting();
        }
      }
    };

    xhr.upload.onload = () => {
      onExtracting();
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as UploadApiResponse;
        resolve(parsed);
      } catch {
        reject(new Error("Server returned an unreadable upload response."));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error("Network error during upload. Check your connection and retry.")
      );
    };

    xhr.ontimeout = () => {
      reject(new Error("Upload or extraction timed out. Please retry."));
    };

    xhr.timeout = 60_000;

    const formData = new FormData();
    formData.append("studio", studio);
    formData.append("files", file, file.name);
    xhr.send(formData);
  });
}

/**
 * Accessible upload component wired to `POST /api/documents/upload` (Stage 3.2/3.3).
 * Displays hydrated persisted documents, streams genuine upload progress, validates
 * file integrity server-side, displays extracted counts/warnings/needs-OCR/pending
 * states honestly (including legacy `pending_stage_3_2` records), and supports retry & delete.
 */
export function FileUploadZone({
  studio = "library",
  title = "Upload a document",
  description = "Drag and drop a file here, or browse from your device.",
  acceptedFormatsLabel,
  accept,
  multiple = false,
  files,
  onFilesChange,
  compact = false,
  isLoading = false,
  loadError = null,
  onRetryLoad,
  showNavigatorLink = true,
  emptyPersistedMessage,
}: FileUploadZoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<SelectedLocalFile[]>(files);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const [isDragging, setIsDragging] = useState(false);
  const [batchWarning, setBatchWarning] = useState<string | null>(null);
  const [expandedPreviews, setExpandedPreviews] = useState<Record<string, boolean>>({});
  const [ocrRunningIds, setOcrRunningIds] = useState<Record<string, boolean>>({});
  const [ocrLanguage, setOcrLanguage] = useState<string>("eng");
  const [ocrErrors, setOcrErrors] = useState<Record<string, string>>({});

  const runOcrForItem = async (item: SelectedLocalFile) => {
    if (!item.documentId) return;
    setOcrErrors((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    setOcrRunningIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const { document: updated } = await triggerDocumentOcr(
        item.documentId,
        ocrLanguage
      );
      patchFile(item.id, {
        status: updated.status,
        extractionStatus: updated.extractionStatus,
        extractionSummary: updated.extractionSummary,
        stageNote: updated.stageNote,
        error: updated.error,
      });
    } catch (err) {
      setOcrErrors((prev) => ({
        ...prev,
        [item.id]:
          err instanceof Error ? err.message : "OCR processing failed.",
      }));
    } finally {
      setOcrRunningIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const commitFiles = (next: SelectedLocalFile[]) => {
    const deduped = dedupeItems(next);
    filesRef.current = deduped;
    onFilesChange(deduped);
  };

  const patchFile = (id: string, patch: Partial<SelectedLocalFile>) => {
    const next = filesRef.current.map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    commitFiles(next);
  };

  const togglePreview = (id: string) => {
    setExpandedPreviews((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const runUpload = async (item: SelectedLocalFile) => {
    if (!item.file) {
      patchFile(item.id, {
        status: "failed",
        error: {
          code: "NO_FILES",
          message:
            "Original file reference is no longer available. Please select the file again.",
        },
      });
      return;
    }

    const clientError = precheckFile(item.file, studio);
    if (clientError) {
      patchFile(item.id, {
        status: "failed",
        progress: 0,
        error: clientError,
      });
      return;
    }

    patchFile(item.id, {
      status: "uploading",
      progress: 0,
      error: undefined,
      stageNote: undefined,
      extractionSummary: undefined,
      extractionStatus: undefined,
    });

    try {
      const response = await uploadFileWithProgress(
        item.file,
        studio,
        (percent) => patchFile(item.id, { progress: percent, status: "uploading" }),
        () => patchFile(item.id, { status: "extracting", progress: 100 })
      );

      const firstResult = response.results[0];
      if (firstResult?.ok && firstResult.document) {
        const doc = firstResult.document;
        patchFile(item.id, {
          status: doc.status,
          extractionStatus: doc.extractionStatus,
          extractionSummary: doc.extractionSummary,
          progress: 100,
          documentId: doc.id,
          name: doc.originalName,
          sha256Prefix: doc.sha256Prefix,
          stageNote: doc.stageNote,
          addedAt: "Stored on server",
          error: doc.error,
          isPersisted: true,
          createdAt: doc.createdAt,
        });
      } else {
        patchFile(item.id, {
          status: "failed",
          progress: 0,
          error: firstResult?.error ??
            response.error ?? {
              code: "STORAGE_ERROR",
              message: "Upload validation failed.",
            },
        });
      }
    } catch (err) {
      patchFile(item.id, {
        status: "failed",
        progress: 0,
        error: {
          code: "STORAGE_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Unexpected upload error. Please retry.",
        },
      });
    }
  };

  const appendFileList = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setBatchWarning(null);

    const rawArray = Array.from(list);
    let selected = multiple ? rawArray : [rawArray[0]];

    if (multiple && selected.length > MAX_FILES_PER_REQUEST) {
      setBatchWarning(
        `Only the first ${MAX_FILES_PER_REQUEST} files were queued (maximum ${MAX_FILES_PER_REQUEST} per upload batch).`
      );
      selected = selected.slice(0, MAX_FILES_PER_REQUEST);
    }

    const incoming: SelectedLocalFile[] = selected.map((file, idx) => ({
      id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
      name: file.name,
      size: file.size,
      type: file.type || file.name.split(".").pop()?.toUpperCase() || "FILE",
      addedAt: "Queued for upload",
      file,
      status: "uploading",
      progress: 0,
    }));

    // Always prepend new uploads so previously saved server documents remain visible
    const nextList = [...incoming, ...filesRef.current];
    commitFiles(nextList);

    if (inputRef.current) {
      inputRef.current.value = "";
    }

    incoming.forEach((item) => {
      void runUpload(item);
    });
  };

  const removeFile = async (item: SelectedLocalFile) => {
    if (item.documentId) {
      patchFile(item.id, { isDeleting: true });
      try {
        const res = await fetch(`/api/documents/${encodeURIComponent(item.documentId)}`, {
          method: "DELETE",
        });
        if (!res.ok && res.status !== 404) {
          patchFile(item.id, {
            isDeleting: false,
            error: {
              code: "STORAGE_ERROR",
              message:
                "Could not delete the stored file from the server. Please retry.",
            },
          });
          return;
        }
      } catch {
        patchFile(item.id, {
          isDeleting: false,
          error: {
            code: "STORAGE_ERROR",
            message: "Network error while deleting file from server.",
          },
        });
        return;
      }
    }

    commitFiles(filesRef.current.filter((f) => f.id !== item.id));
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          appendFileList(e.dataTransfer.files);
        }}
        className={`relative flex flex-col items-center justify-center rounded-2xl border border-dashed text-center transition-colors ${
          compact ? "px-5 py-7" : "px-6 py-11 sm:py-14"
        } ${
          isDragging
            ? "border-[#6D42C7] bg-[#F5F2FC]"
            : "border-[#CFC4E8] bg-[#FAF9FC] hover:border-[#6D42C7]/70 hover:bg-[#F5F2FC]/60"
        }`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => appendFileList(e.target.files)}
          className="sr-only"
        />

        <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#DCD2F2] bg-white text-[#6D42C7] shadow-xs">
          <Upload className="h-5 w-5" aria-hidden="true" />
        </span>

        <h3 className="mt-4 font-display text-base font-semibold text-[#15131B]">
          {title}
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-[#565066]">{description}</p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <label
            htmlFor={inputId}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-[#6D42C7] px-4 py-2 text-sm font-medium text-white hover:bg-[#5832A8] transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#6D42C7]"
          >
            {multiple ? "Select files" : "Choose file"}
          </label>
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#565066]">
            {acceptedFormatsLabel}
          </span>
        </div>
        <p className="mt-3 text-[11px] text-[#6E6880]">
          Max 20 MB for PDF / DOCX / PPTX · Max 10 MB for TXT / MD
        </p>
      </div>

      {batchWarning && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-[#DCD2F2] bg-[#F5F2FC] px-3.5 py-2.5 text-xs text-[#5832A8]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{batchWarning}</span>
        </div>
      )}

      {/* Retrieval Loading State */}
      {isLoading && files.length === 0 && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] px-4 py-3 text-xs text-[#565066]"
        >
          <Loader2
            className="h-4 w-4 animate-spin text-[#6D42C7]"
            aria-hidden="true"
          />
          <span>Loading saved documents for this workspace…</span>
        </div>
      )}

      {/* Retrieval Error State */}
      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9A7B8] bg-[#FDF8FA] px-4 py-3 text-xs text-[#7A203E]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D9A7B8] bg-white px-2.5 py-1 text-xs font-medium text-[#7A203E] hover:bg-[#FBECEF] transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Optional subtle empty state after loading finishes */}
      {!isLoading && !loadError && files.length === 0 && emptyPersistedMessage && (
        <p className="rounded-xl border border-[#E8E4EF] bg-[#FAF9FC] px-4 py-3 text-xs text-[#565066]">
          {emptyPersistedMessage}
        </p>
      )}

      {/* Uploaded / Persisted / Extracting / Extracted / Needs OCR / Partial / Pending / Failed */}
      {files.length > 0 && (
        <ul className="space-y-3" aria-label="Uploaded and saved documents">
          {files.map((item) => {
            const isUploading = item.status === "uploading";
            const isExtracting =
              item.status === "extracting" || item.status === "validating";
            const isExtracted = item.status === "extracted";
            const isNeedsOcr = item.status === "needs_ocr";
            const isPartial = item.status === "partial";
            const isPendingLegacy =
              item.status === "uploaded" ||
              (!isExtracted &&
                !isNeedsOcr &&
                !isPartial &&
                !isUploading &&
                !isExtracting &&
                item.status !== "failed" &&
                item.extractionStatus === "pending");
            const isFailed = item.status === "failed";
            const summary = item.extractionSummary;
            const previewOpen = Boolean(expandedPreviews[item.id]);
            const extLabel =
              item.name.split(".").pop()?.toUpperCase() || "FILE";

            return (
              <li
                key={item.id}
                className={`rounded-xl border bg-white px-4 py-3.5 transition-colors ${
                  isFailed
                    ? "border-[#D9A7B8] bg-[#FDF8FA]"
                    : isNeedsOcr
                      ? "border-[#15131B]/30 bg-[#FAF9FC]"
                      : isExtracted || isPartial
                        ? "border-[#DCD2F2]"
                        : "border-[#E8E4EF]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isFailed
                          ? "bg-[#FBECEF] text-[#8E2A4A]"
                          : isNeedsOcr
                            ? "bg-[#15131B] text-white"
                            : isPartial
                              ? "bg-[#F5F2FC] text-[#5832A8]"
                              : isExtracted
                                ? "bg-[#F5F2FC] text-[#6D42C7]"
                                : isPendingLegacy
                                  ? "bg-[#FAF9FC] text-[#565066] border border-[#E8E4EF]"
                                  : "bg-[#FAF9FC] text-[#565066]"
                      }`}
                    >
                      {isUploading || isExtracting ? (
                        <Loader2
                          className="h-4 w-4 animate-spin text-[#6D42C7]"
                          aria-hidden="true"
                        />
                      ) : isExtracted ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : isNeedsOcr ? (
                        <ScanText className="h-4 w-4" aria-hidden="true" />
                      ) : isPartial ? (
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      ) : isPendingLegacy ? (
                        <Clock className="h-4 w-4" aria-hidden="true" />
                      ) : isFailed ? (
                        <AlertCircle className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#15131B]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#565066]">
                        {extLabel} · {formatBytes(item.size)} ·{" "}
                        {isUploading
                          ? `Uploading ${item.progress ?? 0}%`
                          : isExtracting
                            ? "Validating & extracting content…"
                            : isExtracted
                              ? "Extracted"
                              : isNeedsOcr
                                ? "Needs OCR (scanned PDF detected)"
                                : isPartial
                                  ? "Partially extracted"
                                  : isPendingLegacy
                                    ? "Uploaded · Extraction pending"
                                    : isFailed
                                      ? "Upload or extraction failed"
                                      : item.addedAt}
                      </p>

                      {/* Legacy / Pending Extraction Badge */}
                      {isPendingLegacy && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex rounded border border-[#E8E4EF] bg-[#FAF9FC] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-[#565066]">
                            Pending extraction
                          </span>
                          <span className="text-[11px] text-[#565066]">
                            {item.stageNote ||
                              "Uploaded before Stage 3.2 extraction was enabled. Re-upload to extract text."}
                          </span>
                        </div>
                      )}

                      {/* Real extraction counts & badges */}
                      {summary && (isExtracted || isPartial || isNeedsOcr) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${
                              isNeedsOcr
                                ? "bg-[#15131B] text-white"
                                : isPartial
                                  ? "bg-[#ECE5FA] text-[#5832A8]"
                                  : "bg-[#F5F2FC] text-[#5832A8]"
                            }`}
                          >
                            {isNeedsOcr
                              ? "Needs OCR"
                              : isPartial
                                ? "Partial"
                                : "Extracted"}
                          </span>

                          {summary.pageCount !== undefined && (
                            <span className="rounded border border-[#E8E4EF] bg-[#FAF9FC] px-1.5 py-0.5 font-mono text-[10px] text-[#4A4557]">
                              {summary.pageCount}{" "}
                              {summary.pageCount === 1 ? "page" : "pages"}
                            </span>
                          )}

                          {summary.slideCount !== undefined && (
                            <span className="rounded border border-[#E8E4EF] bg-[#FAF9FC] px-1.5 py-0.5 font-mono text-[10px] text-[#4A4557]">
                              {summary.slideCount}{" "}
                              {summary.slideCount === 1 ? "slide" : "slides"}
                            </span>
                          )}

                          <span className="rounded border border-[#E8E4EF] bg-[#FAF9FC] px-1.5 py-0.5 font-mono text-[10px] text-[#4A4557]">
                            {summary.wordCount.toLocaleString()} words
                          </span>

                          <span className="rounded border border-[#E8E4EF] bg-[#FAF9FC] px-1.5 py-0.5 font-mono text-[10px] text-[#4A4557]">
                            {summary.sectionCount}{" "}
                            {summary.sectionCount === 1 ? "section" : "sections"}
                          </span>

                          {summary.tableCount > 0 && (
                            <span className="rounded border border-[#E8E4EF] bg-[#FAF9FC] px-1.5 py-0.5 font-mono text-[10px] text-[#4A4557]">
                              {summary.tableCount}{" "}
                              {summary.tableCount === 1 ? "table" : "tables"}
                            </span>
                          )}

                          {summary.ocrPageCount !== undefined &&
                            summary.ocrPageCount > 0 && (
                              <span className="rounded border border-[#DCD2F2] bg-[#F5F2FC] px-1.5 py-0.5 font-mono text-[10px] text-[#5832A8]">
                                OCR: {summary.ocrPageCount}{" "}
                                {summary.ocrPageCount === 1 ? "page" : "pages"}
                                {summary.ocrWordCount !== undefined
                                  ? ` (+${summary.ocrWordCount.toLocaleString()}w)`
                                  : ""}
                                {summary.ocrAverageConfidence !== undefined
                                  ? ` · ${summary.ocrAverageConfidence}% conf`
                                  : ""}
                              </span>
                            )}
                        </div>
                      )}

                      {/* Honest extraction warnings */}
                      {summary?.warnings && summary.warnings.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-[#4A4557]">
                          {summary.warnings.map((warning) => (
                            <li key={warning} className="flex items-start gap-1.5">
                              <AlertTriangle
                                className="mt-0.5 h-3 w-3 shrink-0 text-[#6D42C7]"
                                aria-hidden="true"
                              />
                              <span>{warning}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {/* Actions row: Preview extracted text + Open in Document Navigator */}
                      {summary &&
                        (isExtracted || isPartial || isNeedsOcr) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-4">
                            {summary.previewText && (isExtracted || isPartial) && (
                              <button
                                type="button"
                                onClick={() => togglePreview(item.id)}
                                aria-expanded={previewOpen}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#6D42C7] hover:text-[#5832A8]"
                              >
                                <ChevronDown
                                  className={`h-3.5 w-3.5 transition-transform ${
                                    previewOpen ? "rotate-180" : ""
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>
                                  {previewOpen
                                    ? "Hide extracted excerpt"
                                    : "Preview extracted text"}
                                </span>
                              </button>
                            )}

                            {showNavigatorLink && item.documentId && (
                              <Link
                                href={`/dashboard/navigator?doc=${encodeURIComponent(item.documentId)}`}
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#4A4557] hover:text-[#6D42C7] transition-colors"
                              >
                                <GitBranch
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Open in Navigator</span>
                              </Link>
                            )}

                            {/* Explicit opt-in Local OCR controls for scanned / mixed PDFs */}
                            {item.documentId &&
                              summary.pagesNeedingOcr &&
                              summary.pagesNeedingOcr.length > 0 &&
                              item.name.toLowerCase().endsWith(".pdf") && (
                                <div className="inline-flex flex-wrap items-center gap-1.5">
                                  <select
                                    aria-label={`OCR language for ${item.name}`}
                                    value={ocrLanguage}
                                    disabled={Boolean(ocrRunningIds[item.id])}
                                    onChange={(e) =>
                                      setOcrLanguage(e.target.value)
                                    }
                                    className="rounded-md border border-[#E8E4EF] bg-white px-2 py-1 text-[11px] text-[#15131B]"
                                  >
                                    {SUPPORTED_OCR_LANGUAGES.map((code) => (
                                      <option key={code} value={code}>
                                        {OCR_LANGUAGE_LABELS[code]}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={Boolean(ocrRunningIds[item.id])}
                                    onClick={() => void runOcrForItem(item)}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-[#15131B] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2A2635] disabled:opacity-60 transition-colors"
                                  >
                                    {ocrRunningIds[item.id] ? (
                                      <>
                                        <Loader2
                                          className="h-3 w-3 animate-spin"
                                          aria-hidden="true"
                                        />
                                        <span>Running OCR…</span>
                                      </>
                                    ) : (
                                      <>
                                        <ScanText
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                        <span>
                                          Run OCR ({summary.pagesNeedingOcr.length}p)
                                        </span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              )}
                          </div>
                        )}

                      {ocrErrors[item.id] && (
                        <p
                          role="alert"
                          className="mt-1.5 text-xs leading-relaxed text-[#7A203E]"
                        >
                          {ocrErrors[item.id]}
                        </p>
                      )}

                      {previewOpen && summary?.previewText && (
                        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-[#E8E4EF] bg-[#FAF9FC] p-3 font-mono text-[11px] leading-relaxed text-[#15131B]">
                          {summary.previewText}
                          {summary.wordCount > 60 ? "…" : ""}
                        </pre>
                      )}

                      {isFailed && item.error && (
                        <p
                          role="alert"
                          className="mt-1.5 text-xs leading-relaxed text-[#7A203E]"
                        >
                          {item.error.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isFailed && item.file && (
                      <button
                        type="button"
                        onClick={() => void runUpload(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCD2F2] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5832A8] hover:bg-[#F5F2FC] transition-colors"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={item.isDeleting}
                      onClick={() => void removeFile(item)}
                      aria-label={`Remove ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#565066] hover:bg-[#FAF9FC] hover:text-[#15131B] disabled:opacity-50 transition-colors"
                    >
                      {item.isDeleting ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <X className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Genuine Upload / Extraction Progress Bar */}
                {(isUploading || isExtracting) && (
                  <div
                    className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#F5F2FC]"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={item.progress ?? 0}
                    aria-label={`Processing progress for ${item.name}`}
                  >
                    <div
                      className={`h-full rounded-full bg-[#6D42C7] transition-[width] duration-150 ${
                        isExtracting ? "animate-pulse" : ""
                      }`}
                      style={{
                        width: `${isExtracting ? 100 : item.progress ?? 0}%`,
                      }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Honest Stage 3.3 notice */}
      <p className="flex items-start gap-2 text-xs leading-relaxed text-[#565066]">
        <Info
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6D42C7]"
          aria-hidden="true"
        />
        <span>
          Documents persist privately in{" "}
          <code className="font-mono text-[11px]">.inquilla-data/</code> and
          reload automatically on refresh. Scanned/mixed PDFs can run local OCR
          (<code className="font-mono text-[11px]">tesseract.js</code>) on
          demand without sending files off your machine. AI analysis is deferred
          to Stage 3.5.
        </span>
      </p>
    </div>
  );
}
