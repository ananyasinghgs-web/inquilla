import { NextResponse } from "next/server";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { toPublicDocumentDTO } from "@/lib/documents/types";
import { documentIdSchema } from "@/lib/documents/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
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
        error: {
          code: "NOT_FOUND",
          message: "Document not found.",
        },
      },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const includeContent = searchParams.get("includeContent") === "true";

  if (includeContent) {
    const extractedContent = await documentRepository.getExtractedDocument(
      id,
      LOCAL_DEV_OWNER_ID
    );
    return NextResponse.json({
      ok: true,
      document: toPublicDocumentDTO(record),
      extractedContent,
    });
  }

  return NextResponse.json({
    ok: true,
    document: toPublicDocumentDTO(record),
  });
}

export async function DELETE(_request: Request, context: RouteContext) {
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

  const deleted = await documentRepository.deleteDocument(
    id,
    LOCAL_DEV_OWNER_ID
  );
  if (!deleted) {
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

  return NextResponse.json({ ok: true, id });
}
