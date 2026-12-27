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
 * Retrieves saved AI analysis results from `.inquilla-data/analysis/<id>.json`
 * and honestly flags any entry as `stale: true` if the source file or extracted
 * text changed after that analysis was generated.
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
        error: {
          code: "NOT_FOUND",
          message: "Document not found.",
        },
      },
      { status: 404 }
    );
  }

  const [extractedDocument, analysisRecord] = await Promise.all([
    documentRepository.getExtractedDocument(id, LOCAL_DEV_OWNER_ID),
    documentRepository.getAnalysisRecord(id, LOCAL_DEV_OWNER_ID),
  ]);

  const currentSourceSha256 = extractedDocument
    ? computeSourceFingerprint(record, extractedDocument)
    : null;

  return NextResponse.json(
    {
      ok: true,
      documentId: record.id,
      currentSourceSha256,
      analyses: {
        summary: analysisRecord?.summary
          ? {
              ...analysisRecord.summary,
              stale: isProvenanceStale(
                analysisRecord.summary.provenance,
                currentSourceSha256
              ),
            }
          : null,
        keyFindings: analysisRecord?.keyFindings
          ? {
              ...analysisRecord.keyFindings,
              stale: isProvenanceStale(
                analysisRecord.keyFindings.provenance,
                currentSourceSha256
              ),
            }
          : null,
        researchGaps: analysisRecord?.researchGaps
          ? {
              ...analysisRecord.researchGaps,
              stale: isProvenanceStale(
                analysisRecord.researchGaps.provenance,
                currentSourceSha256
              ),
            }
          : null,
        resumeAnalysis: analysisRecord?.resumeAnalysis
          ? {
              ...analysisRecord.resumeAnalysis,
              stale: isProvenanceStale(
                analysisRecord.resumeAnalysis.provenance,
                currentSourceSha256
              ),
            }
          : null,
        presentationOutline: analysisRecord?.presentationOutline
          ? {
              ...analysisRecord.presentationOutline,
              stale: isProvenanceStale(
                analysisRecord.presentationOutline.provenance,
                currentSourceSha256
              ),
            }
          : null,
      },
      writingRevisions: (analysisRecord?.writingRevisions ?? []).map((rev) => ({
        ...rev,
        stale: rev.sourceSha256
          ? isProvenanceStale({ sourceSha256: rev.sourceSha256 }, currentSourceSha256)
          : false,
      })),
      updatedAt: analysisRecord?.updatedAt ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

