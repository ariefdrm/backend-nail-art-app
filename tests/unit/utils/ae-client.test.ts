import { describe, expect, test } from "bun:test";
import { askAssistant, AssistantUnavailableError, type AeConfig, type AeFetch } from "../../../src/utils/ae-client.js";

const CONFIG: AeConfig = { baseUrl: "https://ae.example", internalKey: "shared-secret", timeoutMs: 5000 };

const reply =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

const chat = (overrides: Record<string, unknown> = {}) => ({
  jawaban: "Manicure Basic Rp60.000.",
  label: "harga",
  confidence: 0.95,
  yakin: true,
  aksi: "jawab_dari_fakta",
  sumber: "gemini",
  ...overrides,
});

async function failure(promise: Promise<unknown>): Promise<AssistantUnavailableError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AssistantUnavailableError);
    return error as AssistantUnavailableError;
  }
  throw new Error("expected the call to fail");
}

describe("askAssistant", () => {
  test("posts only the question to /api/v1/chat with the shared key", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fetchFn: AeFetch = (url, init) => {
      seen = { url, init };
      return reply(chat())();
    };
    await askAssistant("Berapa harga?", CONFIG, fetchFn);

    expect(seen?.url).toBe("https://ae.example/api/v1/chat");
    expect(seen?.init.method).toBe("POST");
    expect(seen?.init.headers).toMatchObject({ "content-type": "application/json", "x-internal-key": "shared-secret" });
    expect(JSON.parse(seen?.init.body as string)).toEqual({ pertanyaan: "Berapa harga?" });
    expect(seen?.init.signal).toBeInstanceOf(AbortSignal);
  });

  test("sends no key header when none is configured (the AI service in dev mode)", async () => {
    let headers: unknown;
    await askAssistant("Halo", { ...CONFIG, internalKey: undefined }, (_url, init) => {
      headers = init.headers;
      return reply(chat())();
    });
    expect(headers).toEqual({ "content-type": "application/json" });
  });

  test("returns the answer, the mapped action and the source, and nothing from the classifier", async () => {
    const result = await askAssistant("Berapa harga?", CONFIG, reply(chat()));
    expect(result).toEqual({ answer: "Manicure Basic Rp60.000.", action: "answer", source: "gemini" });
  });

  test.each([
    ["jawab_dari_fakta", "answer"],
    ["arahkan_ke_reservasi", "book"],
    ["arahkan_ke_cek_reservasi", "lookup"],
    ["balas_sapaan", "greeting"],
    ["arahkan_ke_kontak", "contact"],
    ["ragu", "unsure"],
    ["something_new", "unsure"],
  ])("maps the AI service action %s to %s", async (aksi, action) => {
    const result = await askAssistant("x", CONFIG, reply(chat({ aksi })));
    expect(result.action as string).toBe(action);
  });

  test("a fixed answer from the AI service is marked as fallback, and so is any unknown source", async () => {
    expect((await askAssistant("x", CONFIG, reply(chat({ sumber: "fallback" })))).source).toBe("fallback");
    expect((await askAssistant("x", CONFIG, reply(chat({ sumber: "other" })))).source).toBe("fallback");
  });

  test.each([400, 401, 404, 429, 500, 503])("a %d answer means unavailable", async (status) => {
    const error = await failure(askAssistant("x", CONFIG, reply({ error: { code: "X" } }, status)));
    expect(error.reason).toBe(`status_${status}`);
  });

  test.each([
    ["not JSON", "<html>bad gateway</html>"],
    ["no answer", { aksi: "ragu", sumber: "gemini" }],
    ["an empty answer", chat({ jawaban: "   " })],
    ["an answer that is not text", chat({ jawaban: 42 })],
  ])("%s in a 200 response means unavailable", async (_name, body) => {
    expect((await failure(askAssistant("x", CONFIG, reply(body)))).reason).toBe("bad_body");
  });

  test("a network failure means unavailable", async () => {
    const error = await failure(askAssistant("x", CONFIG, () => Promise.reject(new TypeError("fetch failed"))));
    expect(error.reason).toBe("network");
  });

  test("running out of time means unavailable (reason: timeout)", async () => {
    const timedOut = () => Promise.reject(new DOMException("The operation timed out", "TimeoutError"));
    expect((await failure(askAssistant("x", CONFIG, timedOut))).reason).toBe("timeout");
  });

  test("really gives up after the timeout and does not retry", async () => {
    let calls = 0;
    const slow: AeFetch = (_url, init) => {
      calls += 1;
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError")));
      });
    };
    const started = Date.now();
    const error = await failure(askAssistant("x", { ...CONFIG, timeoutMs: 50 }, slow));
    expect(error.reason).toBe("timeout");
    expect(calls).toBe(1);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
