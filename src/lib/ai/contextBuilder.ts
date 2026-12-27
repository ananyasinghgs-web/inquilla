import type {
  NormalizedDocument,
  NormalizedSection,
} from "@/lib/documents/types";
import { DEFAULT_MAX_INPUT_CHARS } from "./config";

export interface BuiltContextBlock {
  sectionId: string;
  index: string;
  title: string;
  pageNumber?: number;
  slideNumber?: number;
  headingSource: NormalizedSection["headingSource"];
  textSource?: "native" | "ocr" | "none";
  ocrConfidence?: number;
  formattedBlock: string;
  charLength: number;
}

export interface BuiltDocumentContext {
  documentId: string;
  fileName: string;
  format: NormalizedDocument["format"];
  promptText: string;
  blocks: BuiltContextBlock[];
  includedSectionIds: string[];
  omittedSectionIds: string[];
  ocrPagesIncluded: number[];
  truncated: boolean;
  totalChars: number;
  sourceTotalChars: number;
  selectionStrategy: "full" | "ordered_truncation" | "query_ranked";
}

function flattenSectionsOrdered(
  nodes: NormalizedSection[],
  out: NormalizedSection[] = []
): NormalizedSection[] {
  for (const node of nodes) {
    out.push(node);
    if (node.children && node.children.length > 0) {
      flattenSectionsOrdered(node.children, out);
    }
  }
  return out;
}

function formatSectionBody(section: NormalizedSection): string {
  const parts: string[] = [];

  for (const p of section.paragraphs) {
    const cleaned = p.trim();
    if (cleaned) parts.push(cleaned);
  }

  if (section.lists) {
    for (const list of section.lists) {
      list.items.forEach((item, idx) => {
        const prefix = list.ordered ? `${idx + 1}.` : "-";
        parts.push(`${prefix} ${item.trim()}`);
      });
    }
  }

  if (section.tables) {
    for (const table of section.tables) {
      if (table.headers && table.headers.length > 0) {
        parts.push(`| ${table.headers.join(" | ")} |`);
      }
      for (const row of table.rows) {
        parts.push(`| ${row.join(" | ")} |`);
      }
    }
  }

  if (section.codeBlocks) {
    for (const cb of section.codeBlocks) {
      parts.push(
        `\`\`\`${cb.language ?? ""}\n${cb.code}\n\`\`\``
      );
    }
  }

  if (section.speakerNotes && section.speakerNotes.trim().length > 0) {
    parts.push(`[Speaker Notes]\n${section.speakerNotes.trim()}`);
  }

  return parts.join("\n").trim();
}

function buildHeaderTag(section: NormalizedSection): string {
  const attrs: string[] = [
    `ID=${section.id}`,
    `SEC=${section.index}`,
  ];

  if (section.pageNumber !== undefined) {
    attrs.push(`Page=${section.pageNumber}`);
  }
  if (section.slideNumber !== undefined) {
    attrs.push(`Slide=${section.slideNumber}`);
  }
  attrs.push(`Heading=${section.title.replace(/[\r\n\]]+/g, " ").trim()}`);
  attrs.push(`HeadingOrigin=${section.headingSource}`);

  if (section.textSource === "ocr") {
    const conf =
      section.ocrConfidence !== undefined ? ` (${section.ocrConfidence}% conf)` : "";
    attrs.push(`Source=ocr${conf}`);
  } else if (section.textSource === "native") {
    attrs.push("Source=native");
  }

  return `[${attrs.join(" | ")}]`;
}

function scoreSectionForQuery(
  block: BuiltContextBlock,
  queryTokens: string[]
): number {
  if (queryTokens.length === 0) return 0;
  const hay = block.formattedBlock.toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (!token) continue;
    const titleHit = block.title.toLowerCase().includes(token) ? 4 : 0;
    let bodyHits = 0;
    let idx = hay.indexOf(token);
    while (idx !== -1 && bodyHits < 8) {
      bodyHits++;
      idx = hay.indexOf(token, idx + token.length);
    }
    score += titleHit + bodyHits;
  }
  return score;
}

/**
 * Converts a real `NormalizedDocument` into citation-anchored, prompt-injection-safe
 * text bounded by `maxInputChars`. Never fabricates or summarizes missing sections;
 * honestly records `includedSectionIds`, `omittedSectionIds`, `truncated`, and OCR pages.
 */
