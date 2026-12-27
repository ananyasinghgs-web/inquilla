export type DocumentFormat = "pdf" | "docx" | "pptx" | "txt" | "md";

export type DocumentStudio =
  | "resume"
  | "report"
  | "presentation"
  | "research"
  | "navigator"
  | "library";

/**
 * Full lifecycle statuses for real documents.
 * Stage 3.2 actively emits: "extracted" | "needs_ocr" | "partial" | "failed"
 * in addition to Stage 3.1 upload statuses.
 */
export type DocumentStatus =
  | "validating"
  | "uploading"
  | "uploaded"
  | "extracting"
  | "extracted"
  | "needs_ocr"
  | "partial"
  | "analyzing"
  | "analyzed"
  | "failed";

export type DocumentExtractionState =
  | "pending"
  | "extracting"
  | "extracted"
  | "needs_ocr"
  | "partial"
  | "failed";

export type PdfClassification =
  | "text_based"
  | "scanned"
  | "mixed"
  | "encrypted";

export type OcrStatus =
  | "not_needed"
  | "available"
  | "running"
  | "completed"
  | "partial"
  | "failed";

export type HeadingSource = "source" | "inferred" | "none";

export interface DocumentErrorInfo {
  code:
    | "EMPTY_FILE"
    | "UNSUPPORTED_FORMAT"
    | "LEGACY_FORMAT"
    | "STUDIO_FORMAT_MISMATCH"
    | "FILE_TOO_LARGE"
    | "REQUEST_TOO_LARGE"
    | "TOO_MANY_FILES"
    | "INVALID_STUDIO"
    | "INVALID_FILENAME"
    | "TYPE_MISMATCH"
    | "CORRUPTED_ARCHIVE"
    | "ARCHIVE_SAFETY_LIMIT"
    | "INVALID_TEXT_ENCODING"
    | "ENCRYPTED_PDF"
    | "EXTRACTION_FAILED"
    | "EXTRACTION_TIMEOUT"
    | "RESOURCE_LIMIT_EXCEEDED"
    | "OCR_UNSUPPORTED_FORMAT"
    | "OCR_UNSUPPORTED_LANGUAGE"
    | "OCR_PAGE_LIMIT"
    | "OCR_NOT_NEEDED"
    | "OCR_TIMEOUT"
    | "OCR_FAILED"
    | "NO_FILES"
    | "STORAGE_ERROR"
    | "NOT_FOUND"
    | "INVALID_ID";
  message: string;
}

export interface DocumentMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  keywords?: string;
  createdAt?: string;
  modifiedAt?: string;
  pageCount?: number;
  slideCount?: number;
}

export interface ExtractedList {
  ordered: boolean;
  items: string[];
}

export interface ExtractedTable {
  headers?: string[];
  rows: string[][];
}

export interface ExtractedCodeBlock {
  language?: string;
  code: string;
}

export interface ExtractedLink {
  text: string;
  href: string;
}

export interface PageSummary {
  pageNumber: number;
  charCount: number;
  wordCount: number;
  hasImages: boolean;
  classification: "text_based" | "low_text" | "image_only";
  textSource?: "native" | "ocr" | "none";
  ocrConfidence?: number;
  ocrWarning?: string;
}

export interface OcrMetadata {
  engine: "tesseract.js";
  language: string;
  processedPages: number[];
  skippedPages: number[];
  failedPages: number[];
  emptyPages: number[];
  ocrWordCount: number;
  averageConfidence?: number;
  completedAt: string;
  preOcrSnapshotSaved: boolean;
}

export interface SlideSummary {
  slideNumber: number;
  title?: string;
  wordCount: number;
  hasImages: boolean;
  hasSpeakerNotes: boolean;
  lowText: boolean;
}

/**
 * Canonical section node prepared for Document Navigator & studio views.
 * `headingSource` explicitly distinguishes real headings detected in the source
 * from inferred headings or untitled container nodes (e.g., Page 1 / Body).
 */
export interface NormalizedSection {
  id: string;
  index: string;
  title: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  kind: "heading" | "slide" | "page" | "body" | "resume_section" | "references";
  headingSource: HeadingSource;
  pageNumber?: number;
  slideNumber?: number;
  wordCount: number;
  paragraphs: string[];
  lists?: ExtractedList[];
  tables?: ExtractedTable[];
  codeBlocks?: ExtractedCodeBlock[];
  links?: ExtractedLink[];
  speakerNotes?: string;
  hasImages?: boolean;
  lowText?: boolean;
  textSource?: "native" | "ocr" | "none";
  ocrConfidence?: number;
  children: NormalizedSection[];
}

