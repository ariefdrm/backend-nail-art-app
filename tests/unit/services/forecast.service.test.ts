import { describe, expect, test } from "bun:test";
import { getBusyDays, type ForecastFile } from "../../../src/services/forecast.service.js";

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

describe("getBusyDays", () => {
  test("maps the Indonesian levels to the API's, in date order, with the source of the numbers", () => {
    expect(getBusyDays("2026-11-01", "2026-11-03", FILE)).toEqual({
      source: { model: "poisson_dasar", data_type: "dummy_disetujui_owner", trained_until: "2026-10-31" },
      days: [
        { date: "2026-11-01", level: "normal", expected_bookings: 1.2 },
        { date: "2026-11-02", level: "busy", expected_bookings: 2.6 },
        { date: "2026-11-03", level: "quiet", expected_bookings: 0.4 },
      ],
    });
  });

  test("includes both ends of the range and drops the days outside it", () => {
    const days = getBusyDays("2026-11-02", "2026-11-02", FILE).days;
    expect(days.map((day) => day.date)).toEqual(["2026-11-02"]);
  });

  test("returns no days (but still the source) for a range the forecast does not cover", () => {
    const result = getBusyDays("2027-03-01", "2027-03-31", FILE);
    expect(result.days).toEqual([]);
    expect(result.source.data_type).toBe("dummy_disetujui_owner");
  });

  test("skips a day with a level it does not know instead of guessing", () => {
    expect(getBusyDays("2026-11-04", "2026-11-04", FILE).days).toEqual([]);
  });

  test("works on the bundled data science file", () => {
    const result = getBusyDays("2026-11-01", "2026-11-30");
    expect(result.days.length).toBeGreaterThan(0);
    for (const day of result.days) expect(["busy", "normal", "quiet"]).toContain(day.level);
  });
});
