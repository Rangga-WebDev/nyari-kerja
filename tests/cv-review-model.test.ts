import test from "node:test";
import assert from "node:assert/strict";
import { coachWithGemini, semanticAudit } from "../src/lib/geminiClient";
import { coachExcerpts, localCoaching } from "../src/lib/cvCoach";
import { newPreview } from "../src/lib/preview";

test("Gemini menerima bukti terbatas; jawaban tanpa sumber ditolak untuk coaching dan audit",async t=>{
  const prev=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY="fixture-coach-not-a-key";
  t.after(()=>{if(prev===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=prev;});
  const s=newPreview(true),cv=s.resume!.parsed_profile;cv.experience=["Mengolah 40 invoice memakai Odoo."];
  cv.summary="Nadia Contoh menyusun laporan administrasi. Hubungi nadia@example.org";cv.portfolio=["https://portfolio.example/private"];
  const e=coachExcerpts(cv,"Administrasi","Nadia Contoh"),plan=localCoaching(e,"Administrasi");
  const coach={...plan,skillsFromEvidence:[{ref:"P1",term:"Odoo"}]};
  let answer:unknown=coach,calls=0;
  t.mock.method(globalThis,"fetch",async(address:URL|string,options:RequestInit)=>{
    const url=new URL(address);
    if(url.pathname.endsWith("/models"))return Response.json({models:[{name:"models/gemini-3.5-flash-lite",supportedGenerationMethods:["generateContent"]}]});
    calls++;
    const body=JSON.parse(String(options.body)), submitted=body.contents[0].parts[0].text;
    assert.doesNotMatch(submitted,/nadia@example|portfolio\.example|Nadia Contoh/);assert.ok(submitted.includes("Odoo"));
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(answer)}]}}]});
  });
  const result=await coachWithGemini(e,"Administrasi");assert.equal(result.engine,"gemini-3.5-flash-lite");assert.equal(result.value.skillsFromEvidence[0].term,"Odoo");
  answer={...coach,summaryRefs:["P91"]};const invalid=await coachWithGemini(e,"Administrasi");assert.equal(invalid.engine,"mesin lokal");assert.deepEqual(invalid.value,plan);
  answer={skill:70,experience:65,reason:"Ada bukti pekerjaan administrasi.",tip:"Terangkan alur verifikasi invoice.",requirement:"J1",proof:"P1"};
  const job={...s.jobs[0],description:"Wajib berpengalaman menangani invoice."};
  const audit=await semanticAudit(job,cv,"Nadia Contoh");assert.match(audit.value!.reason,/40 invoice/);assert.match(audit.value!.reason,/Syarat iklan:/);
  answer={...answer as object,proof:"fiktif"};
  assert.equal((await semanticAudit(job,cv,"Nadia Contoh")).value,undefined);assert.equal(calls,4);
});
