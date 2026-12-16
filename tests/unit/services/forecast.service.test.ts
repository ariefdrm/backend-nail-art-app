import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { ForecastFile } from "../../../src/services/forecast.service.js";

let counts: { day: string; count: number }[] = [];
const ranges: { from: Date; to: Date }[] = [];

await mock.module("../../../src/repositories/booking-load.repository.js", () => ({
  countBookingsPerDay: (from: Date, to: Date) => {
    ranges.push({ from, to });
    return Promise.resolve(counts);
  },
}));

const { BUSY_MIN_BOOKINGS, getBusyDays } = await import("../../../src/services/forecast.service.js");

const FILE: ForecastFile = {
  model: "poisson_dasar",
  jenis_data: "dummy_disetujui_owner",
  dibuat_dari_data_sampai: "2026-10-31",
  hari: [
    { tanggal: "2026-11-03", prakiraan_reservasi: 0.4, tingkat: "sepi" },
    { tanggal: "2026-11-01", prakiraan_reservasi: 1.2, tingkat: "normal" },
    { tanggal: "2026-11-02", prakiraan_reservasi: 2.6, tingkat: "ramai" },
    { tanggal: "2026-11-04", prakiraan_reservasi: 1, tingkat: "tidak_dikenal" },
  ],
};

beforeEach(() => {
  counts = [];
  ranges.length = 0;
});

describe("getBusyDays", () => {
  test("a day is busy from real bookings alone, whatever the forecast says", async () => {
    counts = [
      { day: "2026-11-01", count: 3 },
      { day: "2026-11-03", count: 2 },
    ];
    const { days } = await getBusyDays("2026-11-01", "2026-11-03", FILE);
    expect(days.find((d) => d.date === "2026-11-01")).toMatchObject({
      booked: 3,
      busy: true,
      forecast_level: "normal",
    });
    expect(days.find((d) => d.date === "2026-11-03")).toMatchObject({
      booked: 2,
      busy: false,
      forecast_level: "quiet",
    });
  });

  test("a day the forecast calls busy but with no bookings is not busy, only forecast busy", async () => {
    const { days } = await getBusyDays("2026-11-01", "2026-11-03", FILE);
    expect(days.find((d) => d.date === "2026-11-02")).toEqual({
      date: "2026-11-02",
      booked: 0,
      busy: false,
      forecast_level: "busy",
      expected_bookings: 2.6,
    });
  });

  test("busy starts at the threshold: one booking less is not enough", async () => {
    counts = [
      { day: "2026-12-10", count: BUSY_MIN_BOOKINGS - 1 },
      { day: "2026-12-11", count: BUSY_MIN_BOOKINGS },
    ];
    const { days, busy_min_bookings } = await getBusyDays("2026-12-10", "2026-12-11", FILE);
    expect(busy_min_bookings).toBe(3);
    expect(days.map((d) => [d.date, d.busy])).toEqual([
      ["2026-12-10", false],
      ["2026-12-11", true],
    ]);
  });

  test("a day with bookings outside the forecast still appears, with no forecast", async () => {
    counts = [{ day: "2027-06-05", count: 4 }];
    const { days } = await getBusyDays("2027-06-01", "2027-06-30", FILE);
    expect(days).toEqual([
      { date: "2027-06-05", booked: 4, busy: true, forecast_level: null, expected_bookings: null },
    ]);
  });

  test("returns days in date order with the source of the forecast, and drops the days outside the range", async () => {
    counts = [{ day: "2026-11-02", count: 1 }];
    const result = await getBusyDays("2026-11-01", "2026-11-02", FILE);
    expect(result.days.map((d) => d.date)).toEqual(["2026-11-01", "2026-11-02"]);
    expect(result.source).toEqual({
      model: "poisson_dasar",
      data_type: "dummy_disetujui_owner",
      trained_until: "2026-10-31",
    });
  });

  test("asks for the WIB days of the range, the end day inclusive", async () => {
    await getBusyDays("2026-11-01", "2026-11-03", FILE);
    expect(ranges[0]).toEqual({
      from: new Date("2026-11-01T00:00:00+07:00"),
      to: new Date("2026-11-04T00:00:00+07:00"),
    });
  });

  test("skips a forecast day with a level it does not know instead of guessing", async () => {
    const { days } = await getBusyDays("2026-11-04", "2026-11-04", FILE);
    expect(days).toEqual([]);
  });

  test("works on the bundled data science file", async () => {
    const { days } = await getBusyDays("2026-11-01", "2026-11-30");
    expect(days.length).toBeGreaterThan(0);
    for (const day of days) expect(["busy", "normal", "quiet", null]).toContain(day.forecast_level);
  });
});
