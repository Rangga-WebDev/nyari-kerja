import type { JobListing } from "@/types/career";
import { semanticAudit } from "@/lib/geminiClient";
import { assess, auditFingerprint, compareCV } from "@/lib/radar";
import { activeResume, agentRoute, checked, idOf, preferences, Problem } from "@/lib/supabaseServer";
import { reviewCurrentCV } from "@/lib/resumeStore";
import { consultantBatch } from "@/lib/agents";

export const POST = agentRoute("consultant",async (ctx,data)=>{
  if(data.action==="review-cv") return reviewCurrentCV(ctx,data);
  if(data.action==="batch") {const [cv,p]=await Promise.all([activeResume(ctx),preferences(ctx)]);return consultantBatch(ctx,p,cv);}
  if(data.action!==undefined && data.action!=="compare")throw new Problem("Aksi konsultan tidak dikenal.");
  const id=idOf(data.jobId);
  const mine=()=>ctx.db.from("jobs");
  const [cv,p,j]=await Promise.all([activeResume(ctx),preferences(ctx),mine().select("*").eq("user_id",ctx.uid).eq("id",id).maybeSingle<JobListing>().then(checked)]);
  if (!j) throw new Problem("Lowongan tidak ditemukan.",404);
  const key=await auditFingerprint(j,cv,p);
  if (j.audit_key===key && j.match_score!==null) return {count:0,summary:`Audit tersimpan (${j.audit_engine}); tidak memakai kuota baru.`};
  const lock=crypto.randomUUID();
  const claimed:unknown=checked(await ctx.db.rpc("claim_daily_audit",{target:id,fingerprint:key,token:lock}));
  if(claimed==="cached")return {count:0,summary:"Audit tersimpan; tidak memakai kuota baru."};
  if(claimed==="busy")throw new Problem("Audit sedang diproses di tab lain. Buka kembali hasilnya.",409);
  if(claimed!=="claimed")throw new Problem("Tidak dapat memesan audit. Gemini tidak dipanggil.",503);
  try {
    const {value,engine,note}=await semanticAudit(j,cv.parsed_profile,p.full_name);
    const audit=compareCV(j,cv.parsed_profile,p,value);
    // A chosen card that passes the threshold moves to "Lolos Konsultan", like the batch.
    const promote=j.kanban_status==="scouted"&&j.decision!=="skipped"&&audit.match_score!>=p.min_match_score&&assess(j,p).geo.kind!=="restricted";
    const updated=checked(await mine().update({...audit,...(promote?{kanban_status:"qualified"}:{}),audit_key:key,audit_engine:engine,audit_resume_id:cv.id,audit_lock:null,audit_lock_until:null})
      .eq("user_id",ctx.uid).eq("id",id).eq("audit_lock",lock).eq("kanban_status",j.kanban_status).select("id"));
    if (!updated?.length) throw new Problem("Hasil audit sudah berubah. Muat ulang kartu.",409);
    return {count:1,jobId:id,summary:`Audit pilihan Anda: ${audit.match_score}%, ${engine}.${promote?" Lolos ke tahap Lolos Konsultan.":""} ${note}`.trim()};
  } catch(e) {
    checked(await mine().update({audit_lock:null,audit_lock_until:null}).eq("user_id",ctx.uid).eq("id",id).eq("audit_lock",lock));
    throw e;
  }
});
