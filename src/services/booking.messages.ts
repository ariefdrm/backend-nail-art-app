import { formatJakartaLong } from "../utils/datetime.js";
import { STUDIO_NAME } from "../utils/studio.js";
import type { BookingRow } from "./booking.dto.js";

/**
 * The text a customer sends to the studio to confirm their booking. It is sent from the customer's own
 * WhatsApp, so it needs no phone number.
 */
export function ownerConfirmationMessage(row: BookingRow): string {
  return (
    `Halo ${STUDIO_NAME}, saya ${row.customerName} ingin konfirmasi booking ${row.bookingCode}: ` +
    `${row.service.name}, ${formatJakartaLong(row.startAt)}. Terima kasih.`
  );
}
