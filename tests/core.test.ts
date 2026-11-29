import test from "node:test";
import assert from "node:assert/strict";
import { configured } from "../src/lib/config";
import { csv, parseProfile, weightScore, webUrl } from "../src/lib/matchingEngine";
import { assess, compareCV } from "../src/lib/radar";
import { manualListing } from "../src/lib/manual";
import { newPreview, previewAgent } from "../src/lib/preview";
import { liteSelection, tiered } from "../src/lib/geminiClient";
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
  const s = newPreview(true), j=s.jobs[0], cv=s.resume!.parsed_profile;
  const a = compareCV(j,cv,s.prefs);assert.ok(a.match_score! >= 75);
  assert.equal(compareCV(j,cv,{...s.prefs,min_match_score:a.match_score!}).consultant_verdict,"Sangat Cocok");
  assert.ok(compareCV(j,cv,s.prefs,{skill:0,experience:0,reason:"Bukti sedikit.",tip:"Tambahkan bukti."}).match_score! < a.match_score!);
});
test("filter ketat: gaji, posisi, mode dan blacklist; URL aman dan stabil",() => {
  const s = newPreview(), j = s.jobs[0], p = {...s.prefs,min_salary_idr:10000000,strict_salary:true};
  assert.equal(assess(j,p).reject,"");
  for (const patch of [{salary_text:"Tidak dicantumkan"},{salary_text:"USD 100,000 per year"},{salary_text:"Rp 6 juta"},{title:"Supir"},{work_mode:"Onsite"}]) assert.ok(assess({...j,...patch},p).reject);
  assert.ok(assess(j,{...p,excluded_keywords:[j.company.toUpperCase()]}).reject);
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
  assert.deepEqual(calls,["gemini-3.5-flash-lite","gemini-3.1-flash-lite"]);
  const invalid = await tiered(async ()=>({}),valid,"lokal");
  assert.equal(invalid.engine,"mesin lokal");assert.equal(invalid.value,"lokal");assert.match(invalid.note,/format/);
  assert.equal((await tiered(null,valid,"lokal")).engine,"mesin lokal");
});
test("3.8 Lite hanya dipilih bila katalog mencantumkan model teks yang bisa generateContent",() => {
  const model = (id:string,method="generateContent") => ({name:`models/${id}`,supportedGenerationMethods:[method]});
  const current=[model("gemini-3.8-flash-lite-tts"),model("gemini-3.8-flash"),model("gemini-3.1-flash-lite"),model("gemini-3.5-flash-lite")];
  assert.deepEqual(liteSelection(current).models,["gemini-3.5-flash-lite","gemini-3.1-flash-lite"]);
  assert.deepEqual(liteSelection([model("gemini-3.8-flash-lite","embedContent")]).models,[]);
  assert.equal(liteSelection([...current,model("gemini-3.8-flash-lite-preview-06-01")]).models[0],"gemini-3.8-flash-lite-preview-06-01");
  assert.equal(liteSelection([...current,model("gemini-3.8-flash-lite-preview"),model("gemini-3.8-flash-lite")]).models[0],"gemini-3.8-flash-lite");
});
test("status kirim ambigu dikunci; hanya konfirmasi boleh merekonsiliasi setelah pemeriksaan",() => {
  const start = Date.UTC(2026,1,1), lock = processing + new Date(start).toISOString();
  assert.ok(receiptPending(lock));assert.ok(receiptPending(uncertain));assert.ok(!receiptPending("Ditolak oleh penyedia."));
  assert.equal(canReconcile(lock,start+1000),false);assert.equal(canReconcile(lock,start+301000),true);assert.ok(canReconcile(uncertain));
  const resendEra = "Hasil kirim belum diketahui. Periksa riwayat Resend sebelum mengonfirmasi; jangan kirim ulang.";
  assert.ok(receiptPending(resendEra));assert.ok(canReconcile(resendEra));
});
test("pencarian tanpa CV tidak membatasi lima kartu dan tidak menilai atau melamar",async()=>{
  const s=newPreview();s.jobs=[];s.prefs.applier_mode="auto_email";
  const {state,report}=await previewAgent(s,"scout");
  assert.ok(report.count>5);assert.equal(state.resume,null);assert.ok(state.jobs.every(j=>j.match_score===null));
  assert.deepEqual(state.applications,[]);assert.equal((await previewAgent(state,"scout")).report.count,0);
  await assert.rejects(previewAgent(state,"applier",{action:"send"}),/CV/);
});
test("audit cache per lowongan dipilih; perubahan deskripsi/CV membatalkan cache",async()=>{
  let s=newPreview(true);const jobId=s.jobs[0].id;
  await assert.rejects(previewAgent(s,"consultant"),/satu lowongan/);
  s=(await previewAgent(s,"consultant",{jobId})).state;
  assert.equal(s.jobs.filter(j=>j.match_score!==null).length,1);
  assert.equal((await previewAgent(s,"consultant",{jobId})).report.count,0);
  s.jobs[0].description+=" Dokumen baru.";assert.equal((await previewAgent(s,"consultant",{jobId})).report.count,1);
  s=(await previewAgent(s,"consultant",{jobId})).state;s.resume!.id=crypto.randomUUID();
  assert.equal((await previewAgent(s,"consultant",{jobId})).report.count,1);
});
test("CSV mengutip koma, petik dan tidak mengeksekusi formula spreadsheet",() => {
  assert.equal(csv([["nama, posisi",'A"B',"=jumlah"]]),'\uFEFF"nama, posisi","A""B","\'=jumlah"');
});
