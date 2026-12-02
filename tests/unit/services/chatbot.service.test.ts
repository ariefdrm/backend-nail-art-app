import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { askChatbot } from "../../../src/services/chatbot.service.js";
import type { AeConfig, AeFetch } from "../../../src/utils/ae-client.js";
import type { AppError } from "../../../src/utils/errors.js";
import { logger } from "../../../src/utils/logger.js";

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
afterEach(() => warn.mockClear());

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
