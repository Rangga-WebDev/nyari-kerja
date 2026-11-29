import test from "node:test";
import assert from "node:assert/strict";
import { parseProfile } from "../src/lib/matchingEngine";
import { professionalText, workMonths } from "../src/lib/cvEvidence";
import { assembleReview, coachExcerpts, coachKey, editedFacts, groundedPlan, localCoaching, profileFacts } from "../src/lib/cvCoach";
import { auditFingerprint, compareCV } from "../src/lib/radar";
import { newPreview, previewAgent } from "../src/lib/preview";
import { prepareKit } from "../src/lib/applicationKit";

const cv=parseProfile(`Nadia Contoh
E-mail: nadia@example.org | 081234567890
Tentang saya: Staf administrasi yang menangani rekonsiliasi tagihan bulanan.
PROFESSIONAL EXPERIENCE
Staf administrasi | Studio Contoh
Jan 2021 – Des 2023
Merekonsiliasi 80 invoice per bulan memakai Odoo dan MS Excel.
Belum pernah menggunakan Kubernetes.
Technical Skills: Microsoft Excel | Excel | Data Entry | Postgres
Riwayat Pendidikan: D3 Akuntansi
Languages: English (B2), Indonesia
Projects: Menata katalog inventaris.
Portfolio: https://example.org/karya.
Certifications
Kursus perpajakan`);

