import { describe, expect, test } from "bun:test";
import { maskPhoneNumbers, normalizePhone } from "../../../src/utils/phone.js";

describe("normalizePhone", () => {
  test("turns 08..., 62... and +62... into the same E.164 number", () => {
    expect(normalizePhone("081234567890")).toBe("+6281234567890");
    expect(normalizePhone("6281234567890")).toBe("+6281234567890");
    expect(normalizePhone("+6281234567890")).toBe("+6281234567890");
  });

  test("ignores spaces, dashes, dots and parentheses", () => {
    expect(normalizePhone(" 0812-3456 7890 ")).toBe("+6281234567890");
    expect(normalizePhone("+62 (812) 345.6789")).toBe("+628123456789");
  });

  test("rejects landlines, foreign numbers, wrong lengths and non-numbers", () => {
    expect(normalizePhone("0741123456")).toBeNull(); // Jambi landline
    expect(normalizePhone("+14155550123")).toBeNull();
    expect(normalizePhone("0812345")).toBeNull(); // too short
    expect(normalizePhone("08123456789012345")).toBeNull(); // too long
    expect(normalizePhone("0812abc4567")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("812345678901")).toBeNull(); // no prefix
  });
});

describe("maskPhoneNumbers", () => {
  test("masks Indonesian mobile numbers in every common spelling", () => {
    expect(maskPhoneNumbers("WA 081234567890 ya")).toBe("WA [nomor disamarkan] ya");
    expect(maskPhoneNumbers("+62 812-3456-7890")).toBe("[nomor disamarkan]");
    expect(maskPhoneNumbers("6281234567890 atau 0812.3456.789")).toBe("[nomor disamarkan] atau [nomor disamarkan]");
  });

  test("keeps prices, dates, booking codes and short numbers", () => {
    const text = "Harga Rp 150.000, tanggal 2026-12-08, kode NP-20261208-0001, jam 10.00";
    expect(maskPhoneNumbers(text)).toBe(text);
  });
});
