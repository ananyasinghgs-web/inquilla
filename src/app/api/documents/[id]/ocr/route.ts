import { NextResponse } from "next/server";
import { z } from "zod";
import {
  SUPPORTED_OCR_LANGUAGES,
} from "@/lib/documents/constants";
import { buildExtractionSummary } from "@/lib/documents/extractors/helpers";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { runSelectivePdfOcr } from "@/lib/documents/ocr/pdfOcr";
import { toPublicDocumentDTO } from "@/lib/documents/types";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const ocrRequestSchema = z
  .object({
    language: z.string().trim().min(2).max(10).optional(),
  })
  .optional();

/**
 * Explicit, opt-in local OCR endpoint for scanned / mixed PDFs.
 * - Never sends documents to external cloud services.
 * - Preserves normal text pages verbatim and saves a `.pre-ocr.json` snapshot
 *   before replacing extracted JSON so original data is never silently lost.
 */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;

  if (!documentIdSchema.safeParse(id).success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_ID",
          message: "Document ID must be a valid UUID.",
        },
      },
      { status: 400 }
    );
  }

  let requestedLanguage: string | undefined = "eng";
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = await request.json();
      const parsed = ocrRequestSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "OCR_UNSUPPORTED_LANGUAGE",
              message: "Invalid OCR request payload.",
            },
          },
          { status: 400 }
        );
      }
      if (parsed.data?.language) {
        requestedLanguage = parsed.data.language;
      }
    }
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "OCR_FAILED",
          message: "Malformed JSON request body.",
        },
      },
      { status: 400 }
    );
  }

  const normalizedLang = (requestedLanguage ?? "eng").toLowerCase();
  if (!(SUPPORTED_OCR_LANGUAGES as readonly string[]).includes(normalizedLang)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "OCR_UNSUPPORTED_LANGUAGE",
          message: `Unsupported OCR language "${normalizedLang}". Supported languages: ${SUPPORTED_OCR_LANGUAGES.join(", ")}.`,
        },
      },
      { status: 400 }
    );
  }

  const record = await documentRepository.getDocumentById(
    id,
    LOCAL_DEV_OWNER_ID
  );
  if (!record) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NOT_FOUND", message: "Document not found." },
      },
      { status: 404 }
    );
  }

  if (record.format !== "pdf") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "OCR_UNSUPPORTED_FORMAT",
          message: "OCR is only available for PDF documents.",
        },
      },
      { status: 400 }
    );
  }

  const existingDoc = await documentRepository.getExtractedDocument(
    id,
    LOCAL_DEV_OWNER_ID
  );
  if (!existingDoc) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "OCR_FAILED",
          message:
            "Initial extraction record not found. Re-upload this PDF before running OCR.",
        },
      },
      { status: 400 }
    );
  }

  if (existingDoc.pdfClassification === "encrypted") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "ENCRYPTED_PDF",
          message:
            "Cannot run OCR on an encrypted or password-protected PDF.",
        },
      },
      { status: 400 }
    );
  }

  if (!existingDoc.pagesNeedingOcr || existingDoc.pagesNeedingOcr.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "OCR_NOT_NEEDED",
          message:
            "All pages in this PDF already contain readable text. OCR is not needed.",
        },
      },
      { status: 400 }
    );
  }

  const buffer = await documentRepository.readOriginalFileBuffer(
    id,
    LOCAL_DEV_OWNER_ID
  );
  if (!buffer) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "STORAGE_ERROR",
          message: "Original PDF file could not be read from private storage.",
        },
      },
      { status: 500 }
    );
  }

  // Preserve pre-OCR extracted content snapshot before updating
  const preOcrSnapshotSaved =
    await documentRepository.savePreOcrSnapshotIfMissing(
      id,
      LOCAL_DEV_OWNER_ID,
      existingDoc
    );

  const ocrResult = await runSelectivePdfOcr({
    documentId: id,
    fileName: record.originalName,
    buffer,
    existingDocument: existingDoc,
    language: normalizedLang,
    preOcrSnapshotSaved,
  });

  if (!ocrResult.ok || !ocrResult.document) {
    const code = ocrResult.error?.code;
    const status =
      code === "OCR_PAGE_LIMIT"
        ? 413
        : code === "OCR_UNSUPPORTED_LANGUAGE" ||
            code === "OCR_UNSUPPORTED_FORMAT" ||
            code === "ENCRYPTED_PDF" ||
            code === "OCR_NOT_NEEDED"
          ? 400
          : code === "OCR_TIMEOUT"
            ? 504
            : 500;

    return NextResponse.json(
      {
        ok: false,
        error: ocrResult.error ?? {
          code: "OCR_FAILED",
          message: "OCR processing failed.",
        },
      },
      { status }
    );
  }

  const updatedExtracted = ocrResult.document;
  const summary = buildExtractionSummary(updatedExtracted);
  const ocrPages = updatedExtracted.ocr?.processedPages.length ?? 0;
  const ocrWords = updatedExtracted.ocr?.ocrWordCount ?? 0;

  const stageNote =
    updatedExtracted.extractionStatus === "extracted"
      ? `Local OCR completed on ${ocrPages} page(s) (+${ocrWords.toLocaleString()} words). Pre-OCR snapshot preserved.`
      : updatedExtracted.extractionStatus === "partial"
        ? `Partial OCR completed (${ocrPages} page(s), +${ocrWords.toLocaleString()} words). Review warnings for unreadable or low-confidence pages.`
        : "OCR completed, but no readable text could be detected on the scanned pages.";

  const savedRecord = await documentRepository.saveExtractionResult({
    id,
    ownerId: LOCAL_DEV_OWNER_ID,
    status: updatedExtracted.extractionStatus,
    extractionStatus: updatedExtracted.extractionStatus,
    stageNote,
    extractionSummary: summary,
    extractedDocument: updatedExtracted,
  });

  return NextResponse.json({
    ok: true,
    document: toPublicDocumentDTO(savedRecord ?? record),
    extractedContent: updatedExtracted,
  });
}

