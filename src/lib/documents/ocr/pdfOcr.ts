import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  MAX_OCR_PAGES_PER_RUN,
  MAX_OCR_RENDER_DIMENSION,
  OCR_LOW_CONFIDENCE_THRESHOLD,
  OCR_RENDER_SCALE,
  OCR_TIMEOUT_MS,
  SUPPORTED_OCR_LANGUAGES,
  type SupportedOcrLanguage,
} from "../constants";
import type {
  DocumentErrorInfo,
  NormalizedDocument,
  NormalizedSection,
  OcrMetadata,
  PageSummary,
} from "../types";
import { clampExtractedText, countWords } from "../extractors/helpers";

export interface RunPdfOcrInput {
  documentId: string;
  fileName: string;
  buffer: Buffer;
  existingDocument: NormalizedDocument;
  language?: string;
  preOcrSnapshotSaved: boolean;
}

export interface RunPdfOcrResult {
  ok: boolean;
  document?: NormalizedDocument;
  error?: DocumentErrorInfo;
}

class NodeCanvasFactory {
  private createCanvasFn: (
    width: number,
    height: number
  ) => {
    width: number;
    height: number;
    getContext: (type: "2d") => unknown;
    toBuffer: (mime: "image/png") => Buffer;
  };

  constructor(
    createCanvasFn: (
      width: number,
      height: number
    ) => {
      width: number;
      height: number;
      getContext: (type: "2d") => unknown;
      toBuffer: (mime: "image/png") => Buffer;
    }
  ) {
    this.createCanvasFn = createCanvasFn;
  }

  create(width: number, height: number) {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    const canvas = this.createCanvasFn(safeW, safeH);
    const context = canvas.getContext("2d");
    return { canvas, context };
  }

  reset(
    canvasAndContext: {
      canvas: { width: number; height: number } | null;
      context: unknown;
    },
    width: number,
    height: number
  ) {
    if (!canvasAndContext.canvas) return;
    canvasAndContext.canvas.width = Math.max(1, Math.floor(width));
    canvasAndContext.canvas.height = Math.max(1, Math.floor(height));
  }

  destroy(canvasAndContext: {
    canvas: { width: number; height: number } | null;
    context: unknown;
  }) {
    if (!canvasAndContext.canvas) return;
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

function isSupportedLanguage(lang: string): lang is SupportedOcrLanguage {
  return (SUPPORTED_OCR_LANGUAGES as readonly string[]).includes(lang);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`OCR_TIMEOUT:${ms}`));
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

function splitOcrParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join(" ")
    )
    .filter((block) => block.length > 0);
}

/**
 * Selective page-level local OCR engine using `pdfjs-dist` + `@napi-rs/canvas`
 * + `tesseract.js`.
 *
 * Guarantees:
 * - Only processes pages listed in `pagesNeedingOcr` (never overwrites readable native text pages).
 * - Preserves page numbers and original document reading order.
 * - Keeps all processing strictly local on the server (no third-party cloud uploads).
 * - Caps pages and render dimensions to protect server memory.
 * - Fails gracefully on encrypted/corrupted PDFs, unsupported languages, blank scans, or timeout.
 */
