import { describe, expect, test } from "bun:test";
import { askChatbotSchemas } from "../../../src/schemas/chatbot.schema.js";

const parse = (value: unknown) => askChatbotSchemas.body.safeParse(value);
const messages = (value: unknown) => {
  const result = parse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe("askChatbotSchemas", () => {
  test("accepts a question and tidies the whitespace like the AI service does", () => {
    const result = parse({ question: "  Berapa   harga\n gel   polish? " });
    expect(result.success && result.data.question).toBe("Berapa harga gel polish?");
  });

  test("rejects an empty question or one with only whitespace", () => {
    expect(messages({ question: "" })).toEqual(["Pertanyaan tidak boleh kosong"]);
    expect(messages({ question: " \n\t " })).toEqual(["Pertanyaan tidak boleh kosong"]);
  });

  test("allows 500 characters and rejects 501", () => {
    expect(parse({ question: "a".repeat(500) }).success).toBe(true);
    expect(messages({ question: "a".repeat(501) })).toEqual(["Pertanyaan terlalu panjang (maksimal 500 karakter)"]);
  });

  test("the length counts after the whitespace is tidied, as in the AI service", () => {
    expect(parse({ question: `${"a ".repeat(250)}${" ".repeat(100)}` }).success).toBe(true);
  });

  test.each([{}, { question: 42 }, { question: null }, { pertanyaan: "x" }, "x"])("rejects %p", (body) => {
    expect(parse(body).success).toBe(false);
  });
});
