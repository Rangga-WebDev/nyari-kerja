import test from "node:test";
import assert from "node:assert/strict";
import { configured } from "../src/lib/config";
import { auditJob, csv, parseProfile, prefilter, weightScore, webUrl } from "../src/lib/matchingEngine";
import { manualListing } from "../src/lib/manual";
import { newPreview, previewAgent } from "../src/lib/preview";
import { tiered } from "../src/lib/geminiClient";
import { takeSlot } from "../src/lib/delivery";
import { canReconcile, processing, receiptPending, uncertain } from "../src/lib/deliveryState";

test("konfigurasi kosong atau template tidak mengaktifkan layanan nyata",() => {
  assert.equal(configured(undefined,undefined),false);
  assert.equal(configured("https://PROYEK-ANDA.supabase.co","******"),false);
  assert.equal(configured("not a url","not a key"),false);
});
test("CV mengekstrak enam bidang dari teks serta membedakan Java dan JavaScript",() => {
  const c = parseProfile("Analis data layanan publik dengan pengalaman lintas sektor.\nKeahlian: SQL, Excel, JavaScript\nPengalaman:\n4 tahun sebagai Data Analyst\nPendidikan: S1 Statistika\nBahasa: Inggris, Indonesia\nPortofolio: https://example.org/karya");
  assert.equal(Object.keys(c).length,6);assert.ok(c.summary.startsWith("Analis"));assert.ok(c.skills.includes("JavaScript"));assert.ok(!c.skills.includes("Java"));
  assert.deepEqual(c.experience,["4 tahun sebagai Data Analyst"]);assert.deepEqual(c.education,["S1 Statistika"]);
  assert.deepEqual(c.languages,["Indonesia","Inggris"]);assert.deepEqual(c.portfolio,["https://example.org/karya"]);
});
test("bobot, batas skor, serta putusan konsultan menggunakan ambang pengguna",() => {
  assert.deepEqual([weightScore(100,0,0,0),weightScore(0,100,0,0),weightScore(0,0,100,0),weightScore(0,0,0,100)],[45,25,20,10]);
  assert.equal(weightScore(-9,-9,-9,-9),0);assert.equal(weightScore(110,110,110,110),100);
  const s = newPreview(), j=s.jobs[0], cv=s.resume!.parsed_profile;
  const a = auditJob(j,cv,s.prefs);assert.ok(a.match_score! >= 75);
  assert.equal(auditJob(j,cv,{...s.prefs,min_match_score:a.match_score!}).consultant_verdict,"Sangat Cocok");
  assert.ok(auditJob(j,cv,s.prefs,{skill:0,experience:0,reason:"Bukti sedikit.",tip:"Tambahkan bukti."}).match_score! < a.match_score!);
});
test("prefilter lokal: gaji, posisi, lokasi, mode, blacklist, duplikat",() => {
  const s = newPreview(), j = s.jobs[0], p = {...s.prefs,min_salary_idr:10000000};
  assert.equal(prefilter([j,j],p).length,1);assert.equal(prefilter([j],p,[j.external_url]).length,0);
  for (const patch of [{salary_text:"Tidak dicantumkan"},{salary_text:"USD 100,000 per year"},{salary_text:"Rp 6 juta"},{title:"Supir"},{location:"Europe only"},{work_mode:"Onsite"}]) assert.equal(prefilter([{...j,...patch}],p).length,0);
  assert.equal(prefilter([j],{...p,excluded_keywords:[j.company.toUpperCase()]}).length,0);
  assert.equal(webUrl("https://example.org/a/?utm_source=x#apply"),"https://example.org/a");
  assert.equal(webUrl("javascript:alert(0)"),"");
});
test("input manual teks stabil dan tautan tidak diambil oleh server",async () => {
  const value = {title:"Analis",company:"Contoh",description:"Mengolah data dengan SQL dan Python.",work_mode:"Hybrid"};
  const a=await manualListing(value);assert.equal(a.external_url,(await manualListing(value)).external_url);
  assert.ok(a.external_url.startsWith("manual:"));await assert.rejects(manualListing({...value,description:""}));await assert.rejects(manualListing({...value,url:"file:///etc"}));
});
test("urutan Gemini lite, flash, lokal; jawaban invalid / kuota / jaringan tak menghentikan alur",async () => {
  const valid=(v:unknown):v is string=>typeof v === "string" && !!v;
  const calls:string[]=[];
  assert.equal((await tiered(async m=>{calls.push(m);if (calls.length===1) throw Error("429");return "hasil";},valid,"lokal")).value,"hasil");
  assert.deepEqual(calls,["gemini-2.5-flash-lite","gemini-2.5-flash"]);
  assert.deepEqual(await tiered(async ()=>({}),valid,"lokal"),{engine:"mesin lokal",value:"lokal"});
  assert.equal((await tiered(null,valid,"lokal")).engine,"mesin lokal");
});
test("slot kuota serentak terpisah per pengguna dan hari",async () => {
  const ids=new Set<string>();
  const claim=async (id:string)=>{if(ids.has(id))return false;ids.add(id);return true;};
  const result=await Promise.allSettled(Array.from({length:14},()=>takeSlot("pemilik",3,claim,"2026-01-01")));
  assert.equal(result.filter(x=>x.status==="fulfilled").length,3);
  await takeSlot("pemilik",1,claim,"2026-01-02");await takeSlot("lain",1,claim,"2026-01-01");
  assert.equal(ids.size,5);
});
test("status kirim ambigu dikunci; hanya konfirmasi boleh merekonsiliasi setelah pemeriksaan",() => {
  const start = Date.UTC(2026,1,1), lock = processing + new Date(start).toISOString();
  assert.ok(receiptPending(lock));assert.ok(receiptPending(uncertain));assert.ok(!receiptPending("Ditolak oleh penyedia."));
  assert.equal(canReconcile(lock,start+1000),false);assert.equal(canReconcile(lock,start+301000),true);assert.ok(canReconcile(uncertain));
});
test("audit ulang memakai preferensi terbaru dan tidak menghapus draf yang sudah diedit",async () => {
  let s=(await previewAgent(newPreview(),"applier")).state;
  const j=s.jobs.find(j=>j.kanban_status==="queued")!, draft=s.applications.find(a=>a.job_id===j.id)!;
  draft.cover_letter="Surat saya.";s.prefs.excluded_keywords=[j.company];
  await assert.rejects(previewAgent(s,"applier",{jobId:j.id,action:"send"}),/preferensi/);
  s=(await previewAgent(s,"consultant",{jobId:j.id})).state;
  assert.equal(s.jobs.find(x=>x.id===j.id)?.kanban_status,"scouted");assert.equal(s.applications.find(a=>a.job_id===j.id)?.cover_letter,"Surat saya.");
});
test("pratinjau melewati tiga agen, menolak yang kurang cocok, tidak menggandakan paket atau pengiriman",async () => {
  let s=newPreview();
  for(const name of ["scout","consultant","applier"] as const) s=(await previewAgent(s,name)).state;
  const weak=s.jobs.find(j=>j.title==="Data Analyst")!;assert.equal(weak.kanban_status,"scouted");assert.ok(weak.match_score! < 75);
  const size=s.applications.length;assert.equal((await previewAgent(s,"scout")).report.count,0);
  assert.equal((await previewAgent(s,"applier")).state.applications.length,size);
  const j=s.jobs.find(j=>j.kanban_status==="queued")!;s.prefs.max_daily_applications=1;
  s=(await previewAgent(s,"applier",{action:"confirm",jobId:j.id})).state;
  assert.equal(s.jobs.find(x=>x.id===j.id)?.kanban_status,"applied");
  assert.equal((await previewAgent(s,"applier",{action:"confirm",jobId:j.id})).report.count,0);
  await assert.rejects(previewAgent(s,"applier",{action:"confirm",jobId:s.jobs.find(x=>x.kanban_status==="queued")!.id}),/Batas/);
});
test("CSV mengutip koma, petik dan tidak mengeksekusi formula spreadsheet",() => {
  assert.equal(csv([["nama, posisi",'A"B',"=jumlah"]]),'\uFEFF"nama, posisi","A""B","\'=jumlah"');
});
