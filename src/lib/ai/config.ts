/**
 * Server-side AI configuration loader (Stage 3.5a).
 *
 * Security guarantees:
 * - Reads `GEMINI_API_KEY`, `INQUILLA_AI_MODEL`, and `INQUILLA_AI_MAX_INPUT_CHARS`
 *   strictly on the server (`typeof window === "undefined"` guard).
 * - Never logs, prints, or returns API key values, prefixes, or lengths.
 */

export const DEFAULT_AI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_MAX_INPUT_CHARS = 120_000;
export const MIN_INPUT_CHARS_LIMIT = 4_000;
export const MAX_INPUT_CHARS_LIMIT = 500_000;
export const AI_REQUEST_TIMEOUT_MS = 60_000;

export interface AiServerConfig {
  provider: "gemini";
  apiKey: string | null;
  model: string;
  maxInputChars: number;
  configured: boolean;
  missingConfigMessage?: string;
}

export interface PublicAiStatus {
  ok: true;
  configured: boolean;
  provider: "gemini";
  model: string;
  maxInputChars: number;
  missingConfigMessage?: string;
}

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "AI configuration module must only be imported on the server."
    );
  }
}

export function parseMaxInputChars(raw: string | undefined): number {
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_MAX_INPUT_CHARS;
  }
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return DEFAULT_MAX_INPUT_CHARS;
  }
  return Math.min(
    MAX_INPUT_CHARS_LIMIT,
    Math.max(MIN_INPUT_CHARS_LIMIT, parsed)
  );
}

export function parseModelName(raw: string | undefined): string {
  const cleaned = raw?.trim();
  if (!cleaned) return DEFAULT_AI_MODEL;
  // Allow standard alphanumeric model identifiers (e.g., gemini-2.5-flash, gemini-2.5-pro)
  if (!/^[a-zA-Z0-9._-]+$/.test(cleaned)) {
    return DEFAULT_AI_MODEL;
  }
  return cleaned;
}

export function getAiConfig(
  env: Record<string, string | undefined> = process.env
): AiServerConfig {
  assertServerOnly();

  const rawKey = env.GEMINI_API_KEY?.trim() ?? "";
  const apiKey = rawKey.length > 0 ? rawKey : null;
  const model = parseModelName(env.INQUILLA_AI_MODEL);
  const maxInputChars = parseMaxInputChars(env.INQUILLA_AI_MAX_INPUT_CHARS);

  if (!apiKey) {
    return {
      provider: "gemini",
      apiKey: null,
      model,
      maxInputChars,
      configured: false,
      missingConfigMessage:
        "GEMINI_API_KEY is not configured in the server environment (.env.local).",
    };
  }

  return {
    provider: "gemini",
    apiKey,
    model,
    maxInputChars,
    configured: true,
  };
}

/**
 * Safe public status object returned by `GET /api/ai/status`.
 * Never includes the API key, partial key, or key length.
 */
export function getPublicAiStatus(
  env: Record<string, string | undefined> = process.env
): PublicAiStatus {
  const config = getAiConfig(env);
  return {
    ok: true,
    configured: config.configured,
    provider: config.provider,
    model: config.model,
    maxInputChars: config.maxInputChars,
    ...(config.missingConfigMessage
      ? { missingConfigMessage: config.missingConfigMessage }
      : {}),
  };
}

