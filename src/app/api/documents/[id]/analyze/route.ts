import { connection, NextResponse } from "next/server";
import { runDocumentAnalysis } from "@/lib/ai/analyzer";
import { getAiConfig } from "@/lib/ai/config";
import { AiProviderError, createAiProvider } from "@/lib/ai/provider";
import { analyzeRequestSchema } from "@/lib/ai/schemas";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Explicit, consent-gated AI analysis endpoint (Stage 3.5b).
 * Supports `type`: "summary" | "key_findings" | "research_gaps".
 * Requires `{ consentConfirmed: true }` so document text is NEVER sent externally
 * without explicit user confirmation.
 * Leaves original uploaded files and extracted JSON completely untouched.
 */
export async function POST(request: Request, context: RouteContext) {
  await connection();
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_REQUEST",
          message: "Expected a valid JSON request body.",
        },
      },
      { status: 400 }
    );
  }

  const parsed = analyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    const rawConsent =
      typeof body === "object" && body !== null && "consentConfirmed" in body
        ? (body as { consentConfirmed?: unknown }).consentConfirmed
        : undefined;

    if (rawConsent !== true) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "AI_CONSENT_REQUIRED",
            message:
              "Explicit consent is required before sending extracted document content to Google Gemini.",
          },
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_ANALYSIS_TYPE",
          message:
            'Analysis type must be one of "summary", "key_findings", or "research_gaps".',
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
        error: {
          code: "NOT_FOUND",
          message: "Document not found.",
        },
      },
      { status: 404 }
    );
  }

  const extractedDocument = await documentRepository.getExtractedDocument(
    id,
    LOCAL_DEV_OWNER_ID
  );
  if (!extractedDocument) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "EXTRACTION_REQUIRED",
          message:
            "This document does not have extracted text yet. Re-upload or complete extraction before running AI analysis.",
        },
      },
      { status: 400 }
    );
  }

  if (extractedDocument.extractionStatus === "needs_ocr") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "NEEDS_OCR",
          message:
            "This PDF appears scanned/image-based with insufficient readable text. Run local OCR first before requesting AI analysis.",
        },
      },
      { status: 400 }
    );
  }

  if (
    extractedDocument.extractionStatus === "failed" ||
    extractedDocument.extractedText.trim().length === 0
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "NO_EXTRACTABLE_TEXT",
          message:
            "This document has no readable extracted text available for analysis.",
        },
      },
      { status: 400 }
    );
  }

  let provider;
  let maxInputChars: number;
  try {
    const config = getAiConfig();
    maxInputChars = config.maxInputChars;
    provider = createAiProvider();
  } catch (err) {
    if (err instanceof AiProviderError) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: err.code, message: err.message },
        },
        { status: err.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AI_NOT_CONFIGURED",
          message:
            "AI analysis is not configured. Add GEMINI_API_KEY in .env.local.",
        },
      },
      { status: 503 }
    );
  }

  try {
    const result = await runDocumentAnalysis({
      type: parsed.data.type,
      record,
      extractedDocument,
      ownerId: LOCAL_DEV_OWNER_ID,
      provider,
      repository: documentRepository,
      maxInputChars,
    });

    return NextResponse.json(
      {
        ok: true,
        documentId: record.id,
        type: result.type,
        data: result.data,
        provenance: result.provenance,
        stale: result.stale,
        droppedCitationsCount: result.droppedCitationsCount,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof AiProviderError) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: err.code, message: err.message },
        },
        { status: err.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AI_PROVIDER_ERROR",
          message:
            "An unexpected error occurred while running document analysis.",
        },
      },
      { status: 502 }
    );
  }
}

