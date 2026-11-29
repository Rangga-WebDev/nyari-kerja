import { BATCH, type JobApplication, type JobListing } from "@/types/career";
import { prefilter, qualified, validEmail } from "@/lib/matchingEngine";
import { smartDraft } from "@/lib/geminiClient";
import { deliver, senderReady } from "@/lib/delivery";
import { activeResume, agentRoute, checked, idOf, preferences, Problem } from "@/lib/supabaseServer";

export const POST = agentRoute("applier", async (ctx, data) => {
  const action = data.action ?? "run";
  if (!["run","prepare","send","confirm"].includes(String(action))) throw new Problem("Aksi lamaran tidak dikenal.");
  const id = data.jobId !== undefined ? idOf(data.jobId) : undefined;
  if (action !== "run" && !id) throw new Problem("Pilih satu lowongan terlebih dahulu.");
  const [cv,prefs] = await Promise.all([activeResume(ctx),preferences(ctx)]);
  const byOwner = () => ctx.db.from("jobs").select("*").eq("user_id",ctx.uid);
  const jobs:JobListing[] = [];
  if (id) jobs.push(...(checked(await byOwner().eq("id",id).limit(1).returns<JobListing[]>()) ?? []));
  else for (let from=0;jobs.length < BATCH;from+=50) {
    const rows = checked(await byOwner().eq("kanban_status","qualified").gte("match_score",prefs.min_match_score).order("created_at").order("id").range(from,from+49).returns<JobListing[]>()) ?? [];
    jobs.push(...rows.filter(j => prefilter([j],prefs).length).slice(0,BATCH-jobs.length));
    if (rows.length<50) break;
  }
  if (id && !jobs.length) throw new Problem("Lowongan tidak ditemukan.",404);
  const engines = new Set<string>();
  const outcomes: string[] = [];
  let count = 0, partial = false;
  for (const j of jobs) {
    if (action !== "confirm" && (!qualified(j,prefs) || !prefilter([j],prefs).length)) {
      if (id) throw new Problem("Lowongan tidak memenuhi ambang atau preferensi aktif. Lamaran tidak diproses.",409);
      continue;
    }
    let app = checked(await ctx.db.from("applications").select("*").eq("user_id",ctx.uid).eq("job_id",j.id).maybeSingle<JobApplication>());
    if (action === "confirm" && !app) throw new Problem("Tidak ada paket lamaran untuk dikonfirmasi.",409);
    if (app?.delivery_status === "sent") {
      checked(await ctx.db.from("jobs").update({kanban_status:"applied",updated_at:new Date().toISOString()}).eq("user_id",ctx.uid).eq("id",j.id).in("kanban_status",["qualified","queued"]));
      outcomes.push("Sudah tercatat, tidak dikirim ulang."); continue;
    }
    if (!["qualified","queued"].includes(j.kanban_status)) {
      if (id) throw new Problem("Pilih lowongan di Lolos Konsultan atau Antrean Lamar.",409);
      continue;
    }
    if (!app) {
      const draft = await smartDraft(j,cv.parsed_profile,prefs);
      engines.add(draft.engine);
      checked(await ctx.db.from("applications").upsert({ user_id:ctx.uid,job_id:j.id,...draft.value, delivery_status:validEmail(j.hr_email) ? "ready" : "needs_captcha" },{ onConflict:"job_id",ignoreDuplicates:true }));
      app = checked(await ctx.db.from("applications").select("*").eq("user_id",ctx.uid).eq("job_id",j.id).single<JobApplication>());
    }
    if (!app) throw new Problem("Draf tidak dapat dibaca.",503);
    checked(await ctx.db.from("jobs").update({ kanban_status:"queued",updated_at:new Date().toISOString() }).eq("user_id",ctx.uid).eq("id",j.id).eq("kanban_status","qualified"));
    count++;
    const automatic = action === "run" && prefs.applier_mode === "auto_email" && senderReady() && validEmail(j.hr_email);
    if (automatic || action === "send" || action === "confirm") {
      try { outcomes.push(await deliver(ctx,j,app,cv,prefs.max_daily_applications,action === "confirm")); }
      catch (e) { if (id || !(e instanceof Problem)) throw e; partial = true; outcomes.push(e.message); }
    } else outcomes.push("Menunggu persetujuan atau konfirmasi pengguna.");
  }
  return { count, partial, summary:`${count} paket lamaran diproses. ${[...new Set(outcomes)].join(" ")}${engines.size ? ` Penyusun: ${[...engines].join(", ")}.` : ""}`.trim() };
});
