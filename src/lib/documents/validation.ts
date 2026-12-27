import { fileTypeFromBuffer } from "file-type";
import { z } from "zod";
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_FORMATS_BY_STUDIO,
  EXPECTED_MIME_BY_FORMAT,
  LEGACY_FORMAT_HINTS,
  MAX_FILE_SIZE_BY_FORMAT,
  formatBytes,
} from "./constants";
import type {
  DocumentErrorInfo,
  DocumentFormat,
  DocumentStudio,
} from "./types";
import { inspectZipArchive, validateOoxmlEntries } from "./zipGuard";

export const studioSchema = z.enum([
  "resume",
  "report",
  "presentation",
  "research",
  "navigator",
  "library",
]);

export const documentIdSchema = z.string().uuid();

export interface ValidatedFilePayload {
  ok: true;
  sanitizedName: string;
  format: DocumentFormat;
  detectedMime: string;
  sizeBytes: number;
}

export interface RejectedFilePayload {
  ok: false;
  sanitizedName: string;
  error: DocumentErrorInfo;
}

/**
 * Strips path segments, control characters, null bytes, and caps length
 * so user filenames are safe for display and metadata records.
 */
export function sanitizeFilename(rawName: string): string {
  const withoutDirs = rawName.split(/[/\\]/).pop() ?? "";
  const cleaned = withoutDirs
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "untitled-document";
  }

  if (cleaned.length <= 180) return cleaned;
  const dotIdx = cleaned.lastIndexOf(".");
  if (dotIdx > 0 && cleaned.length - dotIdx <= 12) {
    const ext = cleaned.slice(dotIdx);
    return `${cleaned.slice(0, 180 - ext.length)}${ext}`;
  }
  return cleaned.slice(0, 180);
}

function getExtension(filename: string): string {
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === filename.length - 1) return "";
  return filename.slice(dotIdx + 1).toLowerCase();
}

/**
 * Verifies plain-text / markdown buffers contain valid UTF-8 and no binary payloads.
 */
function validateTextBuffer(
  buffer: Buffer,
  format: "txt" | "md"
): DocumentErrorInfo | null {
  if (buffer.includes(0x00)) {
    return {
      code: "INVALID_TEXT_ENCODING",
      message: `This file contains binary data and is not a valid .${format} text file.`,
    };
  }

  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return {
      code: "INVALID_TEXT_ENCODING",
      message: `This .${format} file is not valid UTF-8 text. Please re-save it using UTF-8 encoding.`,
    };
  }

  // Reject predominantly control-character payloads disguised as text
  let controlCount = 0;
  for (let i = 0; i < Math.min(decoded.length, 4096); i++) {
    const code = decoded.charCodeAt(i);
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
      controlCount++;
    }
  }
  if (controlCount > 0 && controlCount / Math.min(decoded.length, 4096) > 0.05) {
    return {
      code: "INVALID_TEXT_ENCODING",
      message: `This file contains unreadable control characters and does not appear to be valid .${format} text.`,
    };
  }

  if (decoded.trim().length === 0) {
    return {
      code: "EMPTY_FILE",
      message: `This .${format} file contains only whitespace and has no readable content.`,
    };
  }

  return null;
}

/**
 * Authoritative server-side file validation pipeline:
 * 1. Filename sanitization & non-empty check
 * 2. Extension allow-list & explicit legacy binary rejection (.doc / .ppt)
 * 3. Studio compatibility check
 * 4. Per-format size ceiling
 * 5. Magic-byte MIME verification via `file-type`
 * 6. Deep OOXML archive inspection for .docx/.pptx (zip-bomb + cross-label protection)
 * 7. Strict UTF-8 & non-binary check for .txt/.md
 */
