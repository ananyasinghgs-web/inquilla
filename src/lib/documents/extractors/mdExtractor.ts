import { marked, type Token, type Tokens } from "marked";
import type {
  ExtractedCodeBlock,
  ExtractedLink,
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

function collectLinksFromTokens(
  tokens: Token[] | undefined,
  out: ExtractedLink[]
): void {
  if (!tokens) return;
  for (const token of tokens) {
    if (token.type === "link") {
      const linkTok = token as Tokens.Link;
      if (linkTok.href) {
        out.push({
          text: (linkTok.text || linkTok.href).trim(),
          href: linkTok.href.trim(),
        });
      }
    }
    if ("tokens" in token && Array.isArray(token.tokens)) {
      collectLinksFromTokens(token.tokens, out);
    }
  }
}

function stripInlineMarkdownText(token: Token): string {
  if ("tokens" in token && Array.isArray(token.tokens)) {
    return token.tokens.map(stripInlineMarkdownText).join("").trim();
  }
  if ("text" in token && typeof token.text === "string") {
    return token.text.trim();
  }
  return "";
}

/**
 * Extracts structured content from Markdown using `marked.lexer()` only.
 * Never compiles or renders raw HTML to prevent XSS from untrusted uploads.
 */
export function extractMarkdownDocument(params: {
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
      format: "md",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "INVALID_TEXT_ENCODING",
        message: "This Markdown file contains binary NUL bytes.",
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
      format: "md",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "INVALID_TEXT_ENCODING",
        message: "This Markdown file is not valid UTF-8 text.",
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
      format: "md",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "EMPTY_FILE",
        message: "This Markdown file contains no readable content.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  let tokens: Token[];
  try {
    tokens = marked.lexer(normalized);
  } catch {
    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "md",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "EXTRACTION_FAILED",
        message: "Could not parse Markdown token structure.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  }

  const flatSections: NormalizedSection[] = [];
  let current: NormalizedSection | null = null;
  let docTitle: string | undefined;
  let rawHtmlSkipped = false;

  const ensureSection = (): NormalizedSection => {
    if (!current) {
      current = {
        id: `md-body-${flatSections.length + 1}`,
        index: "",
        title: "Document content",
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

  for (const token of tokens) {
    if (token.type === "space") continue;

    if (token.type === "html") {
      rawHtmlSkipped = true;
      continue;
    }

    if (token.type === "heading") {
      const h = token as Tokens.Heading;
      const headingText = stripInlineMarkdownText(h) || h.text.trim();
      const level = Math.min(6, Math.max(1, h.depth)) as 1 | 2 | 3 | 4 | 5 | 6;
      if (!docTitle && level === 1) docTitle = headingText;

      const links: ExtractedLink[] = [];
      collectLinksFromTokens(h.tokens, links);

      current = {
        id: `md-h-${flatSections.length + 1}`,
        index: "",
        title: headingText,
        level,
        kind: "heading",
        headingSource: "source",
        wordCount: countWords(headingText),
        paragraphs: [],
        links: links.length > 0 ? links : undefined,
        children: [],
      };
      flatSections.push(current);
      continue;
    }

    const target = ensureSection();

    if (token.type === "paragraph" || token.type === "blockquote") {
      const text =
        token.type === "blockquote"
          ? (token as Tokens.Blockquote).text.trim()
          : (token as Tokens.Paragraph).text.trim();
      if (text) {
        target.paragraphs.push(text);
        target.wordCount += countWords(text);
      }
      if ("tokens" in token && Array.isArray(token.tokens)) {
        const links: ExtractedLink[] = target.links ?? [];
        collectLinksFromTokens(token.tokens, links);
        if (links.length > 0) target.links = links;
      }
      continue;
    }

    if (token.type === "list") {
      const listTok = token as Tokens.List;
      const items = listTok.items
        .map((it) => it.text.trim())
        .filter((it) => it.length > 0);
      if (items.length > 0) {
        target.lists = target.lists ?? [];
        target.lists.push({ ordered: Boolean(listTok.ordered), items });
        target.wordCount += items.reduce((sum, it) => sum + countWords(it), 0);
        const links: ExtractedLink[] = target.links ?? [];
        for (const it of listTok.items) {
          collectLinksFromTokens(it.tokens, links);
        }
        if (links.length > 0) target.links = links;
      }
      continue;
    }

    if (token.type === "code") {
      const codeTok = token as Tokens.Code;
      const block: ExtractedCodeBlock = {
        language: codeTok.lang?.trim() || undefined,
        code: codeTok.text,
      };
      target.codeBlocks = target.codeBlocks ?? [];
      target.codeBlocks.push(block);
      target.wordCount += countWords(codeTok.text);
      continue;
    }

    if (token.type === "table") {
      const tableTok = token as Tokens.Table;
      const headers = tableTok.header.map((c) => c.text.trim());
      const rows = tableTok.rows.map((r) => r.map((c) => c.text.trim()));
      const table: ExtractedTable = {
        headers: headers.length > 0 ? headers : undefined,
        rows,
      };
      target.tables = target.tables ?? [];
      target.tables.push(table);
      const tableWords =
        headers.reduce((s, h) => s + countWords(h), 0) +
        rows.flat().reduce((s, c) => s + countWords(c), 0);
      target.wordCount += tableWords;
    }
  }

  if (rawHtmlSkipped) {
    warnings.push(
      "Embedded raw HTML blocks inside Markdown were omitted for security."
    );
  }

  const sections = nestSectionsByLevel(flatSections);
  const counts = countAllSections(sections);
  const { text: extractedText, truncated } = clampExtractedText(normalized);
  if (truncated) {
    warnings.push("Extracted text was truncated at the 500,000-character limit.");
  }

  return {
    documentId: params.documentId,
    fileName: params.fileName,
    format: "md",
    metadata: { title: docTitle },
    extractedText,
    textTruncated: truncated,
    sections,
    extractionStatus: "extracted",
    warnings,
    stats: {
      wordCount: countWords(normalized),
      charCount: normalized.length,
      sectionCount: counts.sections,
      tableCount: counts.tables,
      listCount: counts.lists,
    },
    extractedAt,
    isSample: false,
  };
}

