// GET /admin/forecast/busy-days over HTTP. The forecast is a file, so no database is needed except to sign in.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { disconnectPrisma } from "../../src/utils/prisma.js";
import { bookingData, cleanDatabase, createTestPrisma, seedBase, testDatabaseUrl } from "../helpers/db.js";
import { api, loginAdmin, startServer, type TestServer } from "../helpers/http.js";

const suite = testDatabaseUrl ? describe : describe.skip;

interface Day {
  date: string;
  booked: number;
  busy: boolean;
  forecast_level: string | null;
  expected_bookings: number | null;
}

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

  test("returns the forecast of the range, kept apart from the real bookings", async () => {
    const res = await get("?date_from=2026-11-01&date_to=2026-11-30");
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as {
      data: {
        source: Record<string, string>;
        busy_min_bookings: number;
        days: Day[];
      };
    };
    expect(data.source["data_type"]).toBe("dummy_disetujui_owner");
    expect(data.busy_min_bookings).toBe(3);
    expect(data.days.every((day) => day.date >= "2026-11-01" && day.date <= "2026-11-30")).toBe(true);
    // The forecast calls Saturdays busy, but with no bookings none of them is busy.
    expect(data.days.some((day) => day.forecast_level === "busy")).toBe(true);
    expect(data.days.every((day) => day.booked === 0 && !day.busy)).toBe(true);
  });

  test("a day becomes busy once 3 bookings take up time on it, cancelled ones not counted", async () => {
    const { artist, service } = await seedBase(prisma);
    const day = "2027-06-08";
    const add = (start: string, end: string, status: "pending" | "confirmed" | "cancelled" | "completed") =>
      prisma.booking.create({
        data: {
          ...bookingData({ serviceId: service.id, artistId: artist.id, start, end, status }),
          startAt: new Date(`${day}T${start}:00+07:00`),
          endAt: new Date(`${day}T${end}:00+07:00`),
        },
      });
    await add("10:00", "11:00", "pending");
    await add("12:00", "13:00", "confirmed");
    await add("14:00", "15:00", "cancelled");

    const read = async () => {
      const res = await get(`?date_from=${day}&date_to=${day}`);
      return (
        (await res.json()) as {
          data: { days: Day[] };
        }
      ).data.days;
    };
    expect(await read()).toEqual([
      { date: day, booked: 2, busy: false, forecast_level: null, expected_bookings: null },
    ]);

    await add("16:00", "17:00", "completed");
    expect(await read()).toMatchObject([{ date: day, booked: 3, busy: true }]);
  });

  test("counts a booking on the WIB day it starts, not the UTC day", async () => {
    const { artist, service } = await seedBase(prisma);
    // 00:30 WIB on 9 June is still 8 June in UTC.
    await prisma.booking.create({
      data: {
        ...bookingData({
          serviceId: service.id,
          artistId: artist.id,
          start: "10:00",
          end: "11:00",
          status: "confirmed",
        }),
        startAt: new Date("2027-06-09T00:30:00+07:00"),
        endAt: new Date("2027-06-09T01:30:00+07:00"),
      },
    });
    const res = await get("?date_from=2027-06-08&date_to=2027-06-09");
    const days = ((await res.json()) as { data: { days: Day[] } }).data.days;
    expect(days.map((day) => [day.date, day.booked])).toEqual([["2027-06-09", 1]]);
  });

  test("a range with neither bookings nor forecast has no days", async () => {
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
