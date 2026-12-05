import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { ChatLogFilter } from "../../../src/repositories/chat-log.repository.js";

const calls: { filter: ChatLogFilter; page: number; perPage: number }[] = [];
let result: { rows: unknown[]; total: number };

await mock.module("../../../src/repositories/chat-log.repository.js", () => ({
  listChatLogs: (filter: ChatLogFilter, page: number, perPage: number) => {
    calls.push({ filter, page, perPage });
    return Promise.resolve(result);
  },
  // mock.module is process-wide: keep the other export so chatbot.service tests still load.
  createChatLog: () => Promise.resolve(),
}));

const { listChatLogs } = await import("../../../src/services/chat-log.service.js");

const ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  question: "Jam buka?",
  answer: "Buka 10.00-19.00.",
  action: "answer",
  source: "gemini",
  responseMs: 812,
  createdAt: new Date("2026-12-05T07:30:00Z"),
};

beforeEach(() => {
  calls.length = 0;
  result = { rows: [ROW], total: 41 };
});

describe("listChatLogs", () => {
  test("returns the rows in the API's shape with WIB times and pagination", async () => {
    expect(await listChatLogs({ page: 2, per_page: 20 })).toEqual({
      data: [
        {
          id: ROW.id,
          question: "Jam buka?",
          answer: "Buka 10.00-19.00.",
          action: "answer",
          source: "gemini",
          response_ms: 812,
          created_at: "2026-12-05T14:30:00+07:00",
        },
      ],
      meta: { page: 2, per_page: 20, total: 41, total_pages: 3 },
    });
    expect(calls[0]).toMatchObject({ page: 2, perPage: 20 });
  });

  test("turns WIB dates into an inclusive range and passes the other filters on", async () => {
    await listChatLogs({
      date_from: "2026-12-01",
      date_to: "2026-12-05",
      action: "book",
      source: "fallback",
      q: "harga",
      page: 1,
      per_page: 10,
    });
    expect(calls[0]?.filter).toEqual({
      from: new Date("2026-12-01T00:00:00+07:00"),
      to: new Date("2026-12-06T00:00:00+07:00"),
      action: "book",
      source: "fallback",
      q: "harga",
    });
  });

  test("leaves the range open when no dates are given", async () => {
    await listChatLogs({ page: 1, per_page: 20 });
    expect(calls[0]?.filter.from).toBeUndefined();
    expect(calls[0]?.filter.to).toBeUndefined();
  });
});
