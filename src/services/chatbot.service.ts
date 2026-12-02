import { getEnv } from "../config/env.js";
import {
  askAssistant,
  AssistantUnavailableError,
  type AeConfig,
  type AeFetch,
  type AssistantAnswer,
} from "../utils/ae-client.js";
import { AppError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

export type ChatbotDto = AssistantAnswer;

export interface ChatbotOptions {
  /** Defaults to the AE_* environment variables; null means the AI service is not configured. */
  config?: AeConfig | null;
  /** Injectable so the service can be tested without a network. */
  fetch?: AeFetch;
}

function configFromEnv(): AeConfig | null {
  const env = getEnv();
  if (!env.AE_BASE_URL) return null;
  return { baseUrl: env.AE_BASE_URL, internalKey: env.AE_INTERNAL_KEY, timeoutMs: env.AE_TIMEOUT_MS };
}

/**
 * Answers a customer's question through the AI service. The chatbot is optional: when the service is not
 * configured, slow or down, this answers `503 CHATBOT_UNAVAILABLE` and nothing else (booking never calls it).
 */
export async function askChatbot(question: string, options: ChatbotOptions = {}): Promise<ChatbotDto> {
  const config = options.config === undefined ? configFromEnv() : options.config;
  if (!config) throw AppError.chatbotUnavailable();

  const started = Date.now();
  try {
    return await askAssistant(question, config, options.fetch);
  } catch (error) {
    if (!(error instanceof AssistantUnavailableError)) throw error;
    // The question is deliberately not logged: it is free text and may hold personal data.
    logger.warn({ reason: error.reason, ms: Date.now() - started }, "chatbot unavailable");
    throw AppError.chatbotUnavailable();
  }
}