test("bagian CV dwibahasa, alias skill dan proyek tetap terpisah dari kontak dan sertifikasi",()=>{
  assert.match(cv.summary,/Staf administrasi/);assert.doesNotMatch(cv.summary,/@|0812/);
  assert.ok(cv.experience.includes("Proyek: Menata katalog inventaris."));assert.ok(cv.experience.some(x=>x.includes("80 invoice")));
  assert.doesNotMatch(cv.experience.join(" "),/English|Kursus|https:/);
  assert.deepEqual(cv.education,["D3 Akuntansi"]);assert.ok(cv.languages.includes("English (B2)"));assert.deepEqual(cv.portfolio,["https://example.org/karya"]);
  assert.equal(cv.skills.filter(s=>s==="Excel").length,1);assert.ok(cv.skills.includes("Entri Data"));assert.ok(cv.skills.includes("PostgreSQL"));assert.ok(!cv.skills.includes("Kubernetes"));
  const flat=parseProfile("Ringkasan: Saya membuat laporan operasional. | Keahlian: Excel | Odoo | Pendidikan: D3 Manajemen");
  assert.deepEqual(flat.skills,["Excel","Odoo"]);assert.deepEqual(flat.education,["D3 Manajemen"]);
});
test("audit membaca durasi bulan yang tumpang tindih tanpa menafsirkan bukti kosong sebagai nol tahun",()=>{
  assert.equal(workMonths(["Jan 2021 – Des 2022","07/2022 - 06/2023","Proyek: Jan 2018 - Des 2022"]),30);
  const s=newPreview(),job={...s.jobs[0],title:"Staf administrasi",description:"Minimal 3–5 tahun pengalaman. Wajib menguasai Microsoft Excel dan PostgreSQL. English required."};
  const result=compareCV(job,cv,s.prefs);assert.match(result.consultant_summary,/3 tahun/);assert.match(result.consultant_summary,/36 bulan/);
  assert.ok(result.matched_skills.includes("Excel"));assert.ok(result.matched_skills.includes("PostgreSQL"));
  const noDates=compareCV(job,{...cv,experience:["Menyusun laporan bulanan."]},s.prefs);assert.match(noDates.consultant_summary,/belum bisa dipastikan/);
  assert.doesNotMatch(noDates.consultant_summary,/0 tahun/);
});
test("usulan profil hanya memakai kutipan yang ada, dan tidak mengubah profil saat dibaca",async()=>{
  const e=coachExcerpts(cv,"Administrasi"),plan=localCoaching(e,"Administrasi"),ref=e.find(x=>x.text.includes("Odoo"))!.id;
  const valid={...plan,skillsFromEvidence:[{term:"Odoo",ref}]};
  assert.ok(groundedPlan(valid,e));assert.equal(groundedPlan({...valid,skillsFromEvidence:[{term:"Docker",ref}]},e),false);
  assert.equal(groundedPlan({...valid,priorities:[{field:"education",ref,advice:"Tambahkan penjelasan tentang tugas ini."}]},e),false);
  assert.equal(groundedPlan({...valid,summaryRefs:["rahasia"]},e),false);
  const review=assembleReview(cv,e,valid,{engine:"uji",target:"Administrasi",key:"k",note:""});
  assert.ok(review.suggested.skills.includes("Odoo"));assert.ok(!cv.skills.includes("Odoo"));
  assert.ok(review.highlights.every(h=>e.some(x=>x.text===h.quote)));assert.doesNotMatch(review.suggested.summary,/Docker|Kubernetes/);
  assert.equal(professionalText("Ali memakai validasi di Excel. Kontak ali@example.org; +62 812-3456-7890, https://example.org/pribadi","Ali").includes("validasi"),true);
  assert.doesNotMatch(professionalText("Ali | ali@example.org | +62 812-3456-7890 | linkedin.com/in/test","Ali"),/ali|example|linkedin|812/i);
  const s=newPreview(true),resume=s.resume!,j=s.jobs[0],key=await auditFingerprint(j,resume,s.prefs);
  resume.parsed_profile._review=review;resume.parsed_profile._rev="versi-tes";
  assert.equal(await auditFingerprint(j,resume,s.prefs),key);assert.notDeepEqual(profileFacts(resume.parsed_profile),resume.parsed_profile);
  assert.notEqual(await coachKey(resume,"Analis"),await coachKey(resume,"Koordinator"));
  assert.throws(()=>editedFacts({...cv,portfolio:["javascript:void(0)"]}),/http/);
});
test("konsultan dan pendamping berjalan hanya untuk pilihan pengguna; draf ulang tidak menimpa edit",async()=>{
  let s=newPreview(true);s.prefs.applier_mode="auto_email";const resume=s.resume!,before=profileFacts(resume.parsed_profile),j=s.jobs[0];
  const cmd={action:"review-cv",resumeId:resume.id,target:"Frontend",consent:true};
  await assert.rejects(previewAgent(s,"consultant",{...cmd,consent:false}),/Tinjau/);
  s=(await previewAgent(s,"consultant",cmd)).state;
  assert.deepEqual(profileFacts(s.resume!.parsed_profile),before);assert.equal(s.resume!.parsed_profile._review?.engine,"mesin lokal");
  assert.equal((await previewAgent(s,"consultant",cmd)).report.count,0);
  s=(await previewAgent(s,"applier",{action:"prepare",jobId:j.id})).state;
  assert.equal(s.applications.length,1);const a=s.applications[0];assert.equal(a.delivery_status,"needs_captcha");assert.equal(a.applied_at,null);
  assert.match(a.cover_letter,/Studio Lajur/);assert.match(a.cover_letter,/React/);assert.match(a.email_subject,/Frontend Developer/);
  assert.equal(s.jobs[0].kanban_status,"queued");assert.equal(s.jobs[0].match_score,null);
  a.cover_letter="Surat yang saya ubah.";
  s=(await previewAgent(s,"applier",{action:"prepare",jobId:j.id})).state;assert.equal(s.applications[0].cover_letter,"Surat yang saya ubah.");
  await assert.rejects(previewAgent(s,"applier",{action:"send",jobId:j.id}),/email HR/);
  const independent=prepareKit({...j,description:"Wajib menguasai Kubernetes.",matched_skills:["Kubernetes"]} as typeof j,cv,{full_name:"Nadia",email_contact:"",phone_number:"",portfolio_url:""});
  assert.doesNotMatch(independent.cover_letter,/menguasai Kubernetes/);
});
