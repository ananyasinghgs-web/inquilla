import type {
  DocumentAnalysisRecord,
  DocumentQaHistory,
} from "@/lib/ai/schemas";
import type {
  DocumentErrorInfo,
  DocumentExtractionState,
  DocumentFormat,
  DocumentRecord,
  DocumentStatus,
  DocumentStudio,
  ExtractionSummaryDTO,
  NormalizedDocument,
} from "./types";

export interface CreateDocumentInput {
  ownerId: string;
  originalName: string;
  format: DocumentFormat;
  detectedMime: string;
  sizeBytes: number;
  studio: DocumentStudio;
  buffer: Buffer;
}

export interface UpdateExtractionInput {
  id: string;
  ownerId: string;
  status: DocumentStatus;
  extractionStatus: DocumentExtractionState;
  stageNote: string;
  extractionSummary?: ExtractionSummaryDTO;
  extractedDocument?: NormalizedDocument;
  error?: DocumentErrorInfo;
}

export interface ListDocumentsOptions {
  ownerId: string;
  studio?: DocumentStudio;
}

/**
 * Storage abstraction isolating upload persistence and extracted content storage
 * from routes and extractors.
 * Phase 3 dev uses `localDocumentRepository` (.inquilla-data/).
 * Later phases can swap in a Supabase (Postgres + Private Storage) adapter
 * implementing this exact interface without rewriting extractors.
 */
export interface DocumentRepository {
  saveUploadedDocument(input: CreateDocumentInput): Promise<DocumentRecord>;
  saveExtractionResult(input: UpdateExtractionInput): Promise<DocumentRecord | null>;
  savePreOcrSnapshotIfMissing(
    id: string,
    ownerId: string,
    existing: NormalizedDocument
  ): Promise<boolean>;
  getExtractedDocument(
    id: string,
    ownerId: string
  ): Promise<NormalizedDocument | null>;
  readOriginalFileBuffer(id: string, ownerId: string): Promise<Buffer | null>;
  saveAnalysisRecord(
    id: string,
    ownerId: string,
    record: DocumentAnalysisRecord
  ): Promise<boolean>;
  getAnalysisRecord(
    id: string,
    ownerId: string
  ): Promise<DocumentAnalysisRecord | null>;
  saveQaHistory(
    id: string,
    ownerId: string,
    history: DocumentQaHistory
  ): Promise<boolean>;
  getQaHistory(
    id: string,
    ownerId: string
  ): Promise<DocumentQaHistory | null>;
  clearQaHistory(id: string, ownerId: string): Promise<boolean>;
  listDocuments(options: ListDocumentsOptions): Promise<DocumentRecord[]>;
  getDocumentById(id: string, ownerId: string): Promise<DocumentRecord | null>;
  deleteDocument(id: string, ownerId: string): Promise<boolean>;
}