export async function runSelectivePdfOcr(
  input: RunPdfOcrInput
): Promise<RunPdfOcrResult> {
  const language = (input.language ?? "eng").trim().toLowerCase();

  if (!isSupportedLanguage(language)) {
    return {
      ok: false,
      error: {
        code: "OCR_UNSUPPORTED_LANGUAGE",
        message: `Unsupported OCR language "${language}". Supported languages: ${SUPPORTED_OCR_LANGUAGES.join(", ")}.`,
      },
    };
  }

  const existing = input.existingDocument;
  if (existing.format !== "pdf") {
    return {
      ok: false,
      error: {
        code: "OCR_UNSUPPORTED_FORMAT",
        message: "OCR is supported only for PDF documents.",
      },
    };
  }

  if (existing.pdfClassification === "encrypted") {
    return {
      ok: false,
      error: {
        code: "ENCRYPTED_PDF",
        message:
          "Cannot run OCR on an encrypted or password-protected PDF. Please upload an unlocked copy.",
      },
    };
  }

  const targetPages = existing.pagesNeedingOcr ?? [];
  if (targetPages.length === 0) {
    return {
      ok: false,
      error: {
        code: "OCR_NOT_NEEDED",
        message:
          "All pages in this PDF already contain readable text. OCR is not needed.",
      },
    };
  }

  if (targetPages.length > MAX_OCR_PAGES_PER_RUN) {
    return {
      ok: false,
      error: {
        code: "OCR_PAGE_LIMIT",
        message: `This PDF has ${targetPages.length} scanned pages, exceeding the ${MAX_OCR_PAGES_PER_RUN}-page local OCR limit per run.`,
      },
    };
  }

  const execute = async (): Promise<RunPdfOcrResult> => {
    const [pdfjs, canvasMod, tesseract] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("@napi-rs/canvas"),
      import("tesseract.js"),
    ]);

    const workerPath = path.resolve(
      process.cwd(),
      "node_modules",
      "pdfjs-dist",
      "legacy",
      "build",
      "pdf.worker.mjs"
    );
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;

    const canvasFactory = new NodeCanvasFactory(
      canvasMod.createCanvas as unknown as ConstructorParameters<
        typeof NodeCanvasFactory
      >[0]
    );

    let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
    let worker: Awaited<ReturnType<typeof tesseract.createWorker>> | null = null;

    try {
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(input.buffer),
        disableFontFace: true,
        useSystemFonts: false,
        verbosity: 0,
      });

      const pdfDoc = await loadingTask.promise;

      // Keep Tesseract language cache inside git-ignored `.inquilla-data/ocr-cache`
      const cachePath = path.resolve(
        process.cwd(),
        ".inquilla-data",
        "ocr-cache"
      );

      worker = await tesseract.createWorker(language, 1, {
        cachePath,
        logger: () => { },
      });

      const updatedPages: PageSummary[] = (existing.pages ?? []).map((p) => ({
        ...p,
        textSource:
          p.textSource ?? (p.classification === "text_based" ? "native" : "none"),
      }));
      const updatedSections: NormalizedSection[] = existing.sections.map(
        (s) => ({
          ...s,
          paragraphs: [...s.paragraphs],
          textSource:
            s.textSource ?? (s.lowText ? "none" : "native"),
        })
      );

      const processedPages: number[] = [];
      const failedPages: number[] = [];
      const emptyPages: number[] = [];
      const skippedPages: number[] = updatedPages
        .filter((p) => p.classification === "text_based")
        .map((p) => p.pageNumber);
      const confidenceValues: number[] = [];
      const warnings: string[] = [];
      let ocrWordCount = 0;

      for (const pageNumber of targetPages) {
        try {
          if (pageNumber < 1 || pageNumber > pdfDoc.numPages) {
            failedPages.push(pageNumber);
            continue;
          }

          const page = await pdfDoc.getPage(pageNumber);
          const baseViewport = page.getViewport({ scale: 1 });
          const maxBaseDim = Math.max(baseViewport.width, baseViewport.height, 1);
          const effectiveScale = Math.min(
            OCR_RENDER_SCALE,
            MAX_OCR_RENDER_DIMENSION / maxBaseDim
          );
          const viewport = page.getViewport({ scale: effectiveScale });

          const canvasAndContext = canvasFactory.create(
            viewport.width,
            viewport.height
          );

          await page.render({
            canvas: canvasAndContext.canvas as unknown as HTMLCanvasElement,
            canvasContext: canvasAndContext.context as unknown as CanvasRenderingContext2D,
            viewport,
          }).promise;

          const pngBuffer = canvasAndContext.canvas.toBuffer("image/png");
          canvasFactory.destroy(canvasAndContext);

          const result = await worker.recognize(pngBuffer);
          const rawOcrText = (result.data.text ?? "").trim();
          const confidence = Math.round(result.data.confidence ?? 0);
          const paragraphs = splitOcrParagraphs(rawOcrText);
          const words = countWords(rawOcrText);
          const chars = rawOcrText.replace(/\s+/g, "").length;

          const pageIdx = updatedPages.findIndex(
            (p) => p.pageNumber === pageNumber
          );
          const secIdx = updatedSections.findIndex(
            (s) => s.pageNumber === pageNumber
          );

          if (words === 0) {
            emptyPages.push(pageNumber);
            if (pageIdx >= 0) {
              updatedPages[pageIdx] = {
                ...updatedPages[pageIdx],
                textSource: "ocr",
                ocrConfidence: confidence,
                ocrWarning:
                  "No readable text was detected by OCR on this scanned page.",
              };
            }
            if (secIdx >= 0) {
              updatedSections[secIdx] = {
                ...updatedSections[secIdx],
                textSource: "ocr",
                ocrConfidence: confidence,
                lowText: true,
              };
            }
            continue;
          }

          processedPages.push(pageNumber);
          ocrWordCount += words;
          confidenceValues.push(confidence);

          const lowConfidenceNote =
            confidence < OCR_LOW_CONFIDENCE_THRESHOLD
              ? `Low OCR confidence (${confidence}%) — image quality may affect accuracy.`
              : undefined;

          if (lowConfidenceNote) {
            warnings.push(`Page ${pageNumber}: ${lowConfidenceNote}`);
          }

          if (pageIdx >= 0) {
            updatedPages[pageIdx] = {
              ...updatedPages[pageIdx],
              charCount: chars,
              wordCount: words,
              textSource: "ocr",
              ocrConfidence: confidence,
              ocrWarning: lowConfidenceNote,
            };
          }

          if (secIdx >= 0) {
            // Preserve existing native heading if any; store OCR paragraphs cleanly
            updatedSections[secIdx] = {
              ...updatedSections[secIdx],
              paragraphs,
              wordCount: words,
              lowText: false,
              textSource: "ocr",
              ocrConfidence: confidence,
            };
          }
        } catch (pageErr) {
          failedPages.push(pageNumber);
          warnings.push(
            `OCR failed on page ${pageNumber}: ${pageErr instanceof Error ? pageErr.message : "unknown error"
            }`
          );
        }
      }

      if (emptyPages.length > 0) {
        warnings.push(
          `No readable text found after OCR on page(s) ${emptyPages.join(", ")}. Those pages may be blank or too low quality.`
        );
      }

      // Rebuild combined reading-order text preserving native pages and OCR pages verbatim
      const combinedParts: string[] = [];
      for (const sec of updatedSections.sort(
        (a, b) => (a.pageNumber ?? 0) - (b.pageNumber ?? 0)
      )) {
        const pNum = sec.pageNumber ?? 0;
        const sourceTag =
          sec.textSource === "ocr" ? " [OCR]" : "";
        const bodyText = sec.paragraphs.join("\n").trim();

        if (bodyText) {
          combinedParts.push(`--- Page ${pNum}${sourceTag} ---\n${bodyText}`);
        } else {
          combinedParts.push(
            `--- Page ${pNum}${sourceTag} ---\n[No readable text extracted on this page]`
          );
        }
      }

      const fullText = combinedParts.join("\n\n").trim();
      const { text: extractedText, truncated } = clampExtractedText(fullText);
      if (truncated) {
        warnings.push(
          "Combined extracted + OCR text was truncated at the 500,000-character limit."
        );
      }

      const totalWords = updatedPages.reduce((sum, p) => sum + p.wordCount, 0);
      const averageConfidence =
        confidenceValues.length > 0
          ? Math.round(
            confidenceValues.reduce((s, c) => s + c, 0) /
            confidenceValues.length
          )
          : undefined;

      const remainingUnreadable = [...failedPages, ...emptyPages].sort(
        (a, b) => a - b
      );

      let extractionStatus: NormalizedDocument["extractionStatus"] =
        "extracted";
      let ocrStatus: NonNullable<NormalizedDocument["ocrStatus"]> = "completed";

      if (processedPages.length === 0 && skippedPages.length === 0) {
        extractionStatus = "needs_ocr";
        ocrStatus = failedPages.length > 0 ? "failed" : "partial";
      } else if (remainingUnreadable.length > 0) {
        extractionStatus = "partial";
        ocrStatus = "partial";
      }

      const ocrMeta: OcrMetadata = {
        engine: "tesseract.js",
        language,
        processedPages,
        skippedPages,
        failedPages,
        emptyPages,
        ocrWordCount,
        averageConfidence,
        completedAt: new Date().toISOString(),
        preOcrSnapshotSaved: input.preOcrSnapshotSaved,
      };

      const updatedDoc: NormalizedDocument = {
        ...existing,
        extractedText,
        textTruncated: truncated,
        sections: updatedSections,
        pages: updatedPages,
        pagesNeedingOcr:
          remainingUnreadable.length > 0 ? remainingUnreadable : undefined,
        extractionStatus,
        ocrStatus,
        ocr: ocrMeta,
        warnings,
        stats: {
          ...existing.stats,
          wordCount: totalWords,
          charCount: fullText.length,
          ocrPageCount: processedPages.length,
          ocrWordCount,
        },
        extractedAt: existing.extractedAt,
        isSample: false,
      };

      return { ok: true, document: updatedDoc };
    } catch (err) {
      const errObj = err as { name?: string; message?: string };
      const isEncrypted =
        errObj?.name === "PasswordException" ||
        /password|encrypted/i.test(errObj?.message ?? "");

      return {
        ok: false,
        error: {
          code: isEncrypted ? "ENCRYPTED_PDF" : "OCR_FAILED",
          message: isEncrypted
            ? "This PDF is password-protected and cannot be processed with OCR."
            : errObj?.message
              ? `OCR processing failed: ${errObj.message}`
              : "OCR engine failed to process this PDF.",
        },
      };
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch {
          // Ignore terminate error
        }
      }
      if (loadingTask) {
        try {
          await loadingTask.destroy();
        } catch {
          // Ignore destroy error
        }
      }
    }
  };

  try {
    return await withTimeout(execute(), OCR_TIMEOUT_MS);
  } catch (err) {
    const isTimeout =
      err instanceof Error && err.message.startsWith("OCR_TIMEOUT");
    return {
      ok: false,
      error: {
        code: isTimeout ? "OCR_TIMEOUT" : "OCR_FAILED",
        message: isTimeout
          ? `OCR exceeded the ${OCR_TIMEOUT_MS / 1000}s processing timeout.`
          : err instanceof Error
            ? `OCR failed unexpectedly: ${err.message}`
            : "An unexpected error occurred during OCR.",
      },
    };
  }
}