export interface NormalizedDocumentStats {
  wordCount: number;
  charCount: number;
  sectionCount: number;
  tableCount: number;
  listCount: number;
  pageCount?: number;
  slideCount?: number;
  imagePageCount?: number;
  ocrPageCount?: number;
  ocrWordCount?: number;
}

/**
 * Consistent normalized output emitted by every Stage 3.2/3.4 extractor.
 */
export interface NormalizedDocument {
  documentId: string;
  fileName: string;
  format: DocumentFormat;
  metadata: DocumentMetadata;
  extractedText: string;
  textTruncated: boolean;
  sections: NormalizedSection[];
  pages?: PageSummary[];
  slides?: SlideSummary[];
  pdfClassification?: PdfClassification;
  pagesNeedingOcr?: number[];
  lowTextSlides?: number[];
  ocrStatus?: OcrStatus;
  ocr?: OcrMetadata;
  extractionStatus: "extracted" | "needs_ocr" | "partial" | "failed";
  warnings: string[];
  error?: DocumentErrorInfo;
  stats: NormalizedDocumentStats;
  extractedAt: string;
  isSample: false;
}

export interface ExtractionSummaryDTO {
  extractionStatus: DocumentExtractionState;
  pdfClassification?: PdfClassification;
  pagesNeedingOcr?: number[];
  lowTextSlides?: number[];
  pageCount?: number;
  slideCount?: number;
  sectionCount: number;
  wordCount: number;
  charCount: number;
  tableCount: number;
  listCount: number;
  ocrStatus?: OcrStatus;
  ocrEngine?: string;
  ocrLanguage?: string;
  ocrPageCount?: number;
  ocrWordCount?: number;
  ocrAverageConfidence?: number;
  warnings: string[];
  previewText: string;
  textTruncated: boolean;
  extractedAt: string;
  metadata: DocumentMetadata;
}

/**
 * Stored metadata record for a validated real upload.
 * Carries `ownerId` so Supabase Auth / RLS can replace the local adapter cleanly.
 */
export interface DocumentRecord {
  id: string;
  ownerId: string;
  originalName: string;
  storedFileName: string;
  format: DocumentFormat;
  detectedMime: string;
  sizeBytes: number;
  sha256: string;
  studio: DocumentStudio;
  status: DocumentStatus;
  stageNote: string;
  isSample: false;
  createdAt: string;
  updatedAt: string;
  extractionStatus: DocumentExtractionState;
  extractionSummary?: ExtractionSummaryDTO;
  analysisStatus: "pending_stage_3_5";
  error?: DocumentErrorInfo;
}

/**
 * Public-safe document DTO returned to the frontend.
 * Intentionally omits internal filesystem paths (`storedFileName` / disk locations).
 */
export interface PublicDocumentDTO {
  id: string;
  originalName: string;
  format: DocumentFormat;
  detectedMime: string;
  sizeBytes: number;
  sha256Prefix: string;
  studio: DocumentStudio;
  status: DocumentStatus;
  stageNote: string;
  isSample: false;
  createdAt: string;
  updatedAt: string;
  extractionStatus: DocumentExtractionState;
  extractionSummary?: ExtractionSummaryDTO;
  analysisStatus: "pending_stage_3_5";
  error?: DocumentErrorInfo;
}

export interface UploadResultItem {
  originalName: string;
  ok: boolean;
  document?: PublicDocumentDTO;
  error?: DocumentErrorInfo;
}

export interface UploadApiResponse {
  ok: boolean;
  uploadedCount: number;
  failedCount: number;
  results: UploadResultItem[];
  error?: DocumentErrorInfo;
}

export function toPublicDocumentDTO(record: DocumentRecord): PublicDocumentDTO {
  return {
    id: record.id,
    originalName: record.originalName,
    format: record.format,
    detectedMime: record.detectedMime,
    sizeBytes: record.sizeBytes,
    sha256Prefix: record.sha256.slice(0, 12),
    studio: record.studio,
    status: record.status,
    stageNote: record.stageNote,
    isSample: false,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    extractionStatus: record.extractionStatus,
    extractionSummary: record.extractionSummary,
    analysisStatus: record.analysisStatus,
    error: record.error,
  };
}
