// POST /chatbot over HTTP against a fake AI service. Needs no database.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { GEMINI_REPLY, startFakeAe, type FakeAe } from "../helpers/fake-ae.js";
import { api, startServer, type TestServer } from "../helpers/http.js";

let ae: FakeAe;
let server: TestServer;

beforeAll(async () => {
  ae = await startFakeAe();
  server = await startServer();
});
afterAll(async () => {
  server.close();
  await ae.close();
});
beforeEach(() => {
  ae.requests.length = 0;
  ae.reply({ status: 200, body: GEMINI_REPLY });
});

const ask = (body: unknown) => api(server.base).post("/chatbot", body);

describe("POST /chatbot", () => {
  test("relays the question and returns only answer, action and source", async () => {
    const res = await ask({ question: "  Berapa harga   Manicure Basic? " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { answer: GEMINI_REPLY.jawaban, action: "answer", source: "gemini" },
    });
    expect(ae.requests).toHaveLength(1);
    expect(ae.requests[0]?.url).toBe("/api/v1/chat");
    expect(ae.requests[0]?.headers["x-internal-key"]).toBe("test-ae-key");
    expect(ae.requests[0]?.body).toEqual({ pertanyaan: "Berapa harga Manicure Basic?" });
  });

  test("maps a fixed fallback answer and a booking hint", async () => {
    ae.reply({ status: 200, body: { ...GEMINI_REPLY, aksi: "arahkan_ke_reservasi", sumber: "fallback" } });
    const body = (await (await ask({ question: "Mau pesan" })).json()) as { data: { action: string; source: string } };
    expect(body.data).toMatchObject({ action: "book", source: "fallback" });
  });

  test("rejects a bad question with 422 and never calls the AI service", async () => {
    for (const question of ["", "   ", "a".repeat(501), 5, undefined]) {
      const res = await ask({ question });
      expect(res.status).toBe(422);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VALIDATION_ERROR");
    }
    expect(ae.requests).toHaveLength(0);
  });

  test.each([
    ["a 500", { status: 500, body: {} }],
    ["a wrong key (401)", { status: 401, body: {} }],
    ["an unusable body", { status: 200, body: "not json" }],
    ["a reply slower than AE_TIMEOUT_MS", { status: 200, body: GEMINI_REPLY, delayMs: 2500 }],
  ])("answers 503 CHATBOT_UNAVAILABLE on %s", async (_name, reply) => {
    ae.reply(reply);
    const res = await ask({ question: "Halo" });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: { code: "CHATBOT_UNAVAILABLE", message: "Asisten sedang tidak tersedia. Coba lagi nanti." },
    });
  });

  test("answers 503 and the rest of the API keeps working when the AI service is down", async () => {
    await ae.close();
    try {
      expect((await ask({ question: "Halo" })).status).toBe(503);
      expect((await fetch(`${server.base}/health/live`)).status).toBe(200);
      expect((await api(server.base).get("/artists")).status).not.toBe(503);
    } finally {
      ae = await startFakeAe();
    }
  });
});
