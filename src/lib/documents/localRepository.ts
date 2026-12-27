import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  DocumentAnalysisRecord,
  DocumentQaHistory,
} from "@/lib/ai/schemas";
import type {
  CreateDocumentInput,
  DocumentRepository,
  ListDocumentsOptions,
  UpdateExtractionInput,
} from "./repository";
import { documentIdSchema } from "./validation";
import type { DocumentRecord, NormalizedDocument } from "./types";

/**
 * Local development owner ID used strictly until real authentication is introduced.
 */
export const LOCAL_DEV_OWNER_ID = "local-dev-user";

const DATA_ROOT = path.resolve(process.cwd(), ".inquilla-data");
const FILES_DIR = path.join(DATA_ROOT, "files");
const METADATA_DIR = path.join(DATA_ROOT, "metadata");
const EXTRACTED_DIR = path.join(DATA_ROOT, "extracted");
const ANALYSIS_DIR = path.join(DATA_ROOT, "analysis");
const QA_DIR = path.join(DATA_ROOT, "qa");

async function ensureStorageDirs(): Promise<void> {
  await mkdir(FILES_DIR, { recursive: true });
  await mkdir(METADATA_DIR, { recursive: true });
  await mkdir(EXTRACTED_DIR, { recursive: true });
  await mkdir(ANALYSIS_DIR, { recursive: true });
  await mkdir(QA_DIR, { recursive: true });
}

function getMetadataPath(id: string): string {
  const safeId = documentIdSchema.parse(id);
  const resolved = path.resolve(METADATA_DIR, `${safeId}.json`);
  if (!resolved.startsWith(METADATA_DIR + path.sep)) {
    throw new Error("Invalid metadata path");
  }
  return resolved;
}

function getExtractedPath(id: string): string {
  const safeId = documentIdSchema.parse(id);
  const resolved = path.resolve(EXTRACTED_DIR, `${safeId}.json`);
  if (!resolved.startsWith(EXTRACTED_DIR + path.sep)) {
    throw new Error("Invalid extracted content path");
  }
  return resolved;
}

function getPreOcrSnapshotPath(id: string): string {
  const safeId = documentIdSchema.parse(id);
  const resolved = path.resolve(EXTRACTED_DIR, `${safeId}.pre-ocr.json`);
  if (!resolved.startsWith(EXTRACTED_DIR + path.sep)) {
    throw new Error("Invalid pre-OCR snapshot path");
  }
  return resolved;
}

function getAnalysisPath(id: string): string {
  const safeId = documentIdSchema.parse(id);
  const resolved = path.resolve(ANALYSIS_DIR, `${safeId}.json`);
  if (!resolved.startsWith(ANALYSIS_DIR + path.sep)) {
    throw new Error("Invalid analysis storage path");
  }
  return resolved;
}

function getQaPath(id: string): string {
  const safeId = documentIdSchema.parse(id);
  const resolved = path.resolve(QA_DIR, `${safeId}.json`);
  if (!resolved.startsWith(QA_DIR + path.sep)) {
    throw new Error("Invalid Q&A storage path");
  }
  return resolved;
}

function getStoredFilePath(storedFileName: string): string {
  const baseName = path.basename(storedFileName);
  const resolved = path.resolve(FILES_DIR, baseName);
  if (!resolved.startsWith(FILES_DIR + path.sep)) {
    throw new Error("Invalid storage file path");
  }
  return resolved;
}

async function writeJsonAtomic(targetPath: string, data: unknown): Promise<void> {
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  try {
    await rename(tempPath, targetPath);
  } catch (err) {
    await rm(tempPath, { force: true });
    throw err;
  }
}

/**
 * Local filesystem implementation of `DocumentRepository`.
 * Stores:
 * - Raw validated files: `.inquilla-data/files/<uuid>.<ext>`
 * - Metadata records: `.inquilla-data/metadata/<uuid>.json`
 * - Extracted normalized JSON: `.inquilla-data/extracted/<uuid>.json`
 * Strictly outside `public/` and never served directly.
 */
export class LocalDocumentRepository implements DocumentRepository {
  async saveUploadedDocument(input: CreateDocumentInput): Promise<DocumentRecord> {
    await ensureStorageDirs();

    const id = randomUUID();
    const storedFileName = `${id}.${input.format}`;
    const filePath = getStoredFilePath(storedFileName);
    const metaPath = getMetadataPath(id);
    const now = new Date().toISOString();
    const sha256 = createHash("sha256").update(input.buffer).digest("hex");

    const record: DocumentRecord = {
      id,
      ownerId: input.ownerId,
      originalName: input.originalName,
      storedFileName,
      format: input.format,
      detectedMime: input.detectedMime,
      sizeBytes: input.sizeBytes,
      sha256,
      studio: input.studio,
      status: "uploaded",
      stageNote: "Validated and stored securely. Content extraction queued.",
      isSample: false,
      createdAt: now,
      updatedAt: now,
      extractionStatus: "pending",
      analysisStatus: "pending_stage_3_5",
    };

    await writeFile(filePath, input.buffer, { flag: "wx" });
    try {
      await writeJsonAtomic(metaPath, record);
    } catch (err) {
      await rm(filePath, { force: true });
      throw err;
    }

    return record;
  }

