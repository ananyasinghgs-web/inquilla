import mammoth from "mammoth";
import { parse, type HTMLElement, NodeType } from "node-html-parser";
import type {
  ExtractedList,
  ExtractedTable,
  NormalizedDocument,
  NormalizedSection,
} from "../types";
import {
  clampExtractedText,
  countAllSections,
  countWords,
  nestSectionsByLevel,
} from "./helpers";

function getCleanText(node: HTMLElement): string {
  return node.text.replace(/\s+/g, " ").trim();
}

function parseTable(tableEl: HTMLElement): ExtractedTable | null {
  const rowEls = tableEl.querySelectorAll("tr");
  if (rowEls.length === 0) return null;

  let headers: string[] | undefined;
  const rows: string[][] = [];

  rowEls.forEach((tr, rowIdx) => {
    const ths = tr.querySelectorAll("th");
    const tds = tr.querySelectorAll("td");

    if (rowIdx === 0 && ths.length > 0 && tds.length === 0) {
      headers = ths.map((cell) => getCleanText(cell));
    } else if (ths.length > 0 || tds.length > 0) {
      const cells = tr
        .querySelectorAll("th, td")
        .map((cell) => getCleanText(cell));
      rows.push(cells);
    }
  });

  if (!headers && rows.length === 0) return null;
  return { headers, rows };
}

function parseList(listEl: HTMLElement): ExtractedList | null {
  const items = listEl.childNodes
    .filter(
      (child): child is HTMLElement =>
        child.nodeType === NodeType.ELEMENT_NODE &&
        (child as HTMLElement).tagName === "LI"
    )
    .map((li) => getCleanText(li))
    .filter((text) => text.length > 0);

  if (items.length === 0) return null;
  return { ordered: listEl.tagName === "OL", items };
}

/**
 * Extracts real structure from `.docx` OOXML files using `mammoth` and parses
 * the resulting semantic HTML with `node-html-parser` into a safe JSON AST.
 * Untrusted HTML is NEVER rendered or executed.
 */
export async function extractDocxDocument(params: {
  documentId: string;
  fileName: string;
  buffer: Buffer;
}): Promise<NormalizedDocument> {
  const extractedAt = new Date().toISOString();
  const warnings: string[] = [];

  let html = "";
  let rawText = "";
  try {
    const [htmlRes, textRes] = await Promise.all([
      mammoth.convertToHtml({ buffer: params.buffer }),
      mammoth.extractRawText({ buffer: params.buffer }),
    ]);
    html = htmlRes.value;
    rawText = textRes.value;

    for (const msg of htmlRes.messages) {
      if (msg.type === "warning" && warnings.length < 10) {
        warnings.push(msg.message);
      }
    }
  } catch (err) {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "docx",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "EXTRACTION_FAILED",
        message:
          err instanceof Error
            ? `Could not extract Word document content: ${err.message}`
            : "Could not extract content from this DOCX file.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  const root = parse(html);
  const flatSections: NormalizedSection[] = [];
  let current: NormalizedSection | null = null;
  let docTitle: string | undefined;

  const ensureBodySection = (): NormalizedSection => {
    if (!current) {
      current = {
        id: `docx-body-${flatSections.length + 1}`,
        index: "",
        title: "Document body",
        level: 1,
        kind: "body",
        headingSource: "none",
        wordCount: 0,
        paragraphs: [],
        children: [],
      };
      flatSections.push(current);
    }
    return current;
  };

  for (const child of root.childNodes) {
    if (child.nodeType !== NodeType.ELEMENT_NODE) continue;
    const el = child as HTMLElement;
    const tag = el.tagName;

    if (/^H[1-6]$/.test(tag)) {
      const headingText = getCleanText(el);
      if (!headingText) continue;
      const level = Number(tag.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6;
      if (!docTitle && level === 1) docTitle = headingText;

      current = {
        id: `docx-h-${flatSections.length + 1}`,
        index: "",
        title: headingText,
        level,
        kind: "heading",
        headingSource: "source",
        wordCount: countWords(headingText),
        paragraphs: [],
        children: [],
      };
      flatSections.push(current);
      continue;
    }

    if (tag === "P" || tag === "BLOCKQUOTE") {
      const text = getCleanText(el);
      if (!text) continue;
      const target = ensureBodySection();
      target.paragraphs.push(text);
      target.wordCount += countWords(text);
      continue;
    }

    if (tag === "UL" || tag === "OL") {
      const list = parseList(el);
      if (!list) continue;
      const target = ensureBodySection();
      target.lists = target.lists ?? [];
      target.lists.push(list);
      target.wordCount += list.items.reduce((s, it) => s + countWords(it), 0);
      continue;
    }

    if (tag === "TABLE") {
      const table = parseTable(el);
      if (!table) continue;
      const target = ensureBodySection();
      target.tables = target.tables ?? [];
      target.tables.push(table);
      const tableWords =
        (table.headers?.reduce((s, h) => s + countWords(h), 0) ?? 0) +
        table.rows.flat().reduce((s, c) => s + countWords(c), 0);
      target.wordCount += tableWords;
    }
  }

  const normalizedRaw = rawText.replace(/\r\n?/g, "\n").trim();
  if (!normalizedRaw && flatSections.length === 0) {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "docx",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings,
      error: {
        code: "EMPTY_FILE",
        message: "This DOCX document contains no extractable text.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  const sections = nestSectionsByLevel(flatSections);
  const counts = countAllSections(sections);
  const { text: extractedText, truncated } = clampExtractedText(normalizedRaw);
  if (truncated) {
    warnings.push("Extracted text was truncated at the 500,000-character limit.");
  }

  return {
    documentId: params.documentId,
    fileName: params.fileName,
    format: "docx",
    metadata: { title: docTitle },
    extractedText,
    textTruncated: truncated,
    sections,
    extractionStatus: "extracted",
    warnings,
    stats: {
      wordCount: countWords(normalizedRaw),
      charCount: normalizedRaw.length,
      sectionCount: counts.sections,
      tableCount: counts.tables,
      listCount: counts.lists,
    },
    extractedAt,
    isSample: false,
  };
}

