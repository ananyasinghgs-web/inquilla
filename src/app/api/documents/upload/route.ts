import { NextResponse } from "next/server";
import {
  MAX_FILES_PER_REQUEST,
  MAX_TOTAL_REQUEST_BYTES,
  formatBytes,
} from "@/lib/documents/constants";
import { extractDocumentContent } from "@/lib/documents/extractors";
import { buildExtractionSummary } from "@/lib/documents/extractors/helpers";
import {
  documentRepository,
  LOCAL_DEV_OWNER_ID,
} from "@/lib/documents/localRepository";
import {
  toPublicDocumentDTO,
  type UploadApiResponse,
  type UploadResultItem,
} from "@/lib/documents/types";
import {
  sanitizeFilename,
  studioSchema,
  validateUploadedFile,
} from "@/lib/documents/validation";

export async function POST(request: Request) {
  // Enforce aggregate request size ceiling before parsing form data
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_TOTAL_REQUEST_BYTES) {
      const payload: UploadApiResponse = {
        ok: false,
        uploadedCount: 0,
        failedCount: 0,
        results: [],
        error: {
          code: "REQUEST_TOO_LARGE",
          message: `Upload request exceeds the ${formatBytes(MAX_TOTAL_REQUEST_BYTES)} total request limit.`,
        },
      };
      return NextResponse.json(payload, { status: 413 });
    }
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    const payload: UploadApiResponse = {
      ok: false,
      uploadedCount: 0,
      failedCount: 0,
      results: [],
      error: {
        code: "NO_FILES",
        message: "Expected multipart/form-data containing one or more files.",
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  const rawStudio = String(formData.get("studio") ?? "library");
  const parsedStudio = studioSchema.safeParse(rawStudio);
  if (!parsedStudio.success) {
    const payload: UploadApiResponse = {
      ok: false,
      uploadedCount: 0,
      failedCount: 0,
      results: [],
      error: {
        code: "INVALID_STUDIO",
        message: `Invalid workspace identifier "${rawStudio}".`,
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  const studio = parsedStudio.data;
  const rawEntries = formData.getAll("files");
  const files = rawEntries.filter(
    (entry): entry is File => entry instanceof File
  );

  if (files.length === 0) {
    const payload: UploadApiResponse = {
      ok: false,
      uploadedCount: 0,
      failedCount: 0,
      results: [],
      error: {
        code: "NO_FILES",
        message: "No files were attached to the upload request.",
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  if (files.length > MAX_FILES_PER_REQUEST) {
    const payload: UploadApiResponse = {
      ok: false,
      uploadedCount: 0,
      failedCount: files.length,
      results: [],
      error: {
        code: "TOO_MANY_FILES",
        message: `You can upload at most ${MAX_FILES_PER_REQUEST} files per request.`,
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  const totalDeclaredBytes = files.reduce((sum, f) => sum + f.size, 0);
  if (totalDeclaredBytes > MAX_TOTAL_REQUEST_BYTES) {
    const payload: UploadApiResponse = {
      ok: false,
      uploadedCount: 0,
      failedCount: files.length,
      results: [],
      error: {
        code: "REQUEST_TOO_LARGE",
        message: `Combined file size (${formatBytes(totalDeclaredBytes)}) exceeds the ${formatBytes(MAX_TOTAL_REQUEST_BYTES)} request limit.`,
      },
    };
    return NextResponse.json(payload, { status: 413 });
  }

  const results: UploadResultItem[] = [];
  let uploadedCount = 0;
  let failedCount = 0;

  for (const file of files) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = await validateUploadedFile({
      rawName: file.name,
      buffer,
      claimedMime: file.type,
      studio,
    });

    if (!validation.ok) {
      failedCount++;
      results.push({
        originalName: validation.sanitizedName,
        ok: false,
        error: validation.error,
      });
      continue;
    }

    try {
      const saved = await documentRepository.saveUploadedDocument({
        ownerId: LOCAL_DEV_OWNER_ID,
        originalName: validation.sanitizedName,
        format: validation.format,
        detectedMime: validation.detectedMime,
        sizeBytes: validation.sizeBytes,
        studio,
        buffer,
      });

      // Run Stage 3.2 server-side content extraction immediately after validation
      const extracted = await extractDocumentContent({
        documentId: saved.id,
        fileName: saved.originalName,
        format: saved.format,
        buffer,
      });

      const summary = buildExtractionSummary(extracted);
      const stageNote =
        extracted.extractionStatus === "extracted"
          ? "Content extracted and structured on server. AI analysis is deferred to Stage 3.5."
          : extracted.extractionStatus === "needs_ocr"
            ? "PDF appears scanned/image-based. OCR has not been run yet."
            : extracted.extractionStatus === "partial"
              ? "Partial extraction completed. Review warnings for pages or slides with low text."
              : extracted.error?.message ?? "Content extraction failed.";

      const updated = await documentRepository.saveExtractionResult({
        id: saved.id,
        ownerId: LOCAL_DEV_OWNER_ID,
        status: extracted.extractionStatus,
        extractionStatus: extracted.extractionStatus,
        stageNote,
        extractionSummary: summary,
        extractedDocument: extracted,
        error: extracted.error,
      });

      const finalRecord = updated ?? saved;
      if (extracted.extractionStatus === "failed") {
        // Upload succeeded and is persisted with failed extraction status so user gets honest feedback
        uploadedCount++;
        results.push({
          originalName: finalRecord.originalName,
          ok: true,
          document: toPublicDocumentDTO(finalRecord),
          error: extracted.error,
        });
      } else {
        uploadedCount++;
        results.push({
          originalName: finalRecord.originalName,
          ok: true,
          document: toPublicDocumentDTO(finalRecord),
        });
      }
    } catch {
      failedCount++;
      results.push({
        originalName: sanitizeFilename(file.name),
        ok: false,
        error: {
          code: "STORAGE_ERROR",
          message: "Failed to save this document in local server storage.",
        },
      });
    }
  }

  const responsePayload: UploadApiResponse = {
    ok: uploadedCount > 0 && failedCount === 0,
    uploadedCount,
    failedCount,
    results,
  };

  if (uploadedCount > 0 && failedCount === 0) {
    return NextResponse.json(responsePayload, { status: 201 });
  }
  if (uploadedCount > 0 && failedCount > 0) {
    return NextResponse.json(responsePayload, { status: 207 });
  }

  // All files failed validation: choose an appropriate HTTP status code
  const firstCode = results[0]?.error?.code;
  const status =
    firstCode === "FILE_TOO_LARGE"
      ? 413
      : firstCode === "UNSUPPORTED_FORMAT" ||
          firstCode === "LEGACY_FORMAT" ||
          firstCode === "TYPE_MISMATCH"
        ? 415
        : 400;

  return NextResponse.json(responsePayload, { status });
}
