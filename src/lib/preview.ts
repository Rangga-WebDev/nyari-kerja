import { emptyState, type Agent, type JobApplication, type JobListing, type Listing, type Report, type WorkState } from "@/types/career";
import { makeJob, parseProfile, validEmail } from "./matchingEngine";
import { assess, auditFingerprint, combineListings, compareCV, dayAt, expired, isApplied, linksOf } from "./radar";
import { manualListing } from "./manual";
import { assembleReview, coachExcerpts, coachKey, coachTarget, localCoaching } from "./cvCoach";
import { prepareKit } from "./applicationKit";
import { applyCandidates, autoSendable, bands, bandText, freeSlots, kitStatus, planAudits } from "./pipeline";
import { receiptPending } from "./deliveryState";

export const previewKey = "karirpilot:pratinjau:v1";
const samples = [
  ["Frontend Developer","Studio Lajur","Jakarta, Indonesia","React, TypeScript, CSS, Git. Minimal 3 tahun pengalaman."],
  ["UI Engineer","Ruang Aksara","Remote Global","Bangun design system dengan React dan Figma."],
  ["Data Analyst","Atlas Pangan","APAC","Analisis data dengan Python, SQL, dan Tableau."],
  ["Frontend Developer","Teras Digital","Jakarta, Indonesia","Tingkatkan Accessibility pada komponen React dan TypeScript."],
  ["Frontend Developer","Koperasi Pijar","Indonesia","Bangun aplikasi anggota dengan React dan CSS."],
  ["Frontend Developer","Cakra Media","US residents only","Kembangkan produk untuk pelanggan di Amerika Serikat."],
  ["Data Analyst","Sagara Data","Tidak dicantumkan","Uraikan tren operasional memakai SQL dan Excel."],
  ["UI Engineer","Pustaka Awan","Worldwide","Merancang antarmuka web inklusif. English required."],
  ["Frontend Developer","Kertas Biru","Indonesia","Rawat sistem pembayaran dengan JavaScript."],
];
function examples(now:number):Listing[] {
  const rows=samples.map(([title,company,location,description],i)=>({
    title,company,description,location,external_url:`https://karir.example/posisi/${i+1}`,source_name:"Portal contoh",
    work_mode:"WFH / Remote",salary_text:i%3===0?"Rp 12.000.000 / bulan":"Tidak dicantumkan",hr_email:i===3?"rekrutmen@teras.example":"",
    published_at:i===6?null:new Date(now-(i===7?4*86400000:0)).toISOString(),
    deadline_at:i===0?new Date(now+86400000).toISOString():null,
  }));
  return [...rows,{...rows[0],source_name:"Karier perusahaan contoh",external_url:"https://studio.example/karier/frontend"}];
}
export function newPreview(withCV=false) {
  const s=emptyState(),now=Date.now();
  s.prefs={...s.prefs,full_name:"Nadia Putri",target_roles:["Frontend","UI Engineer","Data Analyst"]};
  if(withCV) s.resume={id:crypto.randomUUID(),file_name:"CV contoh Nadia",file_path:"",parsed_profile:parseProfile("Frontend developer yang merancang antarmuka layanan publik yang mudah diakses.\nKeahlian: React, TypeScript, CSS, Git, Figma, Accessibility\nPengalaman: 4 tahun sebagai Frontend Developer di tim produk digital\nPendidikan: S1 Informatika\nBahasa: Indonesia dan Inggris")};
  s.jobs=combineListings(examples(now)).map(makeJob);
  s.logs=[{id:crypto.randomUUID(),agent_name:"scout",run_kind:"scan",status:"completed",items_processed:s.jobs.length,summary_message:"Radar contoh diperbarui tanpa CV, tanpa AI, dan tanpa pengiriman.",created_at:new Date(now).toISOString()}];
  return s;
}
export async function previewAgent(initial:WorkState,agent:Agent,data:Record<string,unknown>={}) {
  const s=structuredClone(initial);
  let count=0,summary="",jobId:string|undefined,stats:Record<string,number>|undefined;
  if(agent==="scout") {
    const seed=Date.parse(s.logs.at(-1)?.created_at??new Date().toISOString());
    const candidates=data.manual ? [await manualListing(data.manual)] : examples(seed).filter(j=>!assess(j,s.prefs).reject);
    for (const candidate of combineListings(candidates)) {
      const existing=s.jobs.find(j=>linksOf(j).some(l=>l.external_url===candidate.external_url));
      if(existing){if(data.manual)jobId=existing.id;continue;}
      const j=makeJob(candidate);s.jobs.unshift(j);if(data.manual)jobId=j.id;count++;
    }
    if(data.manual&&jobId)Object.assign(s.jobs.find(j=>j.id===jobId)!,{decision:"saved",seen_at:new Date().toISOString()});
    summary=`${candidates.length} iklan contoh diperiksa; ${count} baru disimpan. Tanpa AI.`;
  } else if(agent==="consultant"&&data.action==="review-cv") {
    if(!s.resume||s.resume.id!==data.resumeId)throw new Error("Simpan atau pilih CV aktif terlebih dahulu.");
    if(data.consent!==true)throw new Error("Pilih Tinjau CV saya untuk meninjau profil.");
    const target=coachTarget(data.target),key=await coachKey(s.resume,target),p=s.resume.parsed_profile;
    if(p._review?.key===key)summary="Ulasan CV tersimpan; tidak memakai kuota baru.";
    else {
      const e=coachExcerpts(p,target,s.prefs.full_name);
      p._review=assembleReview(p,e,localCoaching(e,target),{key,target,engine:"mesin lokal",note:"Pratinjau tidak menghubungi Gemini."});
      p._rev=crypto.randomUUID();count=1;summary="Ulasan CV siap (mesin lokal). Profil asli belum diubah.";
    }
  } else if(agent==="consultant"&&data.action==="batch") {
    if(!s.resume)throw new Error("Simpan CV di menu CV & Preferensi terlebih dahulu.");
    const plan=await planAudits(s.jobs,s.resume,s.prefs,0);
    for(const r of plan.rows)Object.assign(s.jobs.find(j=>j.id===r.job.id)!,r.audit,{audit_engine:r.engine,audit_resume_id:s.resume.id,
      audit_key:r.fresh?null:r.job.audit_key,kanban_status:r.qualified?"qualified":"scouted"});
    const fresh=plan.rows.filter(r=>r.fresh),qualified=plan.rows.filter(r=>r.qualified).length,b=bands(fresh.map(r=>r.audit.match_score!),s.prefs.min_match_score);
    count=fresh.length;stats={analyzed:fresh.length,qualified,gemini:0,...b};
    summary=!fresh.length&&!qualified?"Tidak ada lowongan baru untuk dinilai. Kuota AI tidak terpakai.":`${fresh.length} lowongan dinilai (${bandText(b)}); ${qualified} lolos ambang ${s.prefs.min_match_score}%. Tanpa kuota Gemini (pratinjau).`;
  } else if(agent==="consultant") {
    if(!s.resume)throw new Error("Simpan CV hanya jika ingin membandingkan satu lowongan.");
    const j=s.jobs.find(x=>x.id===data.jobId);if(!j)throw new Error("Pilih satu lowongan untuk dibandingkan.");
    const key=await auditFingerprint(j,s.resume,s.prefs);jobId=j.id;
    if(j.audit_key===key)summary="Audit tersimpan; tidak memakai kuota baru.";
    else {
      const audit=compareCV(j,s.resume.parsed_profile,s.prefs);
      const promote=j.kanban_status==="scouted"&&j.decision!=="skipped"&&audit.match_score!>=s.prefs.min_match_score&&assess(j,s.prefs).geo.kind!=="restricted";
      Object.assign(j,audit,{audit_key:key,audit_engine:"mesin lokal",audit_resume_id:s.resume.id},promote?{kanban_status:"qualified"}:{});
      count=1;summary=`Audit pilihan Anda: ${j.match_score}%, mesin lokal.${promote?" Lolos ke tahap Lolos Konsultan.":""}`;}
  } else {
    const now=Date.now(),day=dayAt(now,s.prefs.time_zone),stamp=new Date(now).toISOString();
    const job=(id:unknown)=>s.jobs.find(j=>j.id===id);
    const deliver=(a:JobApplication,j:JobListing)=>{Object.assign(a,{delivery_status:"sent",applied_at:stamp,error_message:"",execution_method:"auto_email",provider_ref:"simulasi"});j.kanban_status="applied";};
    const emailReady=(a:JobApplication)=>{const j=job(a.job_id);return !!j&&a.delivery_status==="ready"&&!a.error_message&&validEmail(j.hr_email)&&j.decision!=="skipped"&&!isApplied(j);};
    if(!s.resume)throw new Error("Simpan CV di menu CV & Preferensi terlebih dahulu.");
    if(data.action==="prepare") {
      const j=job(data.jobId);
      if(!j)throw new Error("Pilih satu lowongan untuk draf.");
      jobId=j.id;
      if(s.applications.some(a=>a.job_id===j.id))summary="Paket tersimpan dibuka; suntingan Anda tidak ditimpa.";
      else {
        if(isApplied(j)||j.decision==="skipped"||expired(j,now,s.prefs.time_zone))throw new Error("Pilih lowongan aktif yang belum dilewati atau dilamar.");
        s.applications.unshift({...prepareKit(j,s.resume.parsed_profile,s.prefs),id:crypto.randomUUID(),job_id:j.id,execution_method:"copilot_kit",delivery_status:kitStatus(j),
          error_message:"",applied_at:null,created_at:stamp});
        if(j.kanban_status==="scouted"||j.kanban_status==="qualified")j.kanban_status="queued";
        count=1;summary="Paket lamaran siap di Antrean Lamar (surat: mesin lokal). Belum ada yang dikirim.";
      }
    } else if(data.action==="run") {
      const slots=freeSlots(s.applications.filter(a=>a.agent_day===day).map(a=>a.agent_slot),s.prefs.max_daily_applications);
      const candidates=applyCandidates(s.jobs,new Set(s.applications.map(a=>a.job_id)),s.prefs,now);
      let portal=0,sent=0;
      for(const j of candidates.slice(0,slots.length)) {
        s.applications.unshift({...prepareKit(j,s.resume.parsed_profile,s.prefs),id:crypto.randomUUID(),job_id:j.id,execution_method:"copilot_kit",delivery_status:kitStatus(j),
          error_message:"",applied_at:null,created_at:stamp,agent_day:day,agent_slot:slots.shift()});
        j.kanban_status="queued";count++;if(kitStatus(j)==="needs_captcha")portal++;
      }
      if(s.prefs.applier_mode==="auto_email")for(const a of s.applications)if(autoSendable(a,job(a.job_id),s.prefs,day,now)){deliver(a,job(a.job_id)!);sent++;}
      const waiting=candidates.length-count;stats={prepared:count,sent,failed:0,uncertain:0,portal,waiting,capLeft:slots.length};
      summary=[`${count} paket lamaran disiapkan (${slots.length} sisa kuota hari ini).`,waiting?`${waiting} lowongan lolos menunggu kuota berikutnya.`:"",
        s.prefs.applier_mode==="auto_email"?`${sent} email terkirim otomatis (simulasi, tidak ada email sungguhan).`:count?"Menunggu persetujuan Anda di Antrean Lamar.":"",
        portal?`${portal} lowongan lewat portal: gunakan Lamar 1-Klik.`:""].filter(Boolean).join(" ");
    } else if(data.action==="send") {
      const a=s.applications.find(x=>x.job_id===data.jobId),j=job(data.jobId);
      if(!a||!j)throw new Error("Siapkan paket lamaran untuk lowongan ini terlebih dahulu.");
      if(!validEmail(j.hr_email))throw new Error("Lowongan ini tidak mencantumkan email HR. Gunakan Lamar 1-Klik lewat portal.");
      if(receiptPending(a.error_message))throw new Error("Pengiriman sebelumnya belum pasti. Konfirmasi atau izinkan kirim ulang.");
      jobId=j.id;if(a.delivery_status!=="sent"){deliver(a,j);count=1;}
      summary=`Simulasi: lamaran ke ${j.hr_email} tercatat terkirim. Tidak ada email sungguhan.`;
    } else if(data.action==="send-all") {
      for(const a of s.applications.filter(emailReady)){deliver(a,job(a.job_id)!);count++;}
      summary=count?`Simulasi: ${count} lamaran tercatat terkirim. Tidak ada email sungguhan.`:"Tidak ada paket siap kirim yang mencantumkan email HR.";
    } else if(data.action==="test") {count=1;summary="Simulasi: email uji tidak benar-benar dikirim di pratinjau.";}
    else throw new Error("Aksi Auto-Applier tidak dikenal.");
  }
  s.logs.unshift({id:crypto.randomUUID(),agent_name:agent,run_kind:agent==="scout"?(data.manual?"manual":"scan"):agent==="consultant"&&data.action!=="review-cv"?"audit":null,status:"completed",items_processed:count,summary_message:summary,created_at:new Date().toISOString()});
  return {state:s,report:{count,summary,jobId,stats} satisfies Report};
}
