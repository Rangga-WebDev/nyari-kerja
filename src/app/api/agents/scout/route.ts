import { BATCH } from "@/types/career";
import { manualListing } from "@/lib/manual";
import { prefilter } from "@/lib/matchingEngine";
import { source } from "@/lib/feeds";
import { agentRoute, checked, preferences, Problem } from "@/lib/supabaseServer";

export const POST = agentRoute("scout", async (ctx, data) => {
  const prefs = await preferences(ctx);
  const names = ["Remotive", "Arbeitnow"] as const;
  const failed: string[] = [];
  let listings;
  if ("manual" in data) {
    try { listings = [await manualListing(data.manual)]; } catch (e) { throw new Problem(e instanceof Error ? e.message : "Periksa isian lowongan."); }
  } else {
    const results = await Promise.allSettled(names.map(source));
    listings = results.flatMap((r, i) => { if (r.status === "fulfilled") return r.value; failed.push(names[i]); return []; });
    if (failed.length === names.length) throw new Problem("Kedua sumber belum tersedia. Coba lagi atau tambahkan lowongan manual.", 503);
  }
  const filtered = prefilter(listings, prefs);
  const added: string[] = [];
  for (let i = 0; i < filtered.length && added.length < BATCH; i += 20) {
    const candidates = filtered.slice(i, i + 20);
    const existing = checked(await ctx.db.from("jobs").select("external_url").eq("user_id", ctx.uid).in("external_url", candidates.map(x => x.external_url)));
    const fresh = prefilter(candidates, prefs, (existing ?? []).map(r => r.external_url)).slice(0, BATCH - added.length);
    if (!fresh.length) continue;
    const rows = checked(await ctx.db.from("jobs").upsert(fresh.map(j => ({ ...j, user_id: ctx.uid })), { onConflict: "user_id,external_url", ignoreDuplicates: true }).select("id"));
    added.push(...(rows ?? []).map(r => r.id));
  }
  return { count: added.length, jobId: data.manual ? added[0] : undefined, partial: !!failed.length,
    summary: `${listings.length} lowongan diperiksa; ${filtered.length} sesuai filter, ${added.length} baru disimpan.${failed.length ? ` ${failed.join(", ")} tidak tersedia.` : ""}${data.manual && !added.length ? " Periksa filter atau duplikat di Pelacak Kerja." : ""}` };
});
