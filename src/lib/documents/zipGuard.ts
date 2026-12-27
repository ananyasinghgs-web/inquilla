import {
  MAX_ZIP_COMPRESSION_RATIO,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_UNCOMPRESSED_BYTES,
  ZIP_RATIO_CHECK_MIN_BYTES,
} from "./constants";
import type { DocumentErrorInfo } from "./types";

const EOCD_SIGNATURE = 0x06054b50;
const CD_HEADER_SIGNATURE = 0x02014b50;
const EOCD_MIN_LENGTH = 22;
const EOCD_MAX_COMMENT = 65535;

export interface ZipInspectionResult {
  ok: boolean;
  entries: string[];
  totalUncompressedBytes: number;
  error?: DocumentErrorInfo;
}

function hasPathTraversal(entryName: string): boolean {
  if (
    entryName.startsWith("/") ||
    entryName.startsWith("\\") ||
    /^[a-zA-Z]:/.test(entryName)
  ) {
    return true;
  }
  const normalized = entryName.replace(/\\/g, "/");
  return normalized.split("/").some((segment) => segment === "..");
}

/**
 * Pure-Node ZIP Central Directory inspector used to validate OOXML files
 * (.docx / .pptx) and guard against zip bombs, cross-labelled archives,
 * truncated files, and path traversal entries without extracting anything.
 */
export function inspectZipArchive(buffer: Buffer): ZipInspectionResult {
  if (buffer.length < EOCD_MIN_LENGTH) {
    return {
      ok: false,
      entries: [],
      totalUncompressedBytes: 0,
      error: {
        code: "CORRUPTED_ARCHIVE",
        message: "This Office document is truncated or corrupted and cannot be read.",
      },
    };
  }

  // Locate End of Central Directory record scanning backward
  const minOffset = Math.max(0, buffer.length - EOCD_MIN_LENGTH - EOCD_MAX_COMMENT);
  let eocdOffset = -1;
  for (let i = buffer.length - EOCD_MIN_LENGTH; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    return {
      ok: false,
      entries: [],
      totalUncompressedBytes: 0,
      error: {
        code: "CORRUPTED_ARCHIVE",
        message: "This file does not contain a valid Office Open XML archive structure.",
      },
    };
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0 || cdOffset + cdSize > buffer.length) {
    return {
      ok: false,
      entries: [],
      totalUncompressedBytes: 0,
      error: {
        code: "CORRUPTED_ARCHIVE",
        message: "This Office archive has an invalid directory header.",
      },
    };
  }

  if (totalEntries > MAX_ZIP_ENTRIES) {
    return {
      ok: false,
      entries: [],
      totalUncompressedBytes: 0,
      error: {
        code: "ARCHIVE_SAFETY_LIMIT",
        message: `Archive exceeds the maximum permitted entry count (${MAX_ZIP_ENTRIES}).`,
      },
    };
  }

  const entries: string[] = [];
  let cursor = cdOffset;
  let totalUncompressedBytes = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > buffer.length) {
      return {
        ok: false,
        entries: [],
        totalUncompressedBytes: 0,
        error: {
          code: "CORRUPTED_ARCHIVE",
          message: "Office archive central directory is truncated.",
        },
      };
    }

    if (buffer.readUInt32LE(cursor) !== CD_HEADER_SIGNATURE) {
      return {
        ok: false,
        entries: [],
        totalUncompressedBytes: 0,
        error: {
          code: "CORRUPTED_ARCHIVE",
          message: "Office archive contains an invalid entry signature.",
        },
      };
    }

    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);

    const nameEnd = cursor + 46 + fileNameLen;
    if (nameEnd > buffer.length) {
      return {
        ok: false,
        entries: [],
        totalUncompressedBytes: 0,
        error: {
          code: "CORRUPTED_ARCHIVE",
          message: "Office archive entry metadata is truncated.",
        },
      };
    }

    const entryName = buffer.subarray(cursor + 46, nameEnd).toString("utf8");
    if (hasPathTraversal(entryName)) {
      return {
        ok: false,
        entries: [],
        totalUncompressedBytes: 0,
        error: {
          code: "ARCHIVE_SAFETY_LIMIT",
          message: "Archive contains unsafe file paths and was rejected.",
        },
      };
    }

    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      return {
        ok: false,
        entries: [],
        totalUncompressedBytes,
        error: {
          code: "ARCHIVE_SAFETY_LIMIT",
          message: "Expanded archive size exceeds the 100 MB safety limit.",
        },
      };
    }

    if (
      uncompressedSize >= ZIP_RATIO_CHECK_MIN_BYTES &&
      uncompressedSize / Math.max(compressedSize, 1) > MAX_ZIP_COMPRESSION_RATIO
    ) {
      return {
        ok: false,
        entries: [],
        totalUncompressedBytes,
        error: {
          code: "ARCHIVE_SAFETY_LIMIT",
          message: "Archive compression ratio exceeds safe limits and was rejected.",
        },
      };
    }

    entries.push(entryName);
    cursor = nameEnd + extraLen + commentLen;
  }

  return {
    ok: true,
    entries,
    totalUncompressedBytes,
  };
}

export function validateOoxmlEntries(
  entries: string[],
  expected: "docx" | "pptx"
): DocumentErrorInfo | null {
  const entrySet = new Set(entries);

  if (!entrySet.has("[Content_Types].xml")) {
    return {
      code: "TYPE_MISMATCH",
      message: `This archive is not a valid .${expected} Office document (missing [Content_Types].xml).`,
    };
  }

  if (expected === "docx") {
    if (entrySet.has("ppt/presentation.xml")) {
      return {
        code: "TYPE_MISMATCH",
        message:
          "This file appears to be a PowerPoint presentation (.pptx), not a Word document (.docx).",
      };
    }
    if (!entrySet.has("word/document.xml")) {
      return {
        code: "TYPE_MISMATCH",
        message:
          "This file is a ZIP archive, not a valid Word (.docx) document.",
      };
    }
  }

  if (expected === "pptx") {
    if (entrySet.has("word/document.xml")) {
      return {
        code: "TYPE_MISMATCH",
        message:
          "This file appears to be a Word document (.docx), not a PowerPoint presentation (.pptx).",
      };
    }
    if (!entrySet.has("ppt/presentation.xml")) {
      return {
        code: "TYPE_MISMATCH",
        message:
          "This file is a ZIP archive, not a valid PowerPoint (.pptx) presentation.",
      };
    }
  }

  return null;
}

