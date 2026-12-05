// POST /chatbot over HTTP against a fake AI service. The history suite needs DATABASE_URL_TEST; the rest needs no database.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { cleanDatabase, createTestPrisma, testDatabaseUrl } from "../helpers/db.js";
import { GEMINI_REPLY, startFakeAe, type FakeAe } from "../helpers/fake-ae.js";
import { api, loginAdmin, startServer, type TestServer } from "../helpers/http.js";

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

const dbSuite = testDatabaseUrl ? describe : describe.skip;

dbSuite("POST /chatbot history", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);

  beforeEach(() => cleanDatabase(prisma));
  afterAll(() => prisma.$disconnect());

  test("stores each answered question, with phone numbers masked", async () => {
    expect((await ask({ question: "Jam buka? WA saya 081234567890" })).status).toBe(200);
    const rows = await prisma.chatLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      question: "Jam buka? WA saya [nomor disamarkan]",
      answer: GEMINI_REPLY.jawaban,
      action: "answer",
      source: "gemini",
    });
    expect(rows[0]?.responseMs).toBeGreaterThanOrEqual(0);
  });

  test("stores nothing for a rejected question or a failed AI call", async () => {
    expect((await ask({ question: "" })).status).toBe(422);
    ae.reply({ status: 500, body: {} });
    expect((await ask({ question: "Halo" })).status).toBe(503);
    expect(await prisma.chatLog.count()).toBe(0);
  });
});

dbSuite("GET /admin/chatbot/logs", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let owner: string;

  const log = (question: string, extra: Record<string, unknown> = {}) =>
    prisma.chatLog.create({
      data: { question, answer: `Jawaban: ${question}`, action: "answer", source: "gemini", responseMs: 500, ...extra },
    });
  const list = async (query = "", token = owner) => {
    const res = await api(server.base, token).get(`/admin/chatbot/logs${query}`);
    return { status: res.status, body: (await res.json()) as { data: Record<string, unknown>[]; meta: unknown } };
  };

  beforeEach(async () => {
    await cleanDatabase(prisma);
    owner = await loginAdmin(prisma, server.base);
  });
  afterAll(() => prisma.$disconnect());

  test("lists answered questions newest first, paginated", async () => {
    await log("Pertama", { createdAt: new Date("2026-12-01T03:00:00Z") });
    await log("Kedua", { createdAt: new Date("2026-12-02T03:00:00Z") });
    await log("Ketiga", { createdAt: new Date("2026-12-03T03:00:00Z") });

    const { status, body } = await list("?per_page=2");
    expect(status).toBe(200);
    expect(body.data.map((row) => row["question"])).toEqual(["Ketiga", "Kedua"]);
    expect(body.data[0]).toEqual({
      id: expect.any(String),
      question: "Ketiga",
      answer: "Jawaban: Ketiga",
      action: "answer",
      source: "gemini",
      response_ms: 500,
      created_at: "2026-12-03T10:00:00+07:00",
    });
    expect(body.meta).toEqual({ page: 1, per_page: 2, total: 3, total_pages: 2 });
  });

  test("filters by WIB date, action, source and text", async () => {
    await log("Harga gel?", { createdAt: new Date("2026-12-01T18:00:00Z"), action: "answer" }); // 2 Dec WIB
    await log("Mau pesan", { createdAt: new Date("2026-12-02T03:00:00Z"), action: "book", source: "fallback" });
    await log("Jam buka?", { createdAt: new Date("2026-12-03T03:00:00Z") });

    const questions = async (query: string) => (await list(query)).body.data.map((row) => row["question"]);
    expect(await questions("?date_from=2026-12-02&date_to=2026-12-02")).toEqual(["Mau pesan", "Harga gel?"]);
    expect(await questions("?action=book")).toEqual(["Mau pesan"]);
    expect(await questions("?source=fallback")).toEqual(["Mau pesan"]);
    expect(await questions("?q=HARGA")).toEqual(["Harga gel?"]);
  });

  test("rejects bad filters with 422", async () => {
    for (const query of ["?date_from=2026-12-05&date_to=2026-12-01", "?action=nope", "?page=0", "?per_page=101"]) {
      expect((await list(query)).status).toBe(422);
    }
  });

  test("is for the owner only: 401 without a token, 403 for staff", async () => {
    expect((await api(server.base).get("/admin/chatbot/logs")).status).toBe(401);
    const staff = await loginAdmin(prisma, server.base, "staff@nailpalace.test", "staff");
    expect((await list("", staff)).status).toBe(403);
  });
});
