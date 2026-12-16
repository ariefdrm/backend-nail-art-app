import forecast from "../data/ds/prakiraan_kepadatan.json" with { type: "json" };
import * as bookingLoadRepo from "../repositories/booking-load.repository.js";
import { addDays, jakartaDayStart } from "../utils/datetime.js";

/** The data science team's output file (`output/model/prakiraan_kepadatan.json`), read as is. */
export interface ForecastFile {
  model: string;
  jenis_data: string;
  dibuat_dari_data_sampai: string;
  hari: { tanggal: string; prakiraan_reservasi: number; tingkat: string }[];
}

export type ForecastLevel = "busy" | "normal" | "quiet";

/**
 * A day is busy once this many bookings take up time on it. The data science team calls a day busy above 2.0 bookings
 * (the 75th percentile of the daily counts they studied, `ambang_hari_ramai` in `metrik_model.json`), so 3 or more.
 */
export const BUSY_MIN_BOOKINGS = 3;

export interface BusyDay {
  date: string;
  /** Bookings that take up time on this day (real data from the database). */
  booked: number;
  /** True when `booked` reaches the threshold: busy because of the bookings themselves. */
  busy: boolean;
  /** The model's guess from the weekday pattern; null when the forecast does not cover the day. */
  forecast_level: ForecastLevel | null;
  expected_bookings: number | null;
}

export interface BusyDaysDto {
  source: { model: string; data_type: string; trained_until: string };
  busy_min_bookings: number;
  days: BusyDay[];
}

// The file speaks Indonesian; the API speaks English.
const LEVELS: Record<string, ForecastLevel> = { ramai: "busy", normal: "normal", sepi: "quiet" };

/**
 * Per WIB day in the range (both ends inclusive): the real number of bookings and whether that makes the day busy,
 * next to the data science forecast for the day. Two different things, kept apart: the forecast is a file covering a
 * fixed set of dates, the counts come from the database. A day appears if it has bookings or a forecast.
 */
export async function getBusyDays(
  dateFrom: string,
  dateTo: string,
  file: ForecastFile = forecast,
): Promise<BusyDaysDto> {
  const counts = await bookingLoadRepo.countBookingsPerDay(
    jakartaDayStart(dateFrom),
    addDays(jakartaDayStart(dateTo), 1),
  );

  const days = new Map<string, BusyDay>();
  const get = (date: string): BusyDay => {
    let day = days.get(date);
    if (!day) {
      day = { date, booked: 0, busy: false, forecast_level: null, expected_bookings: null };
      days.set(date, day);
    }
    return day;
  };

  for (const { day, count } of counts) {
    const entry = get(day);
    entry.booked = count;
    entry.busy = count >= BUSY_MIN_BOOKINGS;
  }
  for (const item of file.hari) {
    if (item.tanggal < dateFrom || item.tanggal > dateTo || !(item.tingkat in LEVELS)) continue;
    const entry = get(item.tanggal);
    entry.forecast_level = LEVELS[item.tingkat] as ForecastLevel;
    entry.expected_bookings = item.prakiraan_reservasi;
  }

  return {
    source: { model: file.model, data_type: file.jenis_data, trained_until: file.dibuat_dari_data_sampai },
    busy_min_bookings: BUSY_MIN_BOOKINGS,
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
