import { EXTRACTION_TIMEOUT_MS } from "../constants";
import type { DocumentFormat, NormalizedDocument } from "../types";
import { extractDocxDocument } from "./docxExtractor";
import { extractMarkdownDocument } from "./mdExtractor";
import { extractPdfDocument } from "./pdfExtractor";
import { extractPptxDocument } from "./pptxExtractor";
import { extractTxtDocument } from "./txtExtractor";

export interface ExtractDocumentInput {
  documentId: string;
  fileName: string;
  format: DocumentFormat;
  buffer: Buffer;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`EXTRACTION_TIMEOUT:${ms}`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Unified server-side document extraction router.
 * Dispatches by validated format, enforces timeout protection, and guarantees
 * a corrupted file returns a structured failure rather than crashing the server.
 */
export async function extractDocumentContent(
  input: ExtractDocumentInput
): Promise<NormalizedDocument> {
  try {
    const run = async (): Promise<NormalizedDocument> => {
      switch (input.format) {
        case "pdf":
          return extractPdfDocument(input);
        case "docx":
          return extractDocxDocument(input);
        case "pptx":
          return extractPptxDocument(input);
        case "md":
          return extractMarkdownDocument(input);
        case "txt":
          return extractTxtDocument(input);
      }
    };

    return await withTimeout(run(), EXTRACTION_TIMEOUT_MS);
  } catch (err) {
    const isTimeout =
      err instanceof Error && err.message.startsWith("EXTRACTION_TIMEOUT");

    return {
      documentId: input.documentId,
      fileName: input.fileName,
      format: input.format,
      metadata: {},
      extractedText: "",
      textTruncated: false,
      sections: [],
      extractionStatus: "failed",
      warnings: [],
      error: {
        code: isTimeout ? "EXTRACTION_TIMEOUT" : "EXTRACTION_FAILED",
        message: isTimeout
          ? `Extraction exceeded the ${EXTRACTION_TIMEOUT_MS / 1000}s processing timeout.`
          : err instanceof Error
            ? `Extraction failed unexpectedly: ${err.message}`
            : "An unexpected error occurred while extracting document content.",
      },
      stats: {
        wordCount: 0,
        charCount: 0,
        sectionCount: 0,
        tableCount: 0,
        listCount: 0,
      },
      extractedAt: new Date().toISOString(),
      isSample: false,
    };
  }
}

