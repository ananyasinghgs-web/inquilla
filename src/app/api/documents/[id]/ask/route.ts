import { connection, NextResponse } from "next/server";
import { getAiConfig } from "@/lib/ai/config";
import { AiProviderError, createAiProvider } from "@/lib/ai/provider";
import { streamDocumentQa } from "@/lib/ai/qa";
import { askRequestSchema } from "@/lib/ai/schemas";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Grounded streaming Q&A endpoint using Server-Sent Events (Stage 3.5c).
 * Validates UUID, explicit consent, question length, extraction readiness,
 * and API configuration before opening the SSE stream.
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

  const parsed = askRequestSchema.safeParse(body);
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
          code: "INVALID_QUESTION",
          message: "Question must be between 2 and 2,000 characters.",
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
            "This document does not have extracted text yet. Complete extraction before asking questions.",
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
            "This PDF appears scanned/image-based with insufficient readable text. Run local OCR first before asking questions.",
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
          message: "This document has no readable extracted text to query.",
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
            "AI Q&A is not configured. Add GEMINI_API_KEY in .env.local.",
        },
      },
      { status: 503 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (request.signal.aborted) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Stream already closed by client
        }
      };

      try {
        const events = streamDocumentQa({
          question: parsed.data.question,
          record,
          extractedDocument,
          ownerId: LOCAL_DEV_OWNER_ID,
          provider,
          repository: documentRepository,
          maxInputChars,
          signal: request.signal,
        });

        for await (const ev of events) {
          send(ev.event, ev.data);
        }
      } catch {
        send("error", {
          code: "AI_PROVIDER_ERROR",
          message: "Streaming response ended unexpectedly.",
        });
      } finally {
        try {
          controller.close();
        } catch {
          // Ignore double-close
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