export async function validateUploadedFile(params: {
  rawName: string;
  buffer: Buffer;
  claimedMime?: string;
  studio: DocumentStudio;
}): Promise<ValidatedFilePayload | RejectedFilePayload> {
  const sanitizedName = sanitizeFilename(params.rawName);
  const { buffer, studio } = params;

  if (!params.rawName || params.rawName.trim().length === 0) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "INVALID_FILENAME",
        message: "The uploaded file is missing a valid filename.",
      },
    };
  }

  const ext = getExtension(sanitizedName);
  if (!ext) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "UNSUPPORTED_FORMAT",
        message:
          "Files must include a supported extension (.pdf, .docx, .pptx, .txt, or .md).",
      },
    };
  }

  if (ext in LEGACY_FORMAT_HINTS) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "LEGACY_FORMAT",
        message: LEGACY_FORMAT_HINTS[ext],
      },
    };
  }

  const format = ALLOWED_EXTENSIONS[ext];
  if (!format) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "UNSUPPORTED_FORMAT",
        message: `Unsupported file type ".${ext}". Supported formats: PDF, DOCX, PPTX, TXT, and MD.`,
      },
    };
  }

  const allowedForStudio = ALLOWED_FORMATS_BY_STUDIO[studio];
  if (!allowedForStudio.includes(format)) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "STUDIO_FORMAT_MISMATCH",
        message: `${format.toUpperCase()} files are not accepted in this workspace. Accepted formats: ${allowedForStudio
          .map((f) => f.toUpperCase())
          .join(", ")}.`,
      },
    };
  }

  if (buffer.length === 0) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "EMPTY_FILE",
        message: "This file is empty (0 bytes) and cannot be uploaded.",
      },
    };
  }

  const maxSize = MAX_FILE_SIZE_BY_FORMAT[format];
  if (buffer.length > maxSize) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "FILE_TOO_LARGE",
        message: `File exceeds the ${formatBytes(maxSize)} limit for ${format.toUpperCase()} files (${formatBytes(buffer.length)}).`,
      },
    };
  }

  // Magic-byte inspection on actual file content
  const detected = await fileTypeFromBuffer(buffer);

  if (format === "pdf") {
    const headerAscii = buffer.subarray(0, Math.min(1024, buffer.length)).toString("ascii");
    const hasPdfMagic = headerAscii.includes("%PDF-");
    if (detected?.mime !== "application/pdf" || !hasPdfMagic) {
      return {
        ok: false,
        sanitizedName,
        error: {
          code: "TYPE_MISMATCH",
          message: detected
            ? `This file is labelled .pdf, but its contents appear to be ${detected.mime}.`
            : "This file is labelled .pdf, but it does not have a valid PDF file header.",
        },
      };
    }

    return {
      ok: true,
      sanitizedName,
      format,
      detectedMime: "application/pdf",
      sizeBytes: buffer.length,
    };
  }

  if (format === "docx" || format === "pptx") {
    const expectedMimes = EXPECTED_MIME_BY_FORMAT[format];
    const isZipContainer =
      detected?.mime === "application/zip" ||
      (detected?.mime !== undefined && expectedMimes.includes(detected.mime));

    if (!isZipContainer) {
      return {
        ok: false,
        sanitizedName,
        error: {
          code: "TYPE_MISMATCH",
          message: detected
            ? `This file is labelled .${format}, but its contents appear to be ${detected.mime}.`
            : `This file is labelled .${format}, but it is not a valid Office Open XML archive.`,
        },
      };
    }

    const zipCheck = inspectZipArchive(buffer);
    if (!zipCheck.ok && zipCheck.error) {
      return {
        ok: false,
        sanitizedName,
        error: zipCheck.error,
      };
    }

    const ooxmlError = validateOoxmlEntries(zipCheck.entries, format);
    if (ooxmlError) {
      return {
        ok: false,
        sanitizedName,
        error: ooxmlError,
      };
    }

    return {
      ok: true,
      sanitizedName,
      format,
      detectedMime: expectedMimes[0],
      sizeBytes: buffer.length,
    };
  }

  // Plain-text formats: .txt / .md
  if (detected) {
    return {
      ok: false,
      sanitizedName,
      error: {
        code: "TYPE_MISMATCH",
        message: `This file is labelled .${format}, but its contents appear to be a binary file (${detected.mime}).`,
      },
    };
  }

  const textError = validateTextBuffer(buffer, format);
  if (textError) {
    return {
      ok: false,
      sanitizedName,
      error: textError,
    };
  }

  return {
    ok: true,
    sanitizedName,
    format,
    detectedMime: format === "md" ? "text/markdown" : "text/plain",
    sizeBytes: buffer.length,
  };
}

