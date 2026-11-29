export const processing = "Pengiriman sedang diproses sejak ";
export const uncertain = "Hasil kirim belum diketahui. Periksa folder Terkirim di email Anda sebelum mengonfirmasi; jangan kirim ulang.";
// Rows written by the earlier Resend sender keep this wording and must stay locked too.
const legacyUncertain = "Hasil kirim belum diketahui. Periksa riwayat Resend sebelum mengonfirmasi; jangan kirim ulang.";
export const isUncertain = (message: string) => message === uncertain || message === legacyUncertain;
export function receiptPending(message: string) { return message.startsWith(processing) || isUncertain(message); }
export function canReconcile(message:string, now = Date.now()) {
  return isUncertain(message) || (message.startsWith(processing) && now - Date.parse(message.slice(processing.length)) > 300_000);
}
