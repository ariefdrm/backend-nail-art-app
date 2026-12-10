import forecast from "../data/ds/prakiraan_kepadatan.json" with { type: "json" };

/** The data science team's output file (`output/model/prakiraan_kepadatan.json`), read as is. */
export interface ForecastFile {
  model: string;
  jenis_data: string;
  dibuat_dari_data_sampai: string;
  hari: { tanggal: string; prakiraan_reservasi: number; tingkat: string }[];
}

export type BusyLevel = "busy" | "normal" | "quiet";

export interface BusyDaysDto {
  source: { model: string; data_type: string; trained_until: string };
  days: { date: string; level: BusyLevel; expected_bookings: number }[];
}

// The file speaks Indonesian; the API speaks English.
const LEVELS: Record<string, BusyLevel> = { ramai: "busy", normal: "normal", sepi: "quiet" };

/**
 * Forecast days inside the range (both ends inclusive, WIB calendar days). The forecast is a file, not a database
 * table: it covers a fixed set of dates, and a range outside it simply gives no days.
 */
export function getBusyDays(dateFrom: string, dateTo: string, file: ForecastFile = forecast): BusyDaysDto {
  return {
    source: { model: file.model, data_type: file.jenis_data, trained_until: file.dibuat_dari_data_sampai },
    days: file.hari
      .filter((day) => day.tanggal >= dateFrom && day.tanggal <= dateTo && day.tingkat in LEVELS)
      .map((day) => ({
        date: day.tanggal,
        level: LEVELS[day.tingkat] as BusyLevel,
        expected_bookings: day.prakiraan_reservasi,
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
