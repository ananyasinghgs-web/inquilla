import { connection, NextResponse } from "next/server";
import {
  computeSourceFingerprint,
  isProvenanceStale,
} from "@/lib/ai/analyzer";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Retrieves saved document-scoped Q&A history from `.inquilla-data/qa/<id>.json`
 * with per-turn staleness detection.
 */
export async function GET(_request: Request, context: RouteContext) {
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

  const [extractedDocument, history] = await Promise.all([
    documentRepository.getExtractedDocument(id, LOCAL_DEV_OWNER_ID),
    documentRepository.getQaHistory(id, LOCAL_DEV_OWNER_ID),
  ]);

  const currentSourceSha256 = extractedDocument
    ? computeSourceFingerprint(record, extractedDocument)
    : null;

  const turns = (history?.turns ?? []).map((turn) => ({
    ...turn,
    stale: isProvenanceStale(
      { sourceSha256: turn.sourceSha256 },
      currentSourceSha256
    ),
  }));

  return NextResponse.json(
    {
      ok: true,
      documentId: record.id,
      turns,
      updatedAt: history?.updatedAt ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Clears saved Q&A conversation history for this document only.
 * Never touches original files, extracted JSON, or analysis records.
 */
export async function DELETE(_request: Request, context: RouteContext) {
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

  const cleared = await documentRepository.clearQaHistory(
    id,
    LOCAL_DEV_OWNER_ID
  );
  if (!cleared) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NOT_FOUND", message: "Document not found." },
      },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true, id });
}

