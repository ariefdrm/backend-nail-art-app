import { z } from "zod";

/** What the chat widget should offer next to the answer. */
export type AssistantAction = "answer" | "book" | "lookup" | "greeting" | "contact" | "unsure";
/** `fallback`: the AI service could not reach Gemini and sent a fixed answer for the topic. */
export type AssistantSource = "gemini" | "fallback";

export interface AssistantAnswer {
  answer: string;
  action: AssistantAction;
  source: AssistantSource;
}

export interface AeConfig {
  /** Base URL of the AI service, without a trailing slash. */
  baseUrl: string;
  /** Shared secret for the `X-Internal-Key` header; empty when the AI service runs in dev mode without one. */
  internalKey?: string | undefined;
  timeoutMs: number;
}

export type AeFetch = (input: string, init: RequestInit) => Promise<Response>;

/** The AI service did not give a usable answer. `reason` is for the log only: it never holds user text. */
export class AssistantUnavailableError extends Error {
  constructor(readonly reason: string) {
    super(`AI service unavailable: ${reason}`);
    this.name = "AssistantUnavailableError";
  }
}

// The AI service's own action names (docs/kontrak/kontrak-api-ae-v0.2.md) mapped to the names of this API.
const ACTIONS: Record<string, AssistantAction> = {
  jawab_dari_fakta: "answer",
  arahkan_ke_reservasi: "book",
  arahkan_ke_cek_reservasi: "lookup",
  balas_sapaan: "greeting",
  arahkan_ke_kontak: "contact",
  ragu: "unsure",
};

// Only what is used: the label, confidence and probabilities of the classifier stay inside the AI service.
const chatResponse = z.object({
  jawaban: z.string().trim().min(1).max(10_000),
  aksi: z.string(),
  sumber: z.string(),
});

/**
 * Asks the AI service (`POST /api/v1/chat`) one question. Sends the question text and nothing else (no name, phone
 * or booking code), does not retry (the AI service already retries Gemini itself), and never logs the question.
 * Any failure becomes an AssistantUnavailableError so the caller can answer with one friendly message.
 */
export async function askAssistant(
  question: string,
  config: AeConfig,
  fetchFn: AeFetch = fetch,
): Promise<AssistantAnswer> {
  let response: Response;
  try {
    response = await fetchFn(`${config.baseUrl}/api/v1/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(config.internalKey ? { "x-internal-key": config.internalKey } : {}),
      },
      body: JSON.stringify({ pertanyaan: question }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (error) {
    throw new AssistantUnavailableError((error as Error).name === "TimeoutError" ? "timeout" : "network");
  }

  if (response.status !== 200) throw new AssistantUnavailableError(`status_${response.status}`);

  let parsed: ReturnType<typeof chatResponse.safeParse>;
  try {
    parsed = chatResponse.safeParse(await response.json());
  } catch {
    throw new AssistantUnavailableError("bad_body");
  }
  if (!parsed.success) throw new AssistantUnavailableError("bad_body");

  return {
    answer: parsed.data.jawaban,
    action: ACTIONS[parsed.data.aksi] ?? "unsure",
    source: parsed.data.sumber === "gemini" ? "gemini" : "fallback",
  };
}
