import "server-only";
import nodemailer from "nodemailer";
import type { Channel } from "@/types/career";
import { validEmail } from "./matchingEngine";
import { uncertain } from "./deliveryState";

export type Attachment = { filename: string; content: Buffer; contentType: string };
export type Mail = { to: string; subject: string; text: string; fromName: string; replyTo?: string; attachment?: Attachment };
export type Transport = { verify: () => Promise<void>; send: (m: Mail) => Promise<string> };
function gmail() {
  const user = process.env.GMAIL_USER?.trim().toLowerCase() ?? "", pass = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");
  return validEmail(user) && /^[a-z0-9]{16}$/i.test(pass) ? { user, pass } : null;
}
export function channelFor(email: string | undefined): Channel {
  const g = gmail();
  if (!g) return { kind: "none", ready: false, address: "", reason: "Kirim email otomatis belum aktif: isi GMAIL_USER dan GMAIL_APP_PASSWORD di .env.local lalu mulai ulang server. Lamar 1-Klik lewat portal tetap bisa dipakai." };
  // The server mailbox is a personal relay: only the KarirPilot account that owns it may send through it.
  if (email?.trim().toLowerCase() !== g.user) return { kind: "gmail", ready: false, address: "", reason: "Kanal Gmail hanya aktif untuk akun KarirPilot yang emailnya sama dengan GMAIL_USER." };
  return { kind: "gmail", ready: true, address: g.user, reason: "" };
}
export function gmailTransport(): Transport {
  const g = gmail();
  if (!g) throw new Error("Kanal Gmail belum dikonfigurasi.");
  const smtp = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: g.user, pass: g.pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 });
  return {
    verify: async () => { await smtp.verify(); },
    send: async m => {
      const info = await smtp.sendMail({ from: { name: m.fromName.replace(/[\r\n"<>]+/g, " ").trim().slice(0, 100) || g.user, address: g.user },
        to: m.to, replyTo: m.replyTo, subject: m.subject.replace(/[\r\n]+/g, " "), text: m.text, attachments: m.attachment ? [m.attachment] : [] });
      return String(info.messageId ?? "");
    },
  };
}
type SmtpError = { code?: unknown; command?: unknown; responseCode?: unknown; response?: unknown; timeoutType?: unknown };
const fields = (e: unknown): SmtpError => (e && typeof e === "object" ? e : {});
/**
 * down: failed before the message was handed over, and the next message would fail the same way.
 * refused: the server (or a local envelope check) explicitly rejected this message.
 * unknown: nodemailer reports socket errors, timeouts and dropped connections as command "CONN"
 * at any stage, including after the message body was sent, so the email may have been delivered.
 */
export function classify(e: unknown): "down" | "refused" | "unknown" {
  const x = fields(e);
  if (["EAUTH", "EDNS", "ETLS"].includes(String(x.code)) || x.responseCode === 421 || /^(?:EHLO|HELO|LHLO|STARTTLS)$/.test(String(x.command))
    || ["CONNECT_TIMEOUT", "GREETING_TIMEOUT", "UPGRADE_TIMEOUT"].includes(String(x.timeoutType))) return "down";
  if ((typeof x.responseCode === "number" && x.responseCode >= 400) || x.code === "EENVELOPE" || x.code === "EMESSAGE") return "refused";
  return "unknown";
}
export function failureText(e: unknown) {
  const x = fields(e);
  if (x.code === "EAUTH") return "Gmail menolak login. Periksa GMAIL_USER dan GMAIL_APP_PASSWORD (sandi aplikasi 16 huruf).";
  if (typeof x.responseCode === "number") return `Server email menolak (kode ${x.responseCode})${typeof x.response === "string" ? `: ${x.response.slice(0, 160)}` : "."}`;
  if (x.code === "EENVELOPE" || x.code === "EMESSAGE") return "Alamat atau isi email tidak dapat dikirim.";
  return "Tidak dapat terhubung ke Gmail. Periksa koneksi internet, lalu coba lagi.";
}
export type Outcome = { outcome: "sent" | "failed" | "uncertain" | "busy" | "down"; message: string };
export async function sendClaimed(io: { previous: string; claim: () => Promise<boolean>; send: () => Promise<string>;
  finish: (patch: Record<string, unknown>) => Promise<void>; applied: () => Promise<void> }): Promise<Outcome> {
  if (!await io.claim()) return { outcome: "busy", message: "Lamaran ini sedang dikirim atau statusnya sudah berubah." };
  let ref: string;
  try { ref = await io.send(); }
  catch (e) {
    const kind = classify(e), message = failureText(e);
    if (kind === "down") { await io.finish({ error_message: io.previous }); return { outcome: "down", message }; }
    if (kind === "unknown") { await io.finish({ error_message: uncertain }); return { outcome: "uncertain", message: uncertain }; }
    await io.finish({ delivery_status: "failed", error_message: message });
    return { outcome: "failed", message };
  }
  await io.finish({ delivery_status: "sent", applied_at: new Date().toISOString(), error_message: "", execution_method: "auto_email", provider_ref: ref.slice(0, 300) });
  await io.applied();
  return { outcome: "sent", message: "" };
}
