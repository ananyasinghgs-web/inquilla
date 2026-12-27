import { GoogleGenAI } from "@google/genai";
import type { z } from "zod";
import { AI_REQUEST_TIMEOUT_MS, getAiConfig, type AiServerConfig } from "./config";

export type AiErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_INVALID_KEY"
  | "AI_MODEL_NOT_FOUND"
  | "AI_UNAVAILABLE"
  | "AI_RATE_LIMITED"
  | "AI_TIMEOUT"
  | "AI_BAD_RESPONSE"
  | "AI_SCHEMA_VALIDATION_FAILED"
  | "AI_PROVIDER_ERROR";

export class AiProviderError extends Error {
  readonly code: AiErrorCode;
  readonly httpStatus: number;

  constructor(code: AiErrorCode, message: string, httpStatus = 502) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface StructuredGenerationRequest<T> {
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface StructuredGenerationResult<T> {
  data: T;
  provider: "gemini";
  model: string;
  rawTextLength: number;
}

export interface TextStreamRequest {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

/**
 * Provider-agnostic AI interface so OpenAI or Anthropic can be plugged in later
 * without rewriting API routes, prompts, or UI components.
 */
export interface AiProvider {
  readonly providerName: "gemini";
  readonly model: string;
  generateStructured<T>(
    req: StructuredGenerationRequest<T>
  ): Promise<StructuredGenerationResult<T>>;
  generateTextStream?(req: TextStreamRequest): AsyncIterable<string>;
}

function sanitizeErrorMessage(raw: string, apiKey?: string): string {
  let out = raw;
  if (apiKey) out = out.replaceAll(apiKey, "[REDACTED]");
  out = out.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED]");
  return out;
}

function classifyProviderError(
  err: unknown,
  context?: { model?: string; apiKey?: string }
): AiProviderError {
  if (err instanceof AiProviderError) return err;

  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  const rawMessage =
    err instanceof Error ? err.message : "Unexpected AI provider error.";
  const safeMessage = sanitizeErrorMessage(rawMessage, context?.apiKey);
  const lower = safeMessage.toLowerCase();

  // Extract concise message from Gemini JSON error body if present
  let providerDetail = "";
  try {
    const jsonStart = safeMessage.indexOf("{");
    if (jsonStart >= 0) {
      const parsed = JSON.parse(safeMessage.slice(jsonStart)) as {
        error?: { message?: string; status?: string };
      };
      if (parsed?.error?.message) {
        providerDetail = parsed.error.message.slice(0, 260);
      }
    }
  } catch {
    providerDetail = "";
  }

  console.error(
    `[Inquilla AI] Provider error (model=${context?.model ?? "unknown"}, status=${status ?? "n/a"}):`,
    providerDetail || safeMessage.slice(0, 300)
  );

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission denied")
  ) {
    return new AiProviderError(
      "AI_INVALID_KEY",
      "The configured GEMINI_API_KEY was rejected by the Gemini API. Please check your key in .env.local.",
      401
    );
  }

  if (
    status === 404 ||
    lower.includes("not_found") ||
    lower.includes("no longer available") ||
    lower.includes("model not found")
  ) {
    return new AiProviderError(
      "AI_MODEL_NOT_FOUND",
      providerDetail ||
        `The configured Gemini model "${context?.model ?? "unknown"}" is unavailable. Set INQUILLA_AI_MODEL=gemini-3.5-flash-lite in .env.local.`,
      404
    );
  }

  if (
    status === 429 ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted")
  ) {
    return new AiProviderError(
      "AI_RATE_LIMITED",
      "Gemini API rate limit or quota exceeded. Please wait briefly and try again.",
      429
    );
  }

  if (
    status === 503 ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded")
  ) {
    return new AiProviderError(
      "AI_UNAVAILABLE",
      "The selected Gemini model is temporarily experiencing high demand. Please retry in a moment or switch INQUILLA_AI_MODEL.",
      503
    );
  }

  if (lower.includes("timeout") || lower.includes("aborted")) {
    return new AiProviderError(
      "AI_TIMEOUT",
      "The AI request timed out before completing.",
      504
    );
  }

  return new AiProviderError(
    "AI_PROVIDER_ERROR",
    providerDetail ||
      "The AI provider returned an error while processing your request.",
    502
  );
}

/**
 * Extracts a JSON object safely from a model text response (stripping optional
 * ```json fences if the model included them).
 */
export function parseJsonFromModelText(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AiProviderError(
      "AI_BAD_RESPONSE",
      "The AI model returned an empty response.",
      502
    );
  }

  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    throw new AiProviderError(
      "AI_BAD_RESPONSE",
      "The AI model returned invalid JSON that could not be parsed.",
      502
    );
  }
}

