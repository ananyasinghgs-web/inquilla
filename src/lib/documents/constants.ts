import type { DocumentFormat, DocumentStudio } from "./types";

const MB = 1024 * 1024;

export const MAX_FILES_PER_REQUEST = 5;
export const MAX_TOTAL_REQUEST_BYTES = 50 * MB;

/**
 * Per-format file size ceilings enforced on both client pre-check and server upload handler.
 */
export const MAX_FILE_SIZE_BY_FORMAT: Record<DocumentFormat, number> = {
  pdf: 20 * MB,
  docx: 20 * MB,
  pptx: 20 * MB,
  txt: 10 * MB,
  md: 10 * MB,
};

/**
 * Safety ceilings for OOXML ZIP inspection (DOCX / PPTX) to prevent zip-bomb attacks.
 */
export const MAX_ZIP_ENTRIES = 2000;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 100 * MB;
export const MAX_ZIP_COMPRESSION_RATIO = 100;
export const ZIP_RATIO_CHECK_MIN_BYTES = 10 * MB;

/**
 * Extraction safety ceilings & classification thresholds (Stage 3.2).
 */
export const MAX_PDF_PAGES = 300;
export const MAX_PPTX_SLIDES = 200;
export const MAX_EXTRACTED_TEXT_CHARS = 500_000;
export const EXTRACTION_TIMEOUT_MS = 25_000;
export const PDF_LOW_TEXT_CHARS_THRESHOLD = 50;
export const SLIDE_LOW_TEXT_WORDS_THRESHOLD = 5;
export const PREVIEW_TEXT_MAX_CHARS = 420;

/**
 * Local OCR safety ceilings & language allow-list (Stage 3.4).
 * Uses tesseract.js + @napi-rs/canvas locally so documents never leave the server.
 */
export const MAX_OCR_PAGES_PER_RUN = 25;
export const OCR_RENDER_SCALE = 2.0;
export const MAX_OCR_RENDER_DIMENSION = 2600;
export const OCR_TIMEOUT_MS = 120_000;
export const OCR_LOW_CONFIDENCE_THRESHOLD = 50;

export const SUPPORTED_OCR_LANGUAGES = [
  "eng",
  "spa",
  "fra",
  "deu",
  "hin",
] as const;

export type SupportedOcrLanguage = (typeof SUPPORTED_OCR_LANGUAGES)[number];

export const OCR_LANGUAGE_LABELS: Record<SupportedOcrLanguage, string> = {
  eng: "English (eng)",
  spa: "Spanish (spa)",
  fra: "French (fra)",
  deu: "German (deu)",
  hin: "Hindi (hin)",
};

export const ALLOWED_EXTENSIONS: Record<string, DocumentFormat> = {
  pdf: "pdf",
  docx: "docx",
  pptx: "pptx",
  txt: "txt",
  md: "md",
  markdown: "md",
};

/**
 * Legacy binary Office formats explicitly rejected with an actionable message.
 */
export const LEGACY_FORMAT_HINTS: Record<string, string> = {
  doc: "Legacy .doc files are not supported yet. Please re-save your document as .docx and upload again.",
  ppt: "Legacy .ppt files are not supported yet. Please re-save your presentation as .pptx and upload again.",
  xls: "Spreadsheets are not supported in this workspace.",
  xlsx: "Spreadsheets are not supported in this workspace.",
};

export const ALLOWED_FORMATS_BY_STUDIO: Record<DocumentStudio, DocumentFormat[]> = {
  resume: ["pdf", "docx", "txt"],
  report: ["pdf", "docx", "md", "txt"],
  presentation: ["pptx", "pdf", "docx", "md", "txt"],
  research: ["pdf", "docx", "md", "txt"],
  navigator: ["pdf", "docx", "md", "txt"],
  library: ["pdf", "docx", "pptx", "md", "txt"],
};

export const EXPECTED_MIME_BY_FORMAT: Record<DocumentFormat, string[]> = {
  pdf: ["application/pdf"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  pptx: [
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  txt: ["text/plain"],
  md: ["text/markdown", "text/x-markdown", "text/plain"],
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

export function getAcceptStringForStudio(studio: DocumentStudio): string {
  const formats = ALLOWED_FORMATS_BY_STUDIO[studio];
  return formats.map((f) => `.${f}`).join(",");
}

export function getFormatsLabelForStudio(studio: DocumentStudio): string {
  return ALLOWED_FORMATS_BY_STUDIO[studio].map((f) => f.toUpperCase()).join(", ");
}

export function getMaxSizeLabelForStudio(studio: DocumentStudio): string {
  const maxBytes = Math.max(
    ...ALLOWED_FORMATS_BY_STUDIO[studio].map((f) => MAX_FILE_SIZE_BY_FORMAT[f])
  );
  return formatBytes(maxBytes);
}

