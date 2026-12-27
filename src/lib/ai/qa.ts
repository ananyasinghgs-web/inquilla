import { randomUUID } from "node:crypto";
import type { DocumentRepository } from "@/lib/documents/repository";
import type {
  DocumentRecord,
  NormalizedDocument,
} from "@/lib/documents/types";
import { computeSourceFingerprint } from "./analyzer";
import { buildDocumentContext } from "./contextBuilder";
import { buildQaPrompt, QA_META_DELIMITER } from "./prompts";
import { AiProviderError, type AiProvider } from "./provider";
import {
  qaStreamMetaSchema,
  verifyCitations,
  type DocumentQaHistory,
  type QaStreamMeta,
  type QaTurn,
} from "./schemas";

export type QaStreamEvent =
  | {
      event: "start";
      data: {
        documentId: string;
        model: string;
        sectionsIncluded: number;
        contextTruncated: boolean;
        ocrPagesIncluded: number[];
      };
    }
  | {
      event: "delta";
      data: { text: string };
    }
  | {
      event: "done";
      data: {
        turn: QaTurn;
        stale: false;
      };
    }
  | {
      event: "error";
      data: {
        code: string;
        message: string;
      };
    };

/**
 * Splits streamed text from the trailing `QA_META_DELIMITER` JSON block cleanly.
 * Designed to work safely even if the delimiter arrives split across chunk boundaries.
 */
export function parseQaMetaBlock(rawMeta: string): QaStreamMeta {
  const trimmed = rawMeta.trim();
  if (!trimmed) {
    return {
      answerStatus: "insufficient_evidence",
      citations: [],
      followUpSuggestions: [],
    };
  }

  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate);
    const validated = qaStreamMetaSchema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }
  } catch {
    // Fall through safely — never fabricate citations on invalid trailing metadata
  }

  return {
    answerStatus: "answered",
    citations: [],
    followUpSuggestions: [],
    ocrCaveat:
      "Structured citation metadata could not be verified for this response.",
  };
}

/**
 * Streams a grounded, document-scoped Q&A turn using SSE-friendly events.
 * - Uses query-ranked section context when a document exceeds `maxInputChars`.
 * - Passes ONLY this document's previous turns as follow-up context.
 * - Never fabricates answers or citations; verifies all citations strictly against the real AST.
 * - Persists completed turns into `.inquilla-data/qa/<documentId>.json`.
 * - Leaves original uploaded files, extracted JSON, and analysis records untouched.
 */
export async function* streamDocumentQa(params: {
  question: string;
  record: DocumentRecord;
  extractedDocument: NormalizedDocument;
  ownerId: string;
  provider: AiProvider;
  repository: DocumentRepository;
  maxInputChars: number;
  signal?: AbortSignal;
}): AsyncGenerator<QaStreamEvent> {
  const {
    question,
    record,
    extractedDocument,
    ownerId,
    provider,
    repository,
    maxInputChars,
    signal,
  } = params;

  if (!provider.generateTextStream) {
    yield {
      event: "error",
      data: {
        code: "AI_PROVIDER_ERROR",
        message: "The active AI provider does not support streaming responses.",
      },
    };
    return;
  }

  const existingHistory: DocumentQaHistory = (await repository.getQaHistory(
    record.id,
    ownerId
  )) ?? {
    documentId: record.id,
    ownerId,
    turns: [],
    updatedAt: new Date().toISOString(),
  };

  const ctx = buildDocumentContext(extractedDocument, {
    maxInputChars,
    query: question,
  });

  const { systemInstruction, userPrompt } = buildQaPrompt({
    question,
    ctx,
    history: existingHistory.turns,
  });

  const sourceSha256 = computeSourceFingerprint(record, extractedDocument);

  yield {
    event: "start",
    data: {
      documentId: record.id,
      model: provider.model,
      sectionsIncluded: ctx.includedSectionIds.length,
      contextTruncated: ctx.truncated,
      ocrPagesIncluded: ctx.ocrPagesIncluded,
    },
  };

  // Buffer just enough characters so a split delimiter is never flashed to the UI
  const DELIM = QA_META_DELIMITER;
  const tailGuardLen = DELIM.length - 1;

  let pendingBuffer = "";
  let emittedAnswer = "";
  let metaBuffer = "";
  let inMeta = false;

  try {
    const stream = provider.generateTextStream({
      systemInstruction,
      userPrompt,
      temperature: 0.15,
      signal,
    });

    for await (const chunk of stream) {
      if (signal?.aborted) {
        return;
      }

      if (inMeta) {
        metaBuffer += chunk;
        continue;
      }

      pendingBuffer += chunk;
      const delimIdx = pendingBuffer.indexOf(DELIM);

      if (delimIdx !== -1) {
        const beforeDelim = pendingBuffer.slice(0, delimIdx);
        if (beforeDelim.length > 0) {
          emittedAnswer += beforeDelim;
          yield { event: "delta", data: { text: beforeDelim } };
        }
        metaBuffer = pendingBuffer.slice(delimIdx + DELIM.length);
        pendingBuffer = "";
        inMeta = true;
      } else if (pendingBuffer.length > tailGuardLen) {
        const safeEnd = pendingBuffer.length - tailGuardLen;
        const emitChunk = pendingBuffer.slice(0, safeEnd);
        pendingBuffer = pendingBuffer.slice(safeEnd);
        if (emitChunk.length > 0) {
          emittedAnswer += emitChunk;
          yield { event: "delta", data: { text: emitChunk } };
        }
      }
    }

    if (signal?.aborted) {
      return;
    }

    // Flush any remaining non-meta tail bytes
    if (!inMeta && pendingBuffer.length > 0) {
      emittedAnswer += pendingBuffer;
      yield { event: "delta", data: { text: pendingBuffer } };
      pendingBuffer = "";
    }

    const finalAnswer = emittedAnswer.trim();
    if (!finalAnswer) {
      yield {
        event: "error",
        data: {
          code: "AI_BAD_RESPONSE",
          message: "The AI model returned an empty answer.",
        },
      };
      return;
    }

    const meta = parseQaMetaBlock(metaBuffer);
    const citationCheck = verifyCitations(meta.citations, extractedDocument);

    const turn: QaTurn = {
      id: randomUUID(),
      question: question.trim(),
      answer: finalAnswer,
      answerStatus: meta.answerStatus,
      citations:
        meta.answerStatus === "insufficient_evidence"
          ? []
          : citationCheck.verified,
      followUpSuggestions: meta.followUpSuggestions,
      ocrCaveat: meta.ocrCaveat,
      droppedCitationsCount: citationCheck.droppedCount,
      sourceSha256,
      provider: provider.providerName,
      model: provider.model,
      sectionsIncluded: ctx.includedSectionIds,
      contextTruncated: ctx.truncated,
      ocrPagesIncluded: ctx.ocrPagesIncluded,
      createdAt: new Date().toISOString(),
    };

    await repository.saveQaHistory(record.id, ownerId, {
      documentId: record.id,
      ownerId,
      turns: [...existingHistory.turns, turn],
      updatedAt: turn.createdAt,
    });

    yield {
      event: "done",
      data: {
        turn,
        stale: false,
      },
    };
  } catch (err) {
    if (signal?.aborted) return;

    if (err instanceof AiProviderError) {
      yield {
        event: "error",
        data: {
          code: err.code,
          message: err.message,
        },
      };
      return;
    }

    yield {
      event: "error",
      data: {
        code: "AI_PROVIDER_ERROR",
        message: "An unexpected error occurred while generating the answer.",
      },
    };
  }
}

