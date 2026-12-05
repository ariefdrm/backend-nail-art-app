import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { ChatLogInput } from "../../../src/repositories/chat-log.repository.js";
import type { AeConfig, AeFetch } from "../../../src/utils/ae-client.js";
import type { AppError } from "../../../src/utils/errors.js";
import { logger } from "../../../src/utils/logger.js";

const saved: ChatLogInput[] = [];
let saveFails = false;

await mock.module("../../../src/repositories/chat-log.repository.js", () => ({
  createChatLog: (input: ChatLogInput) => {
    if (saveFails) return Promise.reject(new Error("db down: Nomor saya 081234567890"));
    saved.push(input);
    return Promise.resolve();
  },
  // mock.module is process-wide: keep the other export so chat-log.service tests still load.
  listChatLogs: () => Promise.resolve({ rows: [], total: 0 }),
}));

const { askChatbot } = await import("../../../src/services/chatbot.service.js");

const CONFIG: AeConfig = { baseUrl: "http://ai:8000", internalKey: "key", timeoutMs: 1000 };

const answering =
  (overrides: Record<string, unknown> = {}): AeFetch =>
  () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          jawaban: "Buka Senin-Sabtu 10.00-19.00.",
          aksi: "jawab_dari_fakta",
          sumber: "gemini",
          ...overrides,
        }),
      ),
    );

async function failure(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    return error as AppError;
  }
  throw new Error("expected the call to fail");
}

const warn = spyOn(logger, "warn").mockImplementation(() => undefined);
afterEach(() => {
  warn.mockClear();
  saved.length = 0;
  saveFails = false;
});

describe("askChatbot", () => {
  test("returns the answer in the API's shape", async () => {
    expect(await askChatbot("Jam buka?", { config: CONFIG, fetch: answering() })).toEqual({
      answer: "Buka Senin-Sabtu 10.00-19.00.",
      action: "answer",
      source: "gemini",
    });
  });

  test("passes a fixed fallback answer through, marked as such", async () => {
    const result = await askChatbot("Jam buka?", { config: CONFIG, fetch: answering({ sumber: "fallback" }) });
    expect(result.source).toBe("fallback");
  });

  test("is unavailable (503) when the AI service is not configured, without calling anything", async () => {
    let called = false;
    const error = await failure(
      askChatbot("Halo", {
        config: null,
        fetch: () => {
          called = true;
          return Promise.reject(new Error("must not be called"));
        },
      }),
    );
    expect(error.code).toBe("CHATBOT_UNAVAILABLE");
    expect(error.httpStatus).toBe(503);
    expect(called).toBe(false);
  });

  test.each([
    ["the service is down", () => Promise.reject(new TypeError("fetch failed"))],
    ["the service answers 500", () => Promise.resolve(new Response("{}", { status: 500 }))],
    ["the key is wrong (401)", () => Promise.resolve(new Response("{}", { status: 401 }))],
    ["the body is not usable", () => Promise.resolve(new Response("nope"))],
  ])("is unavailable (503) when %s", async (_name, fetchFn) => {
    const error = await failure(askChatbot("Halo", { config: CONFIG, fetch: fetchFn }));
    expect(error.code).toBe("CHATBOT_UNAVAILABLE");
    expect(error.httpStatus).toBe(503);
    expect(error.message).toBe("Asisten sedang tidak tersedia. Coba lagi nanti.");
  });

  test("logs why it failed but never the question or the key", async () => {
    await failure(
      askChatbot("Nomor saya 081234567890, tolong bantu", {
        config: CONFIG,
        fetch: () => Promise.resolve(new Response("{}", { status: 503 })),
      }),
    );
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(logged).toContain("status_503");
    expect(logged).not.toContain("081234567890");
    expect(logged).not.toContain("key");
  });
});

describe("askChatbot history", () => {
  test("stores the answered question with the answer, action, source and response time", async () => {
    await askChatbot("Jam buka?", { config: CONFIG, fetch: answering() });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      question: "Jam buka?",
      answer: "Buka Senin-Sabtu 10.00-19.00.",
      action: "answer",
      source: "gemini",
    });
    expect(saved[0]?.responseMs).toBeGreaterThanOrEqual(0);
  });

  test("masks phone numbers in the stored question", async () => {
    await askChatbot("Nomor saya 0812-3456-7890, bisa dihubungi?", { config: CONFIG, fetch: answering() });
    expect(saved[0]?.question).toBe("Nomor saya [nomor disamarkan], bisa dihubungi?");
  });

  test("stores nothing when the AI service fails", async () => {
    await failure(
      askChatbot("Halo", { config: CONFIG, fetch: () => Promise.resolve(new Response("{}", { status: 500 })) }),
    );
    expect(saved).toHaveLength(0);
  });

  test("still answers when saving fails, and logs neither the question nor the error text", async () => {
    saveFails = true;
    const result = await askChatbot("Nomor saya 081234567890", { config: CONFIG, fetch: answering() });
    expect(result.answer).toBe("Buka Senin-Sabtu 10.00-19.00.");
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(logged).toContain("chatbot history not saved");
    expect(logged).not.toContain("081234567890");
  });
});
