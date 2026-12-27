import { connection, NextResponse } from "next/server";
import { getAiConfig } from "@/lib/ai/config";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import { toPublicDocumentDTO } from "@/lib/documents/types";
import { studioSchema } from "@/lib/documents/validation";

export async function GET(request: Request) {
  await connection();
  const { searchParams } = new URL(request.url);
  const studioParam = searchParams.get("studio");
  const includeAiStatus = searchParams.get("includeAiStatus") === "true";

  let studioFilter;
  if (studioParam) {
    const parsed = studioSchema.safeParse(studioParam);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "INVALID_STUDIO",
            message: `Invalid studio query parameter "${studioParam}".`,
          },
        },
        { status: 400 }
      );
    }
    studioFilter = parsed.data;
  }

  const records = await documentRepository.listDocuments({
    ownerId: LOCAL_DEV_OWNER_ID,
    studio: studioFilter,
  });

  if (!includeAiStatus) {
    return NextResponse.json({
      ok: true,
      documents: records.map(toPublicDocumentDTO),
    });
  }

  const aiConfig = getAiConfig();
  const aiOverviewEntries = await Promise.all(
    records.map(async (rec) => {
      const [analysis, qa] = await Promise.all([
        documentRepository.getAnalysisRecord(rec.id, LOCAL_DEV_OWNER_ID),
        documentRepository.getQaHistory(rec.id, LOCAL_DEV_OWNER_ID),
      ]);
      const canRunAi =
        rec.status === "extracted" || rec.status === "partial";

      return [
        rec.id,
        {
          aiConfigured: aiConfig.configured,
          aiReady: aiConfig.configured && canRunAi,
          hasSummary: Boolean(analysis?.summary),
          hasKeyFindings: Boolean(analysis?.keyFindings),
          hasResearchGaps: Boolean(analysis?.researchGaps),
          hasResumeAnalysis: Boolean(analysis?.resumeAnalysis),
          hasPresentationOutline: Boolean(analysis?.presentationOutline),
          writingRevisionsCount: analysis?.writingRevisions?.length ?? 0,
          qaTurnsCount: qa?.turns?.length ?? 0,
          summarySnippet:
            analysis?.summary?.data.executiveSummary.slice(0, 220) ?? null,
          updatedAt:
            analysis?.updatedAt ?? qa?.updatedAt ?? null,
        },
      ] as const;
    })
  );

  return NextResponse.json(
    {
      ok: true,
      documents: records.map(toPublicDocumentDTO),
      aiOverviews: Object.fromEntries(aiOverviewEntries),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
