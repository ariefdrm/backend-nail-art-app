import { getPrisma } from "../utils/prisma.js";

export interface DayCount {
  /** The WIB calendar day, YYYY-MM-DD. */
  day: string;
  count: number;
}

/**
 * How many bookings take up time on each WIB day: pending, confirmed and completed ones (cancelled bookings free the
 * slot, and a no-show is left out because the customer did not use it). Only days with at least one are returned.
 */
export function countBookingsPerDay(from: Date, to: Date): Promise<DayCount[]> {
  // Raw SQL: Prisma cannot group by a calendar day in another time zone.
  return getPrisma().$queryRaw<DayCount[]>`
    SELECT to_char(start_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
    FROM bookings
    WHERE status IN ('pending', 'confirmed', 'completed')
      AND start_at >= ${from}
      AND start_at < ${to}
    GROUP BY 1
    ORDER BY 1`;
}
