import "server-only";
import { assembleReview, coachExcerpts, coachKey, coachTarget, editedFacts, profileFacts } from "./cvCoach";
import { professionalText } from "./cvEvidence";
import { coachWithGemini } from "./geminiClient";
import { parseProfile } from "./matchingEngine";
import { activeResume, checked, preferences, Problem, type Context } from "./supabaseServer";
import type { Resume, StoredProfile } from "@/types/career";

async function selected(ctx:Context,id:unknown) {
  const cv=await activeResume(ctx);
  if(cv.id!==id)throw new Problem("CV aktif sudah berubah. Muat ulang sebelum melanjutkan.",409);
  return cv;
}
async function replace(ctx:Context,cv:Resume,next:StoredProfile) {
  // Compare a short revision, not the CV JSON (which must never appear in a request URL).
  const stored={...next,_rev:crypto.randomUUID()};
  let q=ctx.db.from("resumes").update({parsed_profile:stored}).eq("user_id",ctx.uid).eq("id",cv.id).eq("is_active",true);
  q=cv.parsed_profile._rev?q.eq("parsed_profile->>_rev",cv.parsed_profile._rev):q.is("parsed_profile->>_rev",null);
  if(!checked(await q.select("id"))?.length)throw new Problem("Profil telah berubah di tab lain. Muat ulang; koreksi Anda belum disimpan.",409);
  return {...cv,parsed_profile:stored};
}
export async function saveCorrection(ctx:Context,data:Record<string,unknown>) {
  const cv=await selected(ctx,data.resumeId);
  if((cv.parsed_profile._rev??null)!==data.revision)throw new Problem("Versi profil sudah berubah. Buka kembali editor untuk memeriksa versi terbaru.",409);
  let facts;
  try {facts=editedFacts(data.profile);}catch(e){throw new Problem(e instanceof Error?e.message:"Profil tidak valid.");}
  if(cv.parsed_profile._edited&&JSON.stringify(facts)===JSON.stringify(profileFacts(cv.parsed_profile)))return cv;
  return replace(ctx,cv,{...facts,_edited:true});
}
export async function reviewCurrentCV(ctx:Context,data:Record<string,unknown>) {
  if(data.consent!==true)throw new Problem("Pilih Tinjau CV saya untuk mengizinkan analisis cuplikan profesional.");
  let target:string;
  try{target=coachTarget(data.target);}catch(e){throw new Problem(e instanceof Error?e.message:"Target tidak valid.");}
  const cv=await selected(ctx,data.resumeId),p=cv.parsed_profile,key=await coachKey(cv,target);
  if(p._review?.key===key && !(data.retryLocal===true&&p._review.engine==="mesin lokal"))
    return {count:0,summary:"Ulasan CV tersimpan; tidak memakai kuota baru."};
  if((p._reviewUntil??0)>Date.now())throw new Problem("Konsultan sedang meninjau CV ini di tab lain.",409);
  const locked=await replace(ctx,cv,{...p,_reviewUntil:Date.now()+120000});
  try {
    let candidate=profileFacts(p);
    if(!p._edited) {
      const row=checked(await ctx.db.from("resumes").select("raw_text").eq("user_id",ctx.uid).eq("id",cv.id).eq("is_active",true).single<{raw_text:string}>());
      if(row?.raw_text)candidate=parseProfile(row.raw_text);
    }
    const prefs=await preferences(ctx);
    const excerpts=coachExcerpts(candidate,target,prefs.full_name);
    const {value,engine,note}=await coachWithGemini(excerpts,professionalText(target,prefs.full_name));
    const review=assembleReview(candidate,excerpts,value,{key,target,engine,note});
    await replace(ctx,locked,{...p,_review:review,_reviewUntil:0});
    return {count:1,summary:`Ulasan CV siap (${engine}). Profil dan berkas asli tidak diubah.`};
  } catch(e) {
    // Release only our lease; never restore an older profile over a concurrent correction.
    checked(await ctx.db.from("resumes").update({parsed_profile:{...p,_rev:crypto.randomUUID(),_reviewUntil:0}}).eq("user_id",ctx.uid).eq("id",cv.id).eq("parsed_profile->>_rev",locked.parsed_profile._rev));
    throw e;
  }
}