  async saveExtractionResult(
    input: UpdateExtractionInput
  ): Promise<DocumentRecord | null> {
    const existing = await this.getDocumentById(input.id, input.ownerId);
    if (!existing) return null;

    if (input.extractedDocument) {
      await writeJsonAtomic(
        getExtractedPath(input.id),
        input.extractedDocument
      );
    }

    const updated: DocumentRecord = {
      ...existing,
      status: input.status,
      extractionStatus: input.extractionStatus,
      stageNote: input.stageNote,
      extractionSummary: input.extractionSummary ?? existing.extractionSummary,
      error: input.error,
      updatedAt: new Date().toISOString(),
    };

    await writeJsonAtomic(getMetadataPath(input.id), updated);
    return updated;
  }

  async savePreOcrSnapshotIfMissing(
    id: string,
    ownerId: string,
    existingDoc: NormalizedDocument
  ): Promise<boolean> {
    const record = await this.getDocumentById(id, ownerId);
    if (!record) return false;

    const snapshotPath = getPreOcrSnapshotPath(id);
    try {
      await readFile(snapshotPath, "utf8");
      return true; // Snapshot already preserved
    } catch {
      await writeJsonAtomic(snapshotPath, existingDoc);
      return true;
    }
  }

  async getExtractedDocument(
    id: string,
    ownerId: string
  ): Promise<NormalizedDocument | null> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return null;

    try {
      const raw = await readFile(getExtractedPath(id), "utf8");
      return JSON.parse(raw) as NormalizedDocument;
    } catch {
      return null;
    }
  }

  async readOriginalFileBuffer(
    id: string,
    ownerId: string
  ): Promise<Buffer | null> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return null;

    try {
      return await readFile(getStoredFilePath(existing.storedFileName));
    } catch {
      return null;
    }
  }

  /**
   * Persists AI analysis separately under `.inquilla-data/analysis/<id>.json`.
   * Never modifies original uploaded files or extracted JSON.
   */
  async saveAnalysisRecord(
    id: string,
    ownerId: string,
    record: DocumentAnalysisRecord
  ): Promise<boolean> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return false;
    await ensureStorageDirs();
    await writeJsonAtomic(getAnalysisPath(id), {
      ...record,
      documentId: id,
      ownerId,
      updatedAt: new Date().toISOString(),
    });
    return true;
  }

  async getAnalysisRecord(
    id: string,
    ownerId: string
  ): Promise<DocumentAnalysisRecord | null> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return null;
    try {
      const raw = await readFile(getAnalysisPath(id), "utf8");
      const parsed = JSON.parse(raw) as DocumentAnalysisRecord;
      if (parsed.ownerId !== ownerId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Persists document-scoped Q&A conversation history under `.inquilla-data/qa/<id>.json`.
   * Never modifies original uploaded files, extracted JSON, or analysis records.
   */
  async saveQaHistory(
    id: string,
    ownerId: string,
    history: DocumentQaHistory
  ): Promise<boolean> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return false;
    await ensureStorageDirs();
    await writeJsonAtomic(getQaPath(id), {
      ...history,
      documentId: id,
      ownerId,
      updatedAt: new Date().toISOString(),
    });
    return true;
  }

  async getQaHistory(
    id: string,
    ownerId: string
  ): Promise<DocumentQaHistory | null> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return null;
    try {
      const raw = await readFile(getQaPath(id), "utf8");
      const parsed = JSON.parse(raw) as DocumentQaHistory;
      if (parsed.ownerId !== ownerId || parsed.documentId !== id) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async clearQaHistory(id: string, ownerId: string): Promise<boolean> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return false;
    await rm(getQaPath(id), { force: true });
    return true;
  }

  async listDocuments(options: ListDocumentsOptions): Promise<DocumentRecord[]> {
    await ensureStorageDirs();
    const entries = await readdir(METADATA_DIR);
    const records: DocumentRecord[] = [];

    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      try {
        const raw = await readFile(path.join(METADATA_DIR, entry), "utf8");
        const parsed = JSON.parse(raw) as DocumentRecord;
        if (parsed.ownerId !== options.ownerId) continue;
        if (options.studio && parsed.studio !== options.studio) continue;
        records.push(parsed);
      } catch {
        // Skip unreadable metadata entry rather than breaking the entire list
      }
    }

    return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getDocumentById(
    id: string,
    ownerId: string
  ): Promise<DocumentRecord | null> {
    if (!documentIdSchema.safeParse(id).success) return null;
    await ensureStorageDirs();

    try {
      const raw = await readFile(getMetadataPath(id), "utf8");
      const record = JSON.parse(raw) as DocumentRecord;
      if (record.ownerId !== ownerId) return null;
      return record;
    } catch {
      return null;
    }
  }

  async deleteDocument(id: string, ownerId: string): Promise<boolean> {
    const existing = await this.getDocumentById(id, ownerId);
    if (!existing) return false;

    await rm(getStoredFilePath(existing.storedFileName), { force: true });
    await rm(getExtractedPath(existing.id), { force: true });
    await rm(getPreOcrSnapshotPath(existing.id), { force: true });
    await rm(getAnalysisPath(existing.id), { force: true });
    await rm(getQaPath(existing.id), { force: true });
    await rm(getMetadataPath(existing.id), { force: true });
    return true;
  }
}

export const documentRepository: DocumentRepository =
  new LocalDocumentRepository();
