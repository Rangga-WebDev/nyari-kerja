import "server-only";
import { createHash } from "node:crypto";
import type { JobApplication, JobListing, Resume } from "@/types/career";
import { validEmail, utcDay } from "./matchingEngine";
import { checked, Problem, type Context } from "./supabaseServer";
import { canReconcile, processing, receiptPending, uncertain } from "./deliveryState";

export function senderReady() {
  return !!process.env.RESEND_API_KEY?.trim() && validEmail(process.env.RESEND_FROM_EMAIL?.trim() ?? "");
}
// A slot's primary key makes the daily cap atomic across tabs and server instances without changing the supplied schema.
export async function takeSlot(uid: string, limit: number, claim: (slot: string) => Promise<boolean>, day = utcDay()) {
  for (let i = 0; i < Math.min(limit,50); i++) {
    const h = createHash("sha256").update(`karirpilot:${uid}:${day}:${i}`).digest("hex");
    const id = `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
    if (await claim(id)) return id;
  }
  throw new Problem("Batas lamaran hari ini (UTC) sudah tercapai. Draf tetap tersimpan.", 409);
}
async function attachment({ db,uid }: Context, resume: Resume) {
  if (resume.file_path) {
    if (!resume.file_path.startsWith(`${uid}/`)) throw new Problem("CV bukan milik akun ini.", 403);
    const { data,error } = await db.storage.from("cv-files").download(resume.file_path);
    if (error || !data || data.size > 3 * 1024 * 1024) throw new Problem("Lampiran CV tidak dapat dibaca; email belum dikirim.", 409);
    return { filename: "CV.pdf", content: Buffer.from(await data.arrayBuffer()).toString("base64") };
  }
  const row = checked(await db.from("resumes").select("raw_text").eq("user_id",uid).eq("id",resume.id).single());
  if (!row?.raw_text) throw new Problem("Teks CV kosong; email belum dikirim.", 409);
  return { filename: "CV.txt", content: Buffer.from(row.raw_text).toString("base64") };
}
export async function deliver(ctx: Context, job: JobListing, app: JobApplication, resume: Resume, limit: number, confirm: boolean) {
  const { db, uid } = ctx;
  if (app.delivery_status === "sent") return "Lamaran ini sudah tercatat; tidak dikirim ulang.";
  const reconciling = receiptPending(app.error_message);
  if (reconciling && !(confirm && canReconcile(app.error_message))) throw new Problem(app.error_message, 409);
  if (!confirm && (!senderReady() || !validEmail(job.hr_email))) return "Email langsung belum tersedia. Gunakan draf email atau paket salin, lalu konfirmasikan setelah benar-benar mengirim.";
  const file = confirm ? null : await attachment(ctx, resume);
  const inFlight = processing + new Date().toISOString();
  const claimed = checked(await db.from("applications").update({ error_message: inFlight }).eq("user_id",uid).eq("job_id",job.id).eq("id",app.id)
    .eq("error_message",app.error_message).neq("delivery_status","sent").select("email_subject,cover_letter").maybeSingle<Pick<JobApplication,"email_subject"|"cover_letter">>());
  if (!claimed) throw new Problem("Lamaran telah berubah atau sedang diproses. Muat ulang antrean.", 409);
  const updateApp = async (values: Partial<JobApplication>) => {
    const changed = checked(await db.from("applications").update(values).eq("user_id",uid).eq("id",app.id).eq("error_message",inFlight).select("id"));
    if (!changed?.length) throw new Problem("Status lamaran telah berubah. Periksa antrean sebelum bertindak.",409);
  };
  const reference = `Memproses lamaran ${job.title} · ${app.id}`;
  let slot: string;
  try {
    const prior = reconciling ? checked(await db.from("agent_runs").select("id").eq("user_id",uid).eq("agent_name","applier").in("status",["running","partial"]).eq("summary_message",reference).limit(1).maybeSingle()) : null;
    slot = prior?.id ?? await takeSlot(uid,limit,async id => {
      const r = await db.from("agent_runs").insert({ id, user_id:uid, agent_name:"applier", status:"running", summary_message:reference });
      if (r.error?.code === "23505") {
        const recycled = checked(await db.from("agent_runs").update({status:"running",summary_message:reference,items_processed:0}).eq("user_id",uid).eq("id",id).eq("status","failed").select("id"));
        return !!recycled?.length;
      }
      checked(r); return true;
    });
  } catch (e) { await updateApp({ error_message:app.error_message }); throw e; }
  const slotLog = async (status: "completed" | "failed" | "partial", summary_message: string) => checked(await db.from("agent_runs").update({ status,summary_message,items_processed:1 }).eq("id",slot).eq("user_id",uid));
  if (!confirm) {
    let accepted: boolean | undefined;
    try {
      const res = await fetch("https://api.resend.com/emails", { method:"POST", cache:"no-store", signal:AbortSignal.timeout(12000),
        headers:{ Authorization:`Bearer ${process.env.RESEND_API_KEY}`, "Content-Type":"application/json","Idempotency-Key":`karirpilot-${app.id}` },
        body: JSON.stringify({ from:process.env.RESEND_FROM_EMAIL?.trim(), to:[job.hr_email], subject:claimed.email_subject.replace(/[\r\n]/g," "), text:claimed.cover_letter, attachments:[file] }) });
      if (res.ok) {
        const receipt = await res.json();
        if (typeof receipt?.id === "string" && receipt.id) accepted = true;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 409) accepted = false;
    } catch { /* An uncertain receipt must not trigger another send. */ }
    if (!accepted) {
      const message = accepted === false ? "Resend menolak pengiriman. Periksa alamat dan konfigurasi, atau gunakan paket salin." : uncertain;
      await updateApp({ delivery_status:"failed", error_message:message });
      await slotLog(accepted === false ? "failed" : "partial",accepted === false ? message : reference);
      throw new Problem(message,502);
    }
  }
  const now = new Date().toISOString();
  await updateApp({ delivery_status:"sent", applied_at:now, execution_method:confirm ? "copilot_kit" : "auto_email", error_message:"" });
  checked(await db.from("jobs").update({ kanban_status:"applied",updated_at:now }).eq("user_id",uid).eq("id",job.id).in("kanban_status",["qualified","queued"]));
  const message = confirm ? "Pengguna mengonfirmasi lamaran sudah dikirim." : "Resend menerima email dan lampiran CV.";
  await slotLog("completed",message);
  return message;
}
