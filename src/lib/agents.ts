import "server-only";
import type { Channel, JobApplication, JobListing, Report, Resume, Stage, UserPreferences } from "@/types/career";
import { checked, Problem, type Context } from "./supabaseServer";
import { auditFingerprint, dayAt, expired, isApplied } from "./radar";
import { applyCandidates, autoSendable, bands, bandText, freeSlots, kitStatus, planAudits } from "./pipeline";
import { hasGemini, letterWithGemini, semanticAudit } from "./geminiClient";
import { letterLanguage, prepareKit } from "./applicationKit";
import { failureText, sendClaimed, type Attachment, type Transport } from "./mailer";
import { processing, receiptPending } from "./deliveryState";
import { validEmail } from "./matchingEngine";

export type MailSetup = { channel: Channel; transport: Transport | null };
type Page<T> = PromiseLike<{ data: T[] | null; error: { code?: string } | null }>;
async function pages<T>(query: (from: number, to: number) => Page<T>) {
  const rows: T[] = [];
  for (let i = 0; ; i += 500) { const batch = checked(await query(i, i + 499)) ?? []; rows.push(...batch); if (batch.length < 500) return rows; }
}
const jobsIn = (ctx: Context, stages: Stage[]) =>
  pages<JobListing>((a, b) => ctx.db.from("jobs").select("*").eq("user_id", ctx.uid).in("kanban_status", stages).order("id").range(a, b));
const allApps = (ctx: Context) => pages<JobApplication>((a, b) => ctx.db.from("applications").select("*").eq("user_id", ctx.uid).order("id").range(a, b));
const stamp = () => new Date().toISOString();

