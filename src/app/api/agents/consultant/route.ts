import { BATCH, type JobListing } from "@/types/career";
import { auditJob, prefilter } from "@/lib/matchingEngine";
import { semanticAudit } from "@/lib/geminiClient";
import { activeResume, agentRoute, checked, idOf, preferences } from "@/lib/supabaseServer";

export const POST = agentRoute("consultant", async (ctx, data) => {
  const [cv,prefs] = await Promise.all([activeResume(ctx), preferences(ctx)]);
  const targeted = data.jobId !== undefined;
  let q = ctx.db.from("jobs").select("*").eq("user_id", ctx.uid);
  q = targeted ? q.eq("id",idOf(data.jobId)).in("kanban_status",["scouted","qualified","queued"]) : q.eq("kanban_status","scouted").is("match_score",null);
  const jobs = checked(await q.order("created_at").limit(BATCH).returns<JobListing[]>()) ?? [];
  let passed = 0, review = 0, low = 0;
  const engines = new Set<string>();
  for (const j of jobs) {
    const compatible = prefilter([j],prefs).length > 0;
    const { value, engine } = compatible ? await semanticAudit(j, cv.parsed_profile) : { value:undefined,engine:"filter lokal" };
    engines.add(engine);
    const audit = auditJob(j, cv.parsed_profile, prefs, value);
    const ok = compatible && audit.match_score! >= prefs.min_match_score;
    if (!compatible) { audit.consultant_verdict="Kurang Cocok";audit.consultant_summary="Lowongan tidak memenuhi filter preferensi yang sekarang."; }
    let update = ctx.db.from("jobs").update({ ...audit, kanban_status: ok ? (j.kanban_status === "queued" ? "queued" : "qualified") : "scouted", updated_at: new Date().toISOString() }).eq("user_id",ctx.uid).eq("id",j.id).eq("kanban_status",j.kanban_status);
    if (!targeted) update = update.is("match_score",null);
    const changed = checked(await update.select("id"));
    if (changed?.length) { if (ok) passed++; else if (audit.consultant_verdict === "Perlu Review") review++; else low++; }
  }
  return { count: passed + review + low, summary: `${passed} lolos, ${review} perlu review, ${low} kurang cocok.${engines.size ? ` Penilaian: ${[...engines].join(", ")}.` : ""}` };
});
