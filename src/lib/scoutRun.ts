import "server-only";
import type { Listing, UserPreferences } from "@/types/career";
import { manualListing, record } from "./manual";
import { searchFeeds } from "./feeds";
import { linksOf, radarKey } from "./radar";
import { checked, Problem, type Context } from "./supabaseServer";

export async function collectDaily(ctx:Context,prefs:UserPreferences,manual?:unknown) {
  let matches:Listing[], scanned=1, counts:string[]=[], failures:string[]=[], rejected:Record<string,number>={};
  if (manual !== undefined) {
    try { matches=[await manualListing(manual)]; } catch(e) {throw new Problem(e instanceof Error ? e.message : "Periksa iklan.");}
  } else {
    ({matches,scanned,counts,failures,rejected}=await searchFeeds(prefs));
    if (!counts.length) throw new Problem(`Semua sumber gagal: ${failures.join(", ")}. Data sebelumnya tetap tersimpan.`,503);
  }
  let count=0,jobId:string|undefined;
  for (let i=0;i<matches.length;i+=75) {
    const items=matches.slice(i,i+75).map(j=>({...j,radar_key:radarKey(j),source_links:linksOf(j)}));
    const rows:unknown=checked(await ctx.db.rpc("sync_radar_jobs",{owner_id:ctx.uid,items}));
    if(!Array.isArray(rows)||rows.length!==items.length)throw new Problem("Jawaban penyimpanan radar tidak lengkap.",503);
    for(const row of rows){
      if(!record(row)||typeof row.job_id!=="string"||typeof row.is_new!=="boolean")throw new Problem("Format hasil sinkronisasi radar tidak valid.",503);
      if(row.is_new)count++;
      if(manual!==undefined)jobId=row.job_id;
    }
  }
  const why=Object.entries(rejected).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`${k}: ${n}`).join("; ");
  if(manual!==undefined && jobId)checked(await ctx.db.from("jobs").update({decision:"saved",seen_at:new Date().toISOString()}).eq("user_id",ctx.uid).eq("id",jobId));
  return {count,jobId,partial:!!failures.length,summary:`${scanned} iklan diperiksa; ${matches.length} peluang unik dalam hasil, ${count} baru disimpan.${why ? ` Tersaring: ${why}.` : ""}${counts.length ? ` Sesuai/dibaca: ${counts.join("; ")}.` : ""}${failures.length ? ` Tidak tersedia: ${failures.join(", ")}.` : ""}`};
}
