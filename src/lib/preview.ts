import { BATCH, defaultPrefs, emptyState, type Agent, type JobApplication, type JobListing, type Listing, type Report, type WorkState } from "@/types/career";
import { auditJob, draftFor, makeJob, parseProfile, prefilter, qualified, utcDay } from "./matchingEngine";
import { manualListing } from "./manual";

export const previewKey = "karirpilot:pratinjau:v1";
const examples: Listing[] = [
  ["Frontend Developer", "Studio Lajur", "Kembangkan antarmuka layanan publik dengan React, TypeScript, CSS, dan Git. Minimal 3 tahun pengalaman. Bahasa Indonesia."],
  ["UI Engineer", "Ruang Aksara", "Bangun design system dengan React, Figma dan CSS. Bekerja bersama tim produk. Bahasa Inggris."],
  ["Data Analyst", "Atlas Pangan", "Wajib menguasai Python, SQL, Tableau dan Power BI serta 6 tahun pengalaman analisis data. Bahasa Inggris."],
  ["Frontend Developer", "Teras Digital", "Rawat komponen React dan TypeScript serta tingkatkan Accessibility. Minimal 3 tahun pengalaman."],
  ["Frontend Developer", "Koperasi Pijar", "Bangun aplikasi anggota dengan React dan CSS. Minimal 2 tahun pengalaman."],
].map(([title,company,description],i) => ({ title,company,description,external_url:`https://karir.example/posisi/${i+1}`,source_name:"Contoh pratinjau",work_mode:"WFH / Remote",location:i % 2 ? "Remote Global" : "Jakarta, Indonesia",salary_text:"Rp 12.000.000 / bulan",hr_email:i === 0 ? "rekrutmen@studio.example" : "" }));
function packet(j: JobListing,s: WorkState): JobApplication {
  return { ...draftFor(j,s.resume!.parsed_profile,s.prefs), id:crypto.randomUUID(),job_id:j.id,execution_method:"copilot_kit",delivery_status:j.hr_email ? "ready" : "needs_captcha",applied_at:null,error_message:"",created_at:new Date().toISOString() };
}
export function newPreview() {
  const s = emptyState();
  s.prefs = { ...defaultPrefs,full_name:"Nadia Putri",target_roles:["Frontend","UI Engineer","Data Analyst"] };
  s.resume = { id:crypto.randomUUID(),file_name:"CV contoh Nadia",file_path:"",parsed_profile:parseProfile("Frontend developer yang merancang antarmuka layanan publik yang mudah diakses.\nKeahlian: React, TypeScript, CSS, Git, Figma, Accessibility\nPengalaman: 4 tahun sebagai Frontend Developer di tim produk digital\nPendidikan: S1 Informatika\nBahasa: Indonesia dan Inggris") };
  s.jobs = examples.slice(3).map((listing,i) => {
    const j = makeJob(listing);
    Object.assign(j,auditJob(j,s.resume!.parsed_profile,s.prefs));
    j.kanban_status = i ? "interview" : "qualified";
    return j;
  });
  s.applications.push({ ...packet(s.jobs[1],s),delivery_status:"sent",applied_at:new Date(Date.now()-86400000).toISOString() });
  s.logs = [{ id:crypto.randomUUID(),agent_name:"consultant",status:"completed",items_processed:2,summary_message:"Contoh awal: dua lowongan sudah diaudit oleh konsultan lokal.",created_at:new Date().toISOString() }];
  return s;
}
export async function previewAgent(initial: WorkState, agent: Agent, data: Record<string, unknown> = {}) {
  const s = structuredClone(initial);
  let count = 0, summary = "", jobId: string | undefined;
  if (agent === "scout") {
    const candidates = data.manual ? [await manualListing(data.manual)] : examples;
    const fresh = prefilter(candidates,s.prefs,s.jobs.map(j => j.external_url)).slice(0,BATCH).map(makeJob);
    s.jobs.unshift(...fresh); count = fresh.length; jobId = data.manual ? fresh[0]?.id : undefined;
    summary = `${candidates.length} lowongan diperiksa, ${count} baru setelah filter dan deduplikasi.`;
  } else {
    if (!s.resume) throw new Error("Simpan CV sebelum menjalankan agen.");
    const subset = s.jobs.filter(j => !data.jobId || j.id === data.jobId);
    if (agent === "consultant") {
      let pass = 0, review = 0;
      for (const j of subset.filter(j => data.jobId ? ["scouted","qualified","queued"].includes(j.kanban_status) : j.kanban_status === "scouted" && j.match_score === null).slice(0,BATCH)) {
        Object.assign(j,auditJob(j,s.resume.parsed_profile,s.prefs));
        if (!prefilter([j],s.prefs).length) { j.consultant_verdict="Kurang Cocok";j.consultant_summary="Lowongan tidak memenuhi filter preferensi yang sekarang.";j.kanban_status="scouted"; }
        else if (qualified(j,s.prefs)) { if (j.kanban_status !== "queued") j.kanban_status = "qualified"; pass++; }
        else { j.kanban_status = "scouted";if (j.consultant_verdict === "Perlu Review") review++; }
        count++;
      }
      summary = `${pass} lolos, ${review} perlu review, ${count-pass-review} kurang cocok. Penilaian: mesin lokal.`;
    } else {
      let marked = 0;
      for (const j of subset.filter(j => j.kanban_status === "qualified" || (data.jobId && j.kanban_status === "queued")).slice(0,BATCH)) {
        if (data.action !== "confirm" && (!qualified(j,s.prefs) || !prefilter([j],s.prefs).length)) { if (data.jobId) throw new Error("Lowongan tidak memenuhi ambang atau preferensi aktif."); continue; }
        let a = s.applications.find(a => a.job_id === j.id);
        if (!a) { a = packet(j,s); s.applications.unshift(a); }
        if (a.delivery_status === "sent") continue;
        j.kanban_status = "queued";
        const simulate = data.action === "confirm" || data.action === "send" || (!data.action && s.prefs.applier_mode === "auto_email" && j.hr_email);
        if (simulate) {
          if (s.applications.filter(a => a.applied_at?.startsWith(utcDay())).length >= s.prefs.max_daily_applications) {
            if (data.jobId) throw new Error("Batas lamaran hari ini (UTC) sudah tercapai."); 
          } else {
            a.delivery_status = "sent"; a.applied_at = new Date().toISOString(); j.kanban_status = "applied"; marked++;
          }
        }
        count++;
      }
      summary = `${count} paket lamaran diproses; ${marked} ditandai dilamar dalam simulasi. Tidak ada email dikirim.`;
    }
  }
  s.logs.unshift({ id:crypto.randomUUID(),agent_name:agent,status:"completed",items_processed:count,summary_message:summary,created_at:new Date().toISOString() });
  return { state:s, report:{ count, summary, jobId } satisfies Report };
}
