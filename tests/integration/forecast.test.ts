// GET /admin/forecast/busy-days over HTTP. The forecast is a file, so no database is needed except to sign in.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { disconnectPrisma } from "../../src/utils/prisma.js";
import { cleanDatabase, createTestPrisma, testDatabaseUrl } from "../helpers/db.js";
import { api, loginAdmin, startServer, type TestServer } from "../helpers/http.js";

const suite = testDatabaseUrl ? describe : describe.skip;

suite("busy-day forecast", () => {
  const prisma = testDatabaseUrl ? createTestPrisma() : (undefined as never);
  let server: TestServer;
  let token: string;

  beforeAll(async () => {
    server = await startServer();
  });
  afterAll(async () => {
    server.close();
    await prisma.$disconnect();
    await disconnectPrisma();
  });
  beforeEach(async () => {
    await cleanDatabase(prisma);
    token = await loginAdmin(prisma, server.base);
  });

  const get = (query: string, withToken = true) =>
    api(server.base, withToken ? token : undefined).get(`/admin/forecast/busy-days${query}`);

  test("returns the forecast days of the range, with where the numbers come from", async () => {
    const res = await get("?date_from=2026-11-01&date_to=2026-11-30");
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as {
      data: { source: Record<string, string>; days: { date: string; level: string; expected_bookings: number }[] };
    };
    expect(data.source["data_type"]).toBe("dummy_disetujui_owner");
    expect(data.days.length).toBeGreaterThan(0);
    expect(data.days.every((day) => day.date >= "2026-11-01" && day.date <= "2026-11-30")).toBe(true);
    expect(data.days.some((day) => day.level === "busy")).toBe(true);
  });

  test("a range the forecast does not cover has no days", async () => {
    const res = await get("?date_from=2027-04-01&date_to=2027-04-07");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { days: unknown[] } }).data.days).toEqual([]);
  });

  test("covers the days up to the end of March 2027", async () => {
    const res = await get("?date_from=2027-03-01&date_to=2027-03-31");
    const { data } = (await res.json()) as { data: { days: { date: string }[] } };
    expect(data.days.length).toBeGreaterThan(0);
    expect(data.days.at(-1)?.date.startsWith("2027-03")).toBe(true);
  });

  test("rejects a missing, reversed or too long range with 422", async () => {
    for (const query of ["", "?date_from=2026-11-10&date_to=2026-11-01", "?date_from=2025-01-01&date_to=2026-11-01"]) {
      expect((await get(query)).status).toBe(422);
    }
  });

  test("needs a signed-in admin (staff included)", async () => {
    expect((await get("?date_from=2026-11-01&date_to=2026-11-07", false)).status).toBe(401);
    const staff = await loginAdmin(prisma, server.base, "staff@nailpalace.test", "staff");
    const res = await api(server.base, staff).get("/admin/forecast/busy-days?date_from=2026-11-01&date_to=2026-11-07");
    expect(res.status).toBe(200);
  });
});
