export const processing = "Pengiriman sedang diproses sejak ";
export const uncertain = "Hasil kirim belum diketahui. Periksa riwayat Resend sebelum mengonfirmasi; jangan kirim ulang.";
export function receiptPending(message: string) { return message.startsWith(processing) || message === uncertain; }
export function canReconcile(message:string, now = Date.now()) {
  return message === uncertain || (message.startsWith(processing) && now - Date.parse(message.slice(processing.length)) > 300_000);
}
