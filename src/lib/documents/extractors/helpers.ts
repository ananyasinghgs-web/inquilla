import {
  MAX_EXTRACTED_TEXT_CHARS,
  PREVIEW_TEXT_MAX_CHARS,
} from "../constants";
import type {
  ExtractionSummaryDTO,
  NormalizedDocument,
  NormalizedSection,
} from "../types";

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function clampExtractedText(text: string): {
  text: string;
  truncated: boolean;
} {
  if (text.length <= MAX_EXTRACTED_TEXT_CHARS) {
    return { text, truncated: false };
  }
  return {
    text: text.slice(0, MAX_EXTRACTED_TEXT_CHARS),
    truncated: true,
  };
}

/**
 * Nests a flat ordered list of sections by heading level (1–6) while preserving
 * exact source order and without inventing synthetic parent sections.
 */
export function nestSectionsByLevel(
  flat: NormalizedSection[]
): NormalizedSection[] {
  const roots: NormalizedSection[] = [];
  const stack: NormalizedSection[] = [];

  for (const raw of flat) {
    const node: NormalizedSection = { ...raw, children: [] };

    while (stack.length > 0 && stack[stack.length - 1].level >= node.level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }

    stack.push(node);
  }

  assignIndices(roots, "");
  return roots;
}

function assignIndices(nodes: NormalizedSection[], prefix: string): void {
  nodes.forEach((node, idx) => {
    const segment = String(idx + 1).padStart(prefix ? 1 : 2, "0");
    node.index = prefix ? `${prefix}.${segment}` : segment;
    if (node.children.length > 0) {
      assignIndices(node.children, node.index);
    }
  });
}

export function countAllSections(nodes: NormalizedSection[]): {
  sections: number;
  tables: number;
  lists: number;
} {
  let sections = 0;
  let tables = 0;
  let lists = 0;

  const walk = (list: NormalizedSection[]) => {
    for (const node of list) {
      sections++;
      tables += node.tables?.length ?? 0;
      lists += node.lists?.length ?? 0;
      if (node.children.length > 0) walk(node.children);
    }
  };

  walk(nodes);
  return { sections, tables, lists };
}

export function buildExtractionSummary(
  doc: NormalizedDocument
): ExtractionSummaryDTO {
  const cleanedPreview = doc.extractedText
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PREVIEW_TEXT_MAX_CHARS);

  return {
    extractionStatus: doc.extractionStatus,
    pdfClassification: doc.pdfClassification,
    pagesNeedingOcr: doc.pagesNeedingOcr,
    lowTextSlides: doc.lowTextSlides,
    pageCount: doc.stats.pageCount,
    slideCount: doc.stats.slideCount,
    sectionCount: doc.stats.sectionCount,
    wordCount: doc.stats.wordCount,
    charCount: doc.stats.charCount,
    tableCount: doc.stats.tableCount,
    listCount: doc.stats.listCount,
    ocrStatus:
      doc.ocrStatus ??
      (doc.format === "pdf" &&
      doc.pagesNeedingOcr &&
      doc.pagesNeedingOcr.length > 0
        ? "available"
        : undefined),
    ocrEngine: doc.ocr?.engine,
    ocrLanguage: doc.ocr?.language,
    ocrPageCount: doc.stats.ocrPageCount,
    ocrWordCount: doc.stats.ocrWordCount,
    ocrAverageConfidence: doc.ocr?.averageConfidence,
    warnings: doc.warnings,
    previewText: cleanedPreview,
    textTruncated: doc.textTruncated,
    extractedAt: doc.extractedAt,
    metadata: doc.metadata,
  };
}

