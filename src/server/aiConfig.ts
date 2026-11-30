import { NextResponse } from "next/server";
import { providerChain } from "@/services/ai/providers";

/**
 * AI is a runtime switch: it is on whenever the server has a key for at least
 * one AI provider (Gemini, Groq or Mistral; see services/ai/providers.ts), set
 * in the deployment's environment, e.g. ACM project settings. No rebuild is
 * needed to turn it on or off.
 */
export function aiConfigured(): boolean {
  return providerChain().length > 0;
}

export function aiDisabledResponse(): NextResponse {
  return NextResponse.json(
    { error: "The AI coach isn't configured on this server.", code: "AI_DISABLED" },
    { status: 503 },
  );
}
