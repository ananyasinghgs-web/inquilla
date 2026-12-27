import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { getAiConfig } from "@/lib/ai/config";
import { AiProviderError, createAiProvider } from "@/lib/ai/provider";
import { writingImproveRequestSchema } from "@/lib/ai/schemas";
import {
  markWritingRevisionApplied,
  runWritingImprovement,
} from "@/lib/ai/stage35d";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const applyRevisionSchema = z.object({
  revisionId: z.string().uuid(),
});

/**
 * Grounded AI Writing Improvement endpoint (Stage 3.5d).
 * Saves generated revisions separately inside `.inquilla-data/analysis/<id>.json`.
 * Never modifies original uploaded files or extracted JSON.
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

  const parsed = writingImproveRequestSchema.safeParse(body);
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
              "Explicit consent is required before sending text and document context to Google Gemini.",
          },
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_WRITING_REQUEST",
          message:
            "Provide text between 5 and 8,000 characters and a valid improvement action.",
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
            "Writing improvement requires GEMINI_API_KEY in .env.local.",
        },
      },
      { status: 503 }
    );
  }

  try {
    const result = await runWritingImprovement({
      text: parsed.data.text,
      action: parsed.data.action,
      contextHint: parsed.data.contextHint,
      includeAlternatives: parsed.data.includeAlternatives,
      record,
      extractedDocument:
        extractedDocument &&
        extractedDocument.extractionStatus !== "failed" &&
        extractedDocument.extractedText.trim().length > 0
          ? extractedDocument
          : null,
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
            "An unexpected error occurred while improving the text. Please try again.",
        },
      },
      { status: 502 }
    );
  }
}

/**
 * Records explicit user approval/apply timestamp for a saved revision
 * without overwriting the original uploaded file.
 */
export async function PATCH(request: Request, context: RouteContext) {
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
        error: { code: "INVALID_REQUEST", message: "Invalid JSON body." },
      },
      { status: 400 }
    );
  }

  const parsed = applyRevisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_REVISION_ID",
          message: "Revision ID must be a valid UUID.",
        },
      },
      { status: 400 }
    );
  }

  const updated = await markWritingRevisionApplied({
    documentId: id,
    revisionId: parsed.data.revisionId,
    ownerId: LOCAL_DEV_OWNER_ID,
    repository: documentRepository,
  });

  if (!updated) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NOT_FOUND", message: "Saved revision not found." },
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, revision: updated });
}

