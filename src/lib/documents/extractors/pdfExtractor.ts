import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  MAX_PDF_PAGES,
  PDF_LOW_TEXT_CHARS_THRESHOLD,
} from "../constants";
import type {
  DocumentMetadata,
  NormalizedDocument,
  NormalizedSection,
  PageSummary,
  PdfClassification,
} from "../types";
import { clampExtractedText, countWords } from "./helpers";

interface TextItemLike {
  str: string;
  transform?: number[];
  hasEOL?: boolean;
}

function cleanMetaValue(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Reconstructs clean reading-order lines & paragraphs from PDF.js text items
 * and detects optional font-size-prominent headings (always marked `inferred`).
 */
function buildPageBlocks(items: TextItemLike[]): {
  paragraphs: string[];
  inferredHeading?: string;
} {
  const lines: { text: string; height: number }[] = [];
  let currentLine = "";
  let currentMaxHeight = 0;

  for (const item of items) {
    const str = item.str ?? "";
    const height = item.transform ? Math.abs(item.transform[3] || item.transform[0] || 0) : 0;

    if (str.length > 0) {
      currentLine += currentLine && !currentLine.endsWith(" ") && !str.startsWith(" ")
        ? ` ${str}`
        : str;
      if (height > currentMaxHeight) currentMaxHeight = height;
    }

    if (item.hasEOL) {
      const cleaned = currentLine.replace(/\s+/g, " ").trim();
      if (cleaned) {
        lines.push({ text: cleaned, height: currentMaxHeight });
      }
      currentLine = "";
      currentMaxHeight = 0;
    }
  }

  const tail = currentLine.replace(/\s+/g, " ").trim();
  if (tail) {
    lines.push({ text: tail, height: currentMaxHeight });
  }

  if (lines.length === 0) {
    return { paragraphs: [] };
  }

  // Estimate baseline body font height using median height
  const heights = lines.map((l) => l.height).filter((h) => h > 0).sort((a, b) => a - b);
  const medianHeight = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 0;

  let inferredHeading: string | undefined;
  const paragraphs: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (
      i === 0 &&
      !inferredHeading &&
      medianHeight > 0 &&
      line.height >= medianHeight * 1.25 &&
      line.text.length >= 3 &&
      line.text.length <= 90
    ) {
      inferredHeading = line.text;
      continue;
    }
    paragraphs.push(line.text);
  }

  return { paragraphs, inferredHeading };
}

/**
 * Extracts real text page-by-page from PDF documents using `pdfjs-dist` (legacy Node build).
 * Classifies PDFs honestly as:
 * - `text_based`
 * - `scanned` (little/no selectable text + embedded images -> status `needs_ocr`)
 * - `mixed` (both readable text pages and scanned/low-text pages -> status `partial`)
 * - `encrypted` (password-protected -> status `failed` with `ENCRYPTED_PDF`)
 *
 * Does NOT perform or pretend to perform OCR.
 */
