import test from "node:test";
import assert from "node:assert/strict";
import type { JobListing, Listing } from "../src/types/career";
import { newPreview, previewAgent } from "../src/lib/preview";
import { planAudits, qualifies } from "../src/lib/pipeline";
import { groundedLetter, letterLanguage, prepareKit } from "../src/lib/applicationKit";
import { applyEmail } from "../src/lib/matchingEngine";
import { manualListing } from "../src/lib/manual";
import { channelFor, classify, sendClaimed } from "../src/lib/mailer";
import { uncertain } from "../src/lib/deliveryState";

test("konsultan batch: Gemini hanya untuk kandidat kuat, berhenti saat kuota habis, dan meloloskan audit tersimpan",async()=>{
  const s=newPreview(true),cv=s.resume!,calls:string[]=[];
  const ok=await planAudits(s.jobs,cv,s.prefs,2,async j=>{calls.push(j.company);return {value:{skill:100,experience:100,reason:"Bukti langsung.",tip:"Pertahankan."},engine:"gemini-uji",note:""};});
  assert.equal(ok.used,2);assert.equal(ok.rows.filter(r=>r.engine==="gemini-uji").length,2);assert.ok(!calls.includes("Cakra Media"));
  const quota=await planAudits(s.jobs,cv,s.prefs,5,async()=>({engine:"mesin lokal",note:"gemini: HTTP 429.",unavailable:true}));
  assert.equal(quota.used,1);assert.match(quota.note,/429/);assert.ok(quota.rows.every(r=>r.engine==="mesin lokal"));
  assert.equal((await planAudits(s.jobs,cv,s.prefs,0)).used,0);
  const restricted=quota.rows.find(r=>r.job.company==="Cakra Media")!;assert.equal(restricted.qualified,false);
  const stored={...s.jobs.find(j=>j.company==="Studio Lajur")!,match_score:90,audit_resume_id:cv.id} as JobListing;
  const row=(await planAudits([stored],cv,s.prefs,0)).rows[0];assert.equal(row.fresh,false);assert.equal(row.qualified,true);
  assert.equal(qualifies({...stored,match_score:60},s.prefs),false);assert.equal(qualifies({...stored,decision:"skipped"},s.prefs),false);
});
test("autopilot pratinjau: kuota harian per slot, antrean, dan email otomatis hanya untuk paket agen yang punya alamat HR",async()=>{
  let s=newPreview(true);s.prefs={...s.prefs,min_match_score:40,max_daily_applications:2};
  s=(await previewAgent(s,"consultant",{action:"batch"})).state;
  assert.ok(s.jobs.filter(j=>j.kanban_status==="qualified").length>2);assert.equal(s.jobs.find(j=>j.company==="Cakra Media")!.kanban_status,"scouted");
  let r=await previewAgent(s,"applier",{action:"run"});s=r.state;
  assert.equal(r.report.stats!.prepared,2);assert.deepEqual(s.applications.map(a=>a.agent_slot).sort(),[1,2]);
  assert.ok(s.applications.every(a=>s.jobs.find(j=>j.id===a.job_id)!.kanban_status==="queued"&&a.delivery_status!=="sent"));
  r=await previewAgent(s,"applier",{action:"run"});assert.equal(r.report.stats!.prepared,0);assert.ok(r.report.stats!.waiting>0);
  let t=newPreview(true);t.prefs={...t.prefs,min_match_score:40,applier_mode:"auto_email"};
  t=(await previewAgent(t,"consultant",{action:"batch"})).state;t=(await previewAgent(t,"applier",{action:"run"})).state;
  const teras=t.jobs.find(j=>j.company==="Teras Digital")!,kit=t.applications.find(a=>a.job_id===teras.id)!;
  assert.equal(teras.kanban_status,"applied");assert.equal(kit.delivery_status,"sent");assert.equal(kit.execution_method,"auto_email");
  assert.ok(t.applications.some(a=>a.delivery_status==="needs_captcha"));assert.ok(t.applications.filter(a=>a.delivery_status==="sent").length===1);
});
test("surat mengikuti bahasa iklan, memuat kontak, dan surat model ditolak bila mengarang",()=>{
  const en={title:"Frontend Engineer",description:"You will build accessible interfaces with React. Experience with TypeScript is required for this role."};
  assert.equal(letterLanguage(en),"en");assert.equal(letterLanguage({title:"Staf",description:"Kami mencari staf dengan pengalaman dan mampu menggunakan Excel."}),"id");
  const s=newPreview(true),job={...s.jobs[0],...en} as Listing;
  const kit=prepareKit(job,s.resume!.parsed_profile,{full_name:"Nadia",email_contact:"nadia@example.org",phone_number:"0812 000",portfolio_url:""});
  assert.match(kit.cover_letter,/^Dear Studio Lajur Hiring Team,/);assert.match(kit.cover_letter,/Nadia\nnadia@example\.org · 0812 000$/);assert.equal(kit.email_subject,"Application: Frontend Engineer — Nadia");
  const ev=[{id:"P1",text:"Mengolah 40 invoice per bulan memakai Excel."},{id:"K1",text:"Excel, SQL"}];
  const good={paragraphs:["Saya tertarik pada posisi ini karena pekerjaan saya berkaitan erat dengan kebutuhan tim Anda.","Saya mengolah 40 invoice per bulan memakai Excel dan menjaga ketelitian setiap catatan."],refs:["P1"]};
  assert.ok(groundedLetter(good,ev,["Excel","SQL"]));
  assert.ok(!groundedLetter({...good,paragraphs:[...good.paragraphs,"Saya juga menguasai Kubernetes untuk sistem berskala besar."]},ev,["Excel","SQL"]));
  assert.ok(!groundedLetter({...good,paragraphs:["Saya mengolah 400 invoice per bulan memakai Excel setiap hari kerja.",good.paragraphs[0]]},ev,["Excel"]));
  assert.ok(!groundedLetter({...good,refs:["P9"]},ev,["Excel"]));
  assert.ok(!groundedLetter({...good,paragraphs:[good.paragraphs[0],"Detail lengkap ada di https://contoh.id untuk Anda periksa."]},ev,["Excel"]));
  const role={...good,paragraphs:["Saya melamar posisi React Developer di Studio Contoh karena pekerjaan saya selama ini menuntut ketelitian.",good.paragraphs[1]]};
  assert.ok(groundedLetter(role,ev,["Excel"],["React Developer","Studio Contoh"]));
  assert.ok(!groundedLetter({...role,paragraphs:[...role.paragraphs,"Saya juga terbiasa membangun antarmuka dengan React setiap hari."]},ev,["Excel"],["React Developer","Studio Contoh"]));
});
test("email lamaran hanya dibaca dari instruksi melamar di iklan",async()=>{
  assert.equal(applyEmail("Kirim CV ke hrd@contoh.co.id paling lambat Jumat."),"hrd@contoh.co.id");
  assert.equal(applyEmail("Pertanyaan privasi: privacy@contoh.co.id"),"");
  const m=await manualListing({title:"Admin",company:"Contoh",description:"Kirim lamaran ke rekrut@contoh.id sebelum akhir bulan.",work_mode:"Onsite"});
  assert.equal(m.hr_email,"rekrut@contoh.id");
  await assert.rejects(manualListing({title:"Admin",company:"Contoh",description:"Deskripsi lowongan cukup panjang.",work_mode:"Onsite",hr_email:"bukan email"}),/email/);
});
test("kanal Gmail hanya untuk pemiliknya; status kirim tidak pernah mengulang email yang mungkin terkirim",async t=>{
  const prev=[process.env.GMAIL_USER,process.env.GMAIL_APP_PASSWORD];
  t.after(()=>{for(const [k,v] of [["GMAIL_USER",prev[0]],["GMAIL_APP_PASSWORD",prev[1]]] as const){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
  delete process.env.GMAIL_USER;assert.equal(channelFor("a@b.co").kind,"none");
  process.env.GMAIL_USER="Pemilik@Gmail.com";process.env.GMAIL_APP_PASSWORD="abcd efgh ijkl mnop";
  assert.equal(channelFor("orang.lain@gmail.com").ready,false);assert.equal(channelFor("pemilik@gmail.com").ready,true);
  // nodemailer labels socket timeouts and dropped connections "CONN" at any stage, so only pre-message phases count as not sent.
  for (const e of [{code:"EAUTH",responseCode:535,command:"AUTH PLAIN"},{code:"ETIMEDOUT",command:"CONN",timeoutType:"CONNECT_TIMEOUT"},{code:"EDNS",command:"CONN"},{code:"EMESSAGE",responseCode:421,command:"DATA"}])
    assert.equal(classify(e),"down",JSON.stringify(e));
  for (const e of [{code:"EENVELOPE",responseCode:550,command:"RCPT TO"},{code:"EMESSAGE",responseCode:554,command:"DATA"},{code:"EENVELOPE",command:"API"}])
    assert.equal(classify(e),"refused",JSON.stringify(e));
  for (const e of [{code:"ETIMEDOUT",command:"CONN",timeoutType:"SOCKET_TIMEOUT"},{code:"ECONNECTION",command:"CONN"},{code:"ESOCKET",command:"CONN"},{code:"EPROTOCOL",responseCode:250,command:"CONN"},new Error("socket hang up")])
    assert.equal(classify(e),"unknown",JSON.stringify(e));
  const run=async(send:()=>Promise<string>,claim=true)=>{const log:unknown[]=[];let sent=0;
    const r=await sendClaimed({previous:"gagal sebelumnya",claim:async()=>claim,send:async()=>{sent++;return send();},finish:async p=>{log.push(p);},applied:async()=>{log.push("applied");}});return {r,log,sent};};
  let x=await run(async()=>"<id@gmail>");assert.equal(x.r.outcome,"sent");
  assert.deepEqual(x.log[0],{...(x.log[0] as object),delivery_status:"sent",execution_method:"auto_email",provider_ref:"<id@gmail>"});assert.equal(x.log[1],"applied");
  x=await run(async()=>{throw Object.assign(new Error("ditolak"),{code:"EENVELOPE",responseCode:550,response:"550 5.1.1 No such user"});});
  assert.equal(x.r.outcome,"failed");assert.deepEqual(x.log,[{delivery_status:"failed",error_message:"Server email menolak (kode 550): 550 5.1.1 No such user"}]);
  x=await run(async()=>{throw Object.assign(new Error("login"),{code:"EAUTH",responseCode:535});});
  assert.equal(x.r.outcome,"down");assert.deepEqual(x.log,[{error_message:"gagal sebelumnya"}]);assert.match(x.r.message,/GMAIL_APP_PASSWORD/);
  x=await run(async()=>{throw Object.assign(new Error("Timeout"),{code:"ETIMEDOUT",command:"CONN",timeoutType:"SOCKET_TIMEOUT"});});
  assert.equal(x.r.outcome,"uncertain");assert.deepEqual(x.log,[{error_message:uncertain}]);
  x=await run(async()=>"<id>",false);assert.equal(x.r.outcome,"busy");assert.equal(x.sent,0);
});
