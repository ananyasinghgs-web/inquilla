import { connection, NextResponse } from "next/server";
import { getAiConfig } from "@/lib/ai/config";
import { AiProviderError, createAiProvider } from "@/lib/ai/provider";
import { presentationOutlineRequestSchema } from "@/lib/ai/schemas";
import { runPresentationOutline } from "@/lib/ai/stage35d";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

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

  const parsed = presentationOutlineRequestSchema.safeParse(body);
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
              "Explicit consent is required before sending document content to Google Gemini.",
          },
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_REQUEST",
          message:
            "Target slide count must be between 3 and 20 and preferences must fit character limits.",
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
            "This document does not have extracted text yet. Complete extraction before generating a presentation outline.",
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
            "This PDF appears scanned/image-based. Run local OCR first before generating slides.",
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
          message: "This document has no readable extracted text to summarize.",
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
        { ok: false, error: { code: err.code, message: err.message } },
        { status: err.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AI_NOT_CONFIGURED",
          message:
            "Presentation outline generation requires GEMINI_API_KEY in .env.local.",
        },
      },
      { status: 503 }
    );
  }

  try {
    const result = await runPresentationOutline({
      record,
      extractedDocument,
      targetSlideCount: parsed.data.targetSlideCount,
      audience: parsed.data.audience,
      focus: parsed.data.focus,
      ownerId: LOCAL_DEV_OWNER_ID,
      provider,
      repository: documentRepository,
      maxInputChars,
    });

    return NextResponse.json({
      ok: true,
      documentId: record.id,
      ...result,
    });
  } catch (err) {
    if (err instanceof AiProviderError) {
      return NextResponse.json(
        { ok: false, error: { code: err.code, message: err.message } },
        { status: err.httpStatus }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AI_PROVIDER_ERROR",
          message:
            "An unexpected error occurred while generating the presentation outline.",
        },
      },
      { status: 502 }
    );
  }
}

