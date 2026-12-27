import { connection, NextResponse } from "next/server";
import { getPublicAiStatus } from "@/lib/ai/config";

/**
 * Reports whether server-side AI is configured for Inquilla (Stage 3.5a).
 * Never exposes API keys, prefixes, lengths, or sensitive environment variables.
 */
export async function GET() {
  await connection();
  const status = getPublicAiStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}