export async function consultantBatch(ctx: Context, p: UserPreferences, cv: Resume): Promise<Report> {
  const ai = hasGemini() ? p.ai_budget : 0;
  const plan = await planAudits(await jobsIn(ctx, ["scouted"]), cv, p, ai, ai ? j => semanticAudit(j, cv.parsed_profile, p.full_name) : undefined);
  // Local-only results keep no cache key, so an explicit "Bandingkan" can still ask Gemini later.
  const items = await Promise.all(plan.rows.map(async r => ({ id: r.job.id, ...r.audit, audit_engine: r.engine, audit_resume_id: cv.id, qualified: r.qualified,
    audit_key: !r.fresh ? r.job.audit_key ?? null : r.engine === "mesin lokal" ? null : await auditFingerprint(r.job, cv, p) })));
  for (let i = 0; i < items.length; i += 100) checked(await ctx.db.rpc("save_audits", { owner_id: ctx.uid, items: items.slice(i, i + 100) }));
  const fresh = plan.rows.filter(r => r.fresh), qualified = plan.rows.filter(r => r.qualified).length, b = bands(fresh.map(r => r.audit.match_score!), p.min_match_score);
  return { count: fresh.length, stats: { analyzed: fresh.length, qualified, gemini: plan.used, ...b },
    summary: !fresh.length && !qualified ? "Tidak ada lowongan baru untuk dinilai. Kuota AI tidak terpakai." :
      `${fresh.length} lowongan dinilai (${bandText(b)}); ${qualified} lolos ambang ${p.min_match_score}%. ${plan.used ? `${plan.used} audit memakai Gemini.` : "Tanpa kuota Gemini."} ${plan.note}`.trim() };
}
async function writeKit(job: JobListing, cv: Resume, p: UserPreferences, ai: boolean) {
  if (ai) {
    const r = await letterWithGemini(job, cv.parsed_profile, letterLanguage(job), p.full_name);
    if (r.value) return { draft: prepareKit(job, cv.parsed_profile, p, r.value.paragraphs), engine: r.engine, unavailable: false };
    return { draft: prepareKit(job, cv.parsed_profile, p), engine: "mesin lokal", unavailable: !!r.unavailable };
  }
  return { draft: prepareKit(job, cv.parsed_profile, p), engine: "mesin lokal", unavailable: false };
}
export async function prepareOne(ctx: Context, jobId: string, p: UserPreferences, cv: Resume): Promise<Report> {
  const [job, existing] = await Promise.all([
    ctx.db.from("jobs").select("*").eq("user_id", ctx.uid).eq("id", jobId).maybeSingle<JobListing>().then(checked),
    ctx.db.from("applications").select("id").eq("user_id", ctx.uid).eq("job_id", jobId).maybeSingle().then(checked),
  ]);
  if (!job) throw new Problem("Lowongan tidak ditemukan.", 404);
  const toQueue = async () => { checked(await ctx.db.from("jobs").update({ kanban_status: "queued", updated_at: stamp() }).eq("user_id", ctx.uid).eq("id", jobId).in("kanban_status", ["scouted", "qualified"])); };
  if (existing) { await toQueue(); return { count: 0, jobId, summary: "Paket yang sudah tersimpan dibuka; suntingan Anda tidak ditimpa." }; }
  if (isApplied(job) || job.decision === "skipped" || expired(job, Date.now(), p.time_zone)) throw new Problem("Pilih lowongan aktif yang belum dilewati atau dilamar.", 409);
  const { draft, engine } = await writeKit(job, cv, p, p.ai_budget > 0 && hasGemini());
  const inserted = checked(await ctx.db.from("applications").upsert({ ...draft, user_id: ctx.uid, job_id: jobId, execution_method: "copilot_kit", delivery_status: kitStatus(job) },
    { onConflict: "job_id", ignoreDuplicates: true }).select("id"));
  if (!inserted?.length && !checked(await ctx.db.from("applications").select("id").eq("user_id", ctx.uid).eq("job_id", jobId).maybeSingle()))
    throw new Problem("Paket belum dapat disimpan atau dibaca. Muat ulang sebelum mencoba lagi.", 409);
  await toQueue();
  return { count: inserted?.length ?? 0, jobId, summary: `Paket lamaran siap di Antrean Lamar (surat: ${engine}). Belum ada yang dikirim.` };
}
async function cvAttachment(ctx: Context, cv: Resume, p: UserPreferences): Promise<Attachment | null> {
  if (!cv.file_path) return null;
  const { data, error } = await ctx.db.storage.from("cv-files").download(cv.file_path);
  if (error || !data) throw new Problem("CV PDF tidak dapat diambil dari penyimpanan. Unggah ulang CV Anda.", 503);
  const name = p.full_name.replace(/[^\p{L}\d .-]+/gu, "").trim().slice(0, 60);
  return { filename: `CV${name ? ` - ${name}` : ""}.pdf`, content: Buffer.from(await data.arrayBuffer()), contentType: "application/pdf" };
}
type Sender = { file: Attachment; send: Transport["send"] };
/** Every precondition is checked, including a Gmail login, before any application row is claimed. */
async function readyToSend(ctx: Context, mail: MailSetup, cv: Resume, p: UserPreferences): Promise<Sender> {
  if (!mail.transport) throw new Problem(mail.channel.reason, 409);
  const file = await cvAttachment(ctx, cv, p);
  if (!file) throw new Problem("Unggah CV dalam format PDF agar dapat dilampirkan ke email.", 409);
  try { await mail.transport.verify(); } catch (e) { throw new Problem(failureText(e), 502); }
  return { file, send: mail.transport.send };
}
function deliver(ctx: Context, a: JobApplication, j: JobListing, p: UserPreferences, { file, send }: Sender) {
  const marker = processing + stamp(), rows = () => ctx.db.from("applications");
  let kit: Pick<JobApplication, "email_subject" | "cover_letter"> | undefined;
  return sendClaimed({ previous: a.error_message,
    // The claim returns the stored letter so an edit saved after the queue was read is what gets sent.
    // provider_ref is selected so an outdated schema fails here, before anything is sent.
    claim: async () => !!(kit = checked(await rows().update({ error_message: marker }).eq("user_id", ctx.uid).eq("id", a.id).eq("error_message", a.error_message)
      .in("delivery_status", ["ready", "failed"]).select("email_subject,cover_letter,provider_ref"))?.[0]),
    send: () => send({ to: j.hr_email, subject: kit!.email_subject, text: kit!.cover_letter, fromName: p.full_name, attachment: file,
      replyTo: validEmail(p.email_contact) ? p.email_contact : undefined }),
    finish: async patch => { checked(await rows().update(patch).eq("user_id", ctx.uid).eq("id", a.id).eq("error_message", marker)); },
    applied: async () => { checked(await ctx.db.from("jobs").update({ kanban_status: "applied", updated_at: stamp() }).eq("user_id", ctx.uid).eq("id", j.id).in("kanban_status", ["scouted", "qualified", "queued"])); },
  });
}
/** Stops at the first uncertain result or channel outage so at most one row needs checking by hand. */
async function sendQueue(ctx: Context, items: { a: JobApplication; j: JobListing }[], p: UserPreferences, sender: Sender) {
  const t = { sent: 0, failed: 0, uncertain: 0, busy: 0, stop: "" };
  for (const { a, j } of items) {
    const r = await deliver(ctx, a, j, p, sender);
    if (r.outcome === "down" || r.outcome === "uncertain") { if (r.outcome === "uncertain") t.uncertain++; t.stop = r.message; break; }
    t[r.outcome]++;
  }
  return t;
}
export async function applierRun(ctx: Context, p: UserPreferences, cv: Resume, mail: MailSetup): Promise<Report> {
  const now = Date.now(), day = dayAt(now, p.time_zone);
  const [jobs, apps] = await Promise.all([jobsIn(ctx, ["qualified"]), allApps(ctx)]);
  const slots = freeSlots(apps.filter(a => a.agent_day === day).map(a => a.agent_slot), p.max_daily_applications);
  const candidates = applyCandidates(jobs, new Set(apps.map(a => a.job_id)), p, now);
  let ai = p.ai_budget > 0 && hasGemini() ? p.ai_budget : 0, prepared = 0, portal = 0, gemini = 0;
  for (const job of candidates) {
    if (!slots.length) break;
    const kit = await writeKit(job, cv, p, ai > 0);
    if (ai > 0) { ai = kit.unavailable ? 0 : ai - 1; if (kit.engine !== "mesin lokal") gemini++; }
    let placed = false;
    while (slots.length && !placed) {
      const slot = slots.shift()!;
      const { error } = await ctx.db.from("applications").insert({ ...kit.draft, user_id: ctx.uid, job_id: job.id, execution_method: "copilot_kit",
        delivery_status: kitStatus(job), agent_day: day, agent_slot: slot });
      if (!error) placed = true;
      else if (error.code !== "23505") checked({ data: null, error });
      // Another tab or the worker took this slot; otherwise the job already has a kit.
      else if (!`${error.message} ${error.details}`.includes("agent_slot")) { slots.unshift(slot); break; }
    }
    if (!placed) continue;
    prepared++; if (kitStatus(job) === "needs_captcha") portal++;
    checked(await ctx.db.from("jobs").update({ kanban_status: "queued", updated_at: stamp() }).eq("user_id", ctx.uid).eq("id", job.id).eq("kanban_status", "qualified"));
  }
  const waiting = Math.max(0, candidates.length - prepared), notes: string[] = [];
  let sent = 0, failed = 0, unsure = 0;
  if (p.applier_mode === "auto_email") {
    const queued = new Map((await jobsIn(ctx, ["queued"])).map(j => [j.id, j]));
    const queue = (await allApps(ctx)).filter(a => autoSendable(a, queued.get(a.job_id), p, day, now)).map(a => ({ a, j: queued.get(a.job_id)! }));
    let sender: Sender | null = null;
    if (queue.length) try { sender = await readyToSend(ctx, mail, cv, p); }
      catch (e) { notes.push(`${queue.length} paket punya email HR, tetapi belum dikirim: ${e instanceof Error ? e.message : "kanal email belum siap."}`); }
    if (sender) {
      const t = await sendQueue(ctx, queue, p, sender);
      ({ sent, failed, uncertain: unsure } = t);
      if (t.stop) notes.push(`Pengiriman dihentikan: ${t.stop}`);
    }
  }
  const parts = [`${prepared} paket lamaran disiapkan (${slots.length} sisa kuota hari ini${gemini ? `, ${gemini} surat dengan Gemini` : ""}).`];
  if (waiting) parts.push(`${waiting} lowongan lolos menunggu kuota berikutnya.`);
  if (p.applier_mode === "auto_email") parts.push(`${sent} email terkirim otomatis${failed ? `, ${failed} gagal` : ""}${unsure ? `, ${unsure} perlu dicek` : ""}.`);
  else if (prepared) parts.push("Menunggu persetujuan Anda di Antrean Lamar.");
  if (portal) parts.push(`${portal} lowongan lewat portal: gunakan Lamar 1-Klik.`);
  return { count: prepared, partial: failed + unsure > 0 || notes.length > 0, stats: { prepared, sent, failed, uncertain: unsure, portal, waiting, capLeft: slots.length },
    summary: [...parts, ...notes].join(" ") };
}
export async function sendOne(ctx: Context, jobId: string, p: UserPreferences, cv: Resume, mail: MailSetup): Promise<Report> {
  const [job, app] = await Promise.all([
    ctx.db.from("jobs").select("*").eq("user_id", ctx.uid).eq("id", jobId).maybeSingle<JobListing>().then(checked),
    ctx.db.from("applications").select("*").eq("user_id", ctx.uid).eq("job_id", jobId).maybeSingle<JobApplication>().then(checked),
  ]);
  if (!job || !app) throw new Problem("Siapkan paket lamaran untuk lowongan ini terlebih dahulu.", 404);
  if (app.delivery_status === "sent" || isApplied(job)) return { count: 0, jobId, summary: "Lamaran ini sudah tercatat terkirim." };
  if (!validEmail(job.hr_email)) throw new Problem("Lowongan ini tidak mencantumkan email HR. Gunakan Lamar 1-Klik lewat portal.", 409);
  if (receiptPending(app.error_message)) throw new Problem("Pengiriman sebelumnya belum pasti. Periksa folder Terkirim, lalu konfirmasi atau izinkan kirim ulang.", 409);
  const r = await deliver(ctx, app, job, p, await readyToSend(ctx, mail, cv, p));
  if (r.outcome !== "sent") throw new Problem(r.message, r.outcome === "busy" ? 409 : 502);
  return { count: 1, jobId, summary: `Lamaran terkirim ke ${job.hr_email} dengan CV terlampir. Kartu pindah ke Sudah Dilamar.` };
}
export async function sendAll(ctx: Context, p: UserPreferences, cv: Resume, mail: MailSetup): Promise<Report> {
  const jobs = new Map((await jobsIn(ctx, ["scouted", "qualified", "queued"])).map(j => [j.id, j]));
  const queue = (await allApps(ctx)).map(a => ({ a, j: jobs.get(a.job_id)! }))
    .filter(({ a, j }) => j && a.delivery_status === "ready" && !a.error_message && validEmail(j.hr_email) && j.decision !== "skipped").slice(0, 50);
  if (!queue.length) return { count: 0, summary: "Tidak ada paket siap kirim yang mencantumkan email HR." };
  const t = await sendQueue(ctx, queue, p, await readyToSend(ctx, mail, cv, p));
  return { count: t.sent, partial: t.failed + t.uncertain > 0 || !!t.stop, stats: { sent: t.sent, failed: t.failed, uncertain: t.uncertain },
    summary: `${t.sent} lamaran terkirim${t.failed ? `, ${t.failed} gagal` : ""}.${t.stop ? ` Pengiriman dihentikan: ${t.stop}` : ""}` };
}
export async function sendTest(ctx: Context, p: UserPreferences, cv: Resume, mail: MailSetup): Promise<Report> {
  if (!mail.transport) throw new Problem(mail.channel.reason, 409);
  const file = await cvAttachment(ctx, cv, p), sample = (await allApps(ctx)).find(a => a.delivery_status !== "sent");
  try {
    await mail.transport.send({ to: mail.channel.address, fromName: p.full_name, attachment: file ?? undefined,
      subject: `[UJI KarirPilot] ${sample?.email_subject ?? "Kanal email siap"}`,
      text: `Email uji dari KarirPilot. Lamaran sungguhan dikirim dari alamat ini ke HR${file ? " dengan CV PDF terlampir" : "; unggah CV PDF agar bisa dilampirkan"}.\n\n---\n${sample?.cover_letter ?? ""}` });
  } catch (e) { throw new Problem(failureText(e), 502); }
  return { count: 1, summary: `Email uji terkirim ke ${mail.channel.address}. Periksa kotak masuk Anda.` };
}