export function buildDocumentContext(
  document: NormalizedDocument,
  options?: {
    maxInputChars?: number;
    query?: string;
  }
): BuiltDocumentContext {
  const maxInputChars = options?.maxInputChars ?? DEFAULT_MAX_INPUT_CHARS;
  const orderedSections = flattenSectionsOrdered(document.sections);

  const allBlocks: BuiltContextBlock[] = [];
  let sourceTotalChars = 0;

  for (const section of orderedSections) {
    const body = formatSectionBody(section);
    // Keep heading-only sections skipped in prompt body if empty (reduces noise)
    if (!body && section.kind === "heading") {
      continue;
    }

    const header = buildHeaderTag(section);
    const formattedBlock = body ? `${header}\n${body}` : header;
    sourceTotalChars += formattedBlock.length;

    allBlocks.push({
      sectionId: section.id,
      index: section.index,
      title: section.title,
      pageNumber: section.pageNumber,
      slideNumber: section.slideNumber,
      headingSource: section.headingSource,
      textSource: section.textSource,
      ocrConfidence: section.ocrConfidence,
      formattedBlock,
      charLength: formattedBlock.length,
    });
  }

  let selectedBlocks: BuiltContextBlock[] = [];
  let selectionStrategy: BuiltDocumentContext["selectionStrategy"] = "full";
  let currentChars = 0;

  if (sourceTotalChars + 256 <= maxInputChars) {
    selectedBlocks = allBlocks;
    currentChars = sourceTotalChars;
  } else {
    const cleanedQuery = (options?.query ?? "").trim().toLowerCase();
    const queryTokens = cleanedQuery
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3);

    const budget = Math.max(500, maxInputChars - 256);

    if (queryTokens.length > 0) {
      selectionStrategy = "query_ranked";
      const ranked = allBlocks
        .map((block, originalOrder) => ({
          block,
          originalOrder,
          score: scoreSectionForQuery(block, queryTokens),
        }))
        .sort((a, b) => b.score - a.score || a.originalOrder - b.originalOrder);

      const chosen: { block: BuiltContextBlock; originalOrder: number }[] = [];
      for (const entry of ranked) {
        const addition = entry.block.charLength + (chosen.length > 0 ? 2 : 0);
        if (currentChars + addition <= budget) {
          chosen.push({ block: entry.block, originalOrder: entry.originalOrder });
          currentChars += addition;
        }
      }
      // Restore original document reading order
      chosen.sort((a, b) => a.originalOrder - b.originalOrder);
      selectedBlocks = chosen.map((c) => c.block);
    } else {
      selectionStrategy = "ordered_truncation";
      for (const block of allBlocks) {
        const addition = block.charLength + (selectedBlocks.length > 0 ? 2 : 0);
        if (currentChars + addition <= budget) {
          selectedBlocks.push(block);
          currentChars += addition;
        }
      }
    }

    // If the very first single block exceeded the budget, safely slice it and mark truncated
    if (selectedBlocks.length === 0 && allBlocks.length > 0) {
      const first = allBlocks[0];
      const sliced = first.formattedBlock.slice(0, budget);
      selectedBlocks = [
        {
          ...first,
          formattedBlock: sliced,
          charLength: sliced.length,
        },
      ];
      currentChars = sliced.length;
    }
  }

  const includedSet = new Set(selectedBlocks.map((b) => b.sectionId));
  const includedSectionIds = selectedBlocks.map((b) => b.sectionId);
  const omittedSectionIds = allBlocks
    .filter((b) => !includedSet.has(b.sectionId))
    .map((b) => b.sectionId);

  const ocrPagesSet = new Set<number>();
  for (const b of selectedBlocks) {
    if (b.textSource === "ocr" && b.pageNumber !== undefined) {
      ocrPagesSet.add(b.pageNumber);
    }
  }

  const truncated = omittedSectionIds.length > 0 || currentChars < sourceTotalChars;

  const docMetaHeader = [
    `File: ${document.fileName}`,
    `Format: ${document.format.toUpperCase()}`,
    document.metadata.title ? `Title: ${document.metadata.title}` : null,
    document.stats.pageCount ? `Pages: ${document.stats.pageCount}` : null,
    document.stats.slideCount ? `Slides: ${document.stats.slideCount}` : null,
    `Included Sections: ${includedSectionIds.length}/${allBlocks.length}`,
  ]
    .filter(Boolean)
    .join(" | ");

  const promptText = [
    "<document_content>",
    docMetaHeader,
    "",
    selectedBlocks.map((b) => b.formattedBlock).join("\n\n"),
    "</document_content>",
  ].join("\n");

  return {
    documentId: document.documentId,
    fileName: document.fileName,
    format: document.format,
    promptText,
    blocks: selectedBlocks,
    includedSectionIds,
    omittedSectionIds,
    ocrPagesIncluded: Array.from(ocrPagesSet).sort((a, b) => a - b),
    truncated,
    totalChars: promptText.length,
    sourceTotalChars,
    selectionStrategy,
  };
}

