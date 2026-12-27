import type { NormalizedDocument, NormalizedSection } from "../types";
import { clampExtractedText, countWords, nestSectionsByLevel } from "./helpers";

/**
 * Extracts real plain-text content from UTF-8 `.txt` buffers.
 * Preserves paragraphs and line breaks accurately. Only marks clear
 * ALL-CAPS / numbered standalone lines as `headingSource: "inferred"`.
 */
export function extractTxtDocument(params: {
  documentId: string;
  fileName: string;
  buffer: Buffer;
}): NormalizedDocument {
  const extractedAt = new Date().toISOString();
  const warnings: string[] = [];

  if (params.buffer.includes(0x00)) {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "txt",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "INVALID_TEXT_ENCODING",
        message: "This TXT file contains binary NUL bytes and cannot be extracted as text.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(params.buffer);
  } catch {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "txt",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "INVALID_TEXT_ENCODING",
        message: "This TXT file is not valid UTF-8 text.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  const normalized = decoded.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (normalized.trim().length === 0) {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "txt",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "EMPTY_FILE",
        message: "This TXT file contains no readable text.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  // Split into paragraphs while keeping internal line breaks intact
  const blocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.trimEnd())
    .filter((block) => block.trim().length > 0);

  const flatSections: NormalizedSection[] = [];
  let current: NormalizedSection | null = null;
  let inferredCount = 0;

  for (const block of blocks) {
    const trimmed = block.trim();
    const isSingleLine = !trimmed.includes("\n");
    const isShort = trimmed.length >= 3 && trimmed.length <= 72;
    const looksNumberedHeading =
      isSingleLine &&
      isShort &&
      /^(?:\d+(?:\.\d+)*[.)]?\s+[A-Z][^\n]{2,})$/.test(trimmed) &&
      !trimmed.endsWith(".");
    const looksAllCapsHeading =
      isSingleLine &&
      isShort &&
      /[A-Z]{3,}/.test(trimmed) &&
      trimmed === trimmed.toUpperCase() &&
      !/[.!?;,]$/.test(trimmed);

    if (looksNumberedHeading || looksAllCapsHeading) {
      inferredCount++;
      current = {
        id: `txt-sec-${flatSections.length + 1}`,
        index: "",
        title: trimmed,
        level: looksNumberedHeading && /\d+\.\d+/.test(trimmed) ? 2 : 1,
        kind: "heading",
        headingSource: "inferred",
        wordCount: countWords(trimmed),
        paragraphs: [],
        children: [],
      };
      flatSections.push(current);
      continue;
    }

    if (!current) {
      current = {
        id: `txt-body-${flatSections.length + 1}`,
        index: "",
        title: "Document text",
        level: 1,
        kind: "body",
        headingSource: "none",
        wordCount: 0,
        paragraphs: [],
        children: [],
      };
      flatSections.push(current);
    }

    current.paragraphs.push(trimmed);
    current.wordCount += countWords(trimmed);
  }

  if (inferredCount > 0) {
    warnings.push(
      `${inferredCount} heading${inferredCount === 1 ? "" : "s"} inferred from plain-text formatting (ALL-CAPS or numbered lines).`
    );
  }

  const sections = nestSectionsByLevel(flatSections);
  const { text: extractedText, truncated } = clampExtractedText(normalized);
  if (truncated) {
    warnings.push("Extracted text was truncated at the 500,000-character limit.");
  }

  return {
    documentId: params.documentId,
    fileName: params.fileName,
    format: "txt",
    metadata: {},
    extractedText,
    textTruncated: truncated,
    sections,
    extractionStatus: "extracted",
    warnings,
    stats: {
      wordCount: countWords(normalized),
      charCount: normalized.length,
      sectionCount: flatSections.length,
      tableCount: 0,
      listCount: 0,
    },
    extractedAt,
    isSample: false,
  };
}