export class GeminiAiProvider implements AiProvider {
  readonly providerName = "gemini" as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly client: GoogleGenAI;

  constructor(config: AiServerConfig) {
    if (!config.configured || !config.apiKey) {
      throw new AiProviderError(
        "AI_NOT_CONFIGURED",
        config.missingConfigMessage ??
          "GEMINI_API_KEY is not configured in .env.local.",
        503
      );
    }
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.client = new GoogleGenAI({ apiKey: this.apiKey });
  }

  async generateStructured<T>(
    req: StructuredGenerationRequest<T>
  ): Promise<StructuredGenerationResult<T>> {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new AiProviderError("AI_TIMEOUT", "AI request timed out.", 504)),
        AI_REQUEST_TIMEOUT_MS
      );
    });

    try {
      const response = await Promise.race([
        this.client.models.generateContent({
          model: this.model,
          contents: req.userPrompt,
          config: {
            systemInstruction: req.systemInstruction,
            responseMimeType: "application/json",
            temperature: req.temperature ?? 0.2,
            ...(req.maxOutputTokens
              ? { maxOutputTokens: req.maxOutputTokens }
              : {}),
          },
        }),
        timeoutPromise,
      ]);

      const rawText = response.text ?? "";
      const parsedJson = parseJsonFromModelText(rawText);
      const validated = req.schema.safeParse(parsedJson);

      if (!validated.success) {
        console.error(
          `[Inquilla AI] Schema validation failed (model=${this.model}):`,
          validated.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`)
        );
        throw new AiProviderError(
          "AI_SCHEMA_VALIDATION_FAILED",
          "The AI response did not match the required structured schema.",
          502
        );
      }

      return {
        data: validated.data,
        provider: this.providerName,
        model: this.model,
        rawTextLength: rawText.length,
      };
    } catch (err) {
      throw classifyProviderError(err, {
        model: this.model,
        apiKey: this.apiKey,
      });
    }
  }

  async *generateTextStream(req: TextStreamRequest): AsyncGenerator<string> {
    try {
      const stream = await this.client.models.generateContentStream({
        model: this.model,
        contents: req.userPrompt,
        config: {
          systemInstruction: req.systemInstruction,
          temperature: req.temperature ?? 0.2,
          ...(req.maxOutputTokens
            ? { maxOutputTokens: req.maxOutputTokens }
            : {}),
          ...(req.signal ? { abortSignal: req.signal } : {}),
        },
      });

      for await (const chunk of stream) {
        if (req.signal?.aborted) {
          throw new AiProviderError("AI_TIMEOUT", "Request was aborted.", 504);
        }
        const text = chunk.text;
        if (typeof text === "string" && text.length > 0) {
          yield text;
        }
      }
    } catch (err) {
      throw classifyProviderError(err, {
        model: this.model,
        apiKey: this.apiKey,
      });
    }
  }
}

/**
 * Factory creating the active server-side AI provider.
 * Throws `AiProviderError("AI_NOT_CONFIGURED")` honestly when no API key is present.
 */
export function createAiProvider(
  env: Record<string, string | undefined> = process.env
): AiProvider {
  const config = getAiConfig(env);
  return new GeminiAiProvider(config);
}