export async function extractPdfDocument(params: {
  documentId: string;
  fileName: string;
  buffer: Buffer;
}): Promise<NormalizedDocument> {
  const extractedAt = new Date().toISOString();
  const warnings: string[] = [];

  // Dynamically import legacy Node build so client bundles never pull in pdfjs-dist
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { OPS } = pdfjs;

  // Point workerSrc explicitly at the local file URL so Next.js / Node finds it reliably
  const workerPath = path.resolve(
    process.cwd(),
    "node_modules",
    "pdfjs-dist",
    "legacy",
    "build",
    "pdf.worker.mjs"
  );
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;

  let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
  let pdfDoc: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]> | null =
    null;

  try {
    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(params.buffer),
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    });

    pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;

    if (pageCount > MAX_PDF_PAGES) {
      return {
        documentId: params.documentId,
        fileName: params.fileName,
        format: "pdf",
        metadata: { pageCount },
        extractedText: "",
        textTruncated: false,
        sections: [],
        extractionStatus: "failed",
        warnings: [],
        error: {
          code: "RESOURCE_LIMIT_EXCEEDED",
          message: `PDF contains ${pageCount} pages, exceeding the ${MAX_PDF_PAGES}-page processing limit.`,
        },
        stats: {
          wordCount: 0,
          charCount: 0,
          sectionCount: 0,
          tableCount: 0,
          listCount: 0,
          pageCount,
        },
        extractedAt,
        isSample: false,
      };
    }

    // Extract document metadata where available
    let metadata: DocumentMetadata = { pageCount };
    try {
      const metaRes = await pdfDoc.getMetadata();
      const info = (metaRes?.info ?? {}) as Record<string, unknown>;
      metadata = {
        pageCount,
        title: cleanMetaValue(info.Title),
        author: cleanMetaValue(info.Author),
        subject: cleanMetaValue(info.Subject),
        creator: cleanMetaValue(info.Creator),
        producer: cleanMetaValue(info.Producer),
        keywords: cleanMetaValue(info.Keywords),
        createdAt: cleanMetaValue(info.CreationDate),
        modifiedAt: cleanMetaValue(info.ModDate),
      };
    } catch {
      warnings.push("PDF metadata could not be read.");
    }

    const pages: PageSummary[] = [];
    const sections: NormalizedSection[] = [];
    const pagesNeedingOcr: number[] = [];
    const combinedPageTexts: string[] = [];
    let imagePageCount = 0;

    const imageOps = new Set<number>([
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageMaskXObject,
    ]);

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent();

      let hasImages = false;
      try {
        const opList = await page.getOperatorList();
        hasImages = opList.fnArray.some((fn: number) => imageOps.has(fn));
      } catch {
        hasImages = false;
      }

      if (hasImages) imagePageCount++;

      const textItems: TextItemLike[] = [];
      for (const it of textContent.items) {
        if (typeof it === "object" && it !== null && "str" in it) {
          textItems.push({
            str: String(it.str),
            transform: Array.isArray(it.transform) ? it.transform : undefined,
            hasEOL: Boolean("hasEOL" in it && it.hasEOL),
          });
        }
      }

      const { paragraphs, inferredHeading } = buildPageBlocks(textItems);
      const pageText = [
        ...(inferredHeading ? [inferredHeading] : []),
        ...paragraphs,
      ]
        .join("\n")
        .trim();

      const charCount = pageText.replace(/\s+/g, "").length;
      const wordCount = countWords(pageText);

      let classification: PageSummary["classification"] = "text_based";
      if (charCount < PDF_LOW_TEXT_CHARS_THRESHOLD) {
        classification = hasImages ? "image_only" : "low_text";
        pagesNeedingOcr.push(pageNumber);
      }

      pages.push({
        pageNumber,
        charCount,
        wordCount,
        hasImages,
        classification,
        textSource: classification === "text_based" ? "native" : "none",
      });

      sections.push({
        id: `pdf-page-${pageNumber}`,
        index: String(pageNumber).padStart(2, "0"),
        title: inferredHeading
          ? `Page ${pageNumber} — ${inferredHeading}`
          : `Page ${pageNumber}`,
        level: 1,
        kind: "page",
        headingSource: inferredHeading ? "inferred" : "none",
        pageNumber,
        wordCount,
        paragraphs,
        hasImages,
        lowText: classification !== "text_based",
        textSource: classification === "text_based" ? "native" : "none",
        children: [],
      });

      if (pageText) {
        combinedPageTexts.push(`--- Page ${pageNumber} ---\n${pageText}`);
      } else {
        combinedPageTexts.push(
          `--- Page ${pageNumber} ---\n[No selectable text detected on this page${hasImages ? " — image/scanned content detected" : ""}]`
        );
      }
    }

    // Classify entire PDF honestly
    let pdfClassification: PdfClassification = "text_based";
    let extractionStatus: NormalizedDocument["extractionStatus"] = "extracted";

    if (pageCount === 0) {
      extractionStatus = "failed";
      return {
        documentId: params.documentId,
        fileName: params.fileName,
        format: "pdf",
        metadata,
        extractedText: "",
        textTruncated: false,
        sections: [],
        pages: [],
        extractionStatus: "failed",
        warnings: [],
        error: {
          code: "EMPTY_FILE",
          message: "This PDF contains zero pages.",
        },
        stats: {
          wordCount: 0,
          charCount: 0,
          sectionCount: 0,
          tableCount: 0,
          listCount: 0,
          pageCount: 0,
        },
        extractedAt,
        isSample: false,
      };
    }

    const totalNonSpaceChars = pages.reduce((sum, p) => sum + p.charCount, 0);

    if (pagesNeedingOcr.length === pageCount) {
      if (imagePageCount > 0 || totalNonSpaceChars < PDF_LOW_TEXT_CHARS_THRESHOLD) {
        pdfClassification = imagePageCount > 0 ? "scanned" : "scanned";
        extractionStatus = "needs_ocr";
        warnings.push(
          imagePageCount > 0
            ? `This PDF appears to be scanned/image-based (${imagePageCount} of ${pageCount} pages contain images with little or no selectable text). OCR has not been run yet.`
            : "This PDF contains little or no selectable text and may be image-based or flattened. OCR has not been run yet."
        );
      }
    } else if (pagesNeedingOcr.length > 0) {
      pdfClassification = "mixed";
      extractionStatus = "partial";
      warnings.push(
        `Mixed PDF detected: ${pagesNeedingOcr.length} of ${pageCount} page(s) (pages ${pagesNeedingOcr.join(", ")}) have insufficient selectable text and may require OCR. OCR has not been run yet.`
      );
    }

    const fullText = combinedPageTexts.join("\n\n").trim();
    const { text: extractedText, truncated } = clampExtractedText(fullText);
    if (truncated) {
      warnings.push("Extracted text was truncated at the 500,000-character limit.");
    }

    const totalWords = pages.reduce((sum, p) => sum + p.wordCount, 0);

    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "pdf",
      metadata,
      extractedText,
      textTruncated: truncated,
      sections,
      pages,
      pdfClassification,
      pagesNeedingOcr: pagesNeedingOcr.length > 0 ? pagesNeedingOcr : undefined,
      ocrStatus: pagesNeedingOcr.length > 0 ? "available" : "not_needed",
      extractionStatus,
      warnings,
      stats: {
        wordCount: totalWords,
        charCount: fullText.length,
        sectionCount: sections.length,
        tableCount: 0,
        listCount: 0,
        pageCount,
        imagePageCount,
      },
      extractedAt,
      isSample: false,
    };
  } catch (err) {
    const errObj = err as { name?: string; message?: string; code?: number };
    const isEncrypted =
      errObj?.name === "PasswordException" ||
      /password|encrypted/i.test(errObj?.message ?? "");

    if (isEncrypted) {
      return {
        documentId: params.documentId,
        fileName: params.fileName,
        format: "pdf",
        metadata: {},
        extractedText: "",
        textTruncated: false,
        sections: [],
        pdfClassification: "encrypted",
        extractionStatus: "failed",
        warnings: [
          "This PDF is encrypted or password-protected. Please upload an unlocked copy.",
        ],
        error: {
          code: "ENCRYPTED_PDF",
          message:
            "This PDF is password-protected and cannot be read without unlocking it first.",
        },
        stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
        extractedAt,
        isSample: false,
      };
    }

    return {
      documentId: params.documentId,
      fileName: params.fileName,
      format: "pdf",
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: "EXTRACTION_FAILED",
        message:
          errObj?.message
            ? `Failed to extract PDF content: ${errObj.message}`
            : "This PDF appears corrupted or unreadable.",
      },
      stats: { wordCount: 0, charCount: 0, sectionCount: 0, tableCount: 0, listCount: 0 },
      extractedAt,
      isSample: false,
    };
  } finally {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

