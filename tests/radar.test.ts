import test from "node:test";
import assert from "node:assert/strict";
import { assess, combineListings, dayAt, dueSoon, eligibility, expired, feedPreferences, freshness, keyRequirements, sourceDate, sourceDay } from "../src/lib/radar";
import { digestContent, sendDailyPacket, stillWanted } from "../src/lib/digest";
import { newPreview } from "../src/lib/preview";
import { parseFeed, scoutFeeds } from "../src/lib/feeds";
import { defaultPrefs } from "../src/types/career";

const now=Date.parse("2026-05-01T16:30:00Z"),date=new Date(now).toISOString(),yesterday=new Date(now-86400000).toISOString();
const j={...newPreview().jobs[0],created_at:date,published_at:"2026-05-01T15:00:00Z",deadline_at:null,source_links:undefined};
test("ringkasan syarat mengutip persyaratan, bukan pembuka promosi atau benefit",()=>{
  assert.deepEqual(keyRequirements("About us: Great company.\nRequirements:\nSQL and Excel\nFluent English\nBenefits: Free lunches."),["SQL and Excel","Fluent English"]);
  assert.deepEqual(keyRequirements("Kami adalah studio edukasi. Wajib menguasai React."),["Wajib menguasai React."]);
  assert.deepEqual(keyRequirements("A small independent design team."),[]);
});
test("hari publikasi mengikuti zona pengguna, tidak diganti tanggal penemuan atau pembaruan",()=>{
  assert.equal(dayAt(now,"Asia/Makassar"),"2026-05-02");assert.equal(dayAt(now,"Asia/Jakarta"),"2026-05-01");
  assert.equal(freshness(j,"Asia/Makassar",now),"discovered");assert.equal(freshness(j,"Asia/Jakarta",now),"published");
  assert.equal(freshness({...j,published_at:null,created_at:yesterday},"Asia/Jakarta",now),"older");
  assert.equal(sourceDate("2026-05-01T15:00:00"),null);assert.equal(sourceDate("2026-02-31T12:00:00Z"),null);
  assert.equal(sourceDay("2026-02-29"),null);assert.equal(sourceDay("2028-02-29"),"2028-02-29");
  const feeds=scoutFeeds(defaultPrefs,"",""), gh=feeds.find(f=>f.kind==="Greenhouse")!,h=feeds.find(f=>f.kind==="Himalayas")!,r=feeds.find(f=>f.kind==="Remotive")!;
  const [a]=parseFeed(gh,{jobs:[{absolute_url:j.external_url,title:j.title,updated_at:date,application_deadline:"2026-05-01"}]},now);
  assert.equal(a.published_at,null);assert.equal(a.deadline_at,null);assert.equal(a.deadline_on,"2026-05-01");
  assert.equal(expired(a,now,"Asia/Makassar"),true);assert.equal(expired(a,now,"Asia/Jakarta"),false);
  const [b]=parseFeed(h,{jobs:[{applicationLink:j.external_url,companyName:j.company,title:j.title,pubDate:now/1000,expiryDate:(now+86400000)/1000}]},now);
  assert.equal(b.published_at,null);assert.equal(b.deadline_at,null);assert.ok(b.expires_at);
  const [c]=parseFeed(r,{jobs:[{url:j.external_url,company_name:j.company,title:j.title,publication_date:"2026-05-01T12:00:00"}]},now);
  assert.equal(c.published_at,null);assert.equal(c.published_on,"2026-05-01");
});
test("kelayakan membedakan remote global dari US-only dan lokasi tanpa bukti",()=>{
  for(const [location,expect] of [["Worldwide","eligible"],["Anywhere in the US","restricted"],["U.S. residents only","restricted"],["APAC","eligible"],["Remote","unknown"],["Worldwide except Indonesia","restricted"],["Remote Global · Zona waktu UTC: -7","unknown"]]) {
    assert.equal(eligibility({...j,location},"Indonesia").kind,expect,location);
  }
  assert.equal(eligibility({...j,location:"Worldwide",description:"Must be based in the United States."},"Indonesia").kind,"restricted");
});
test("pantauan OR, pengecualian, gaji lunak/ketat, dan batas gaji yang benar-benar diketahui",()=>{
  const one={id:"a",name:"Satu",roles:["Frontend"],locations:[],companies:["Studio"]},two={...one,id:"b",name:"Dua",roles:["Analis"],companies:["Pangan"]};
  const p={...defaultPrefs,watches:[one,two],min_salary_idr:10000000};
  assert.equal(assess({...j,salary_text:"Tidak dicantumkan"},p,now).reject,"");
  assert.equal(assess({...j,salary_text:"USD 20/h"}, {...p,strict_salary:true},now).reject,"gaji minimum");
  assert.equal(assess({...j,salary_text:"Rp 4 juta"},p,now).reject,"gaji minimum");
  assert.equal(assess({...j,title:"Analis",company:"Atlas Pangan"},p,now).watch,"Dua");
  assert.ok(assess({...j,title:"Analis",company:"Studio Lajur"},p,now).reject);
  assert.equal(assess(j,{...p,excluded_keywords:["studio"]},now).reject,"kata kunci dihindari");
  assert.deepEqual(feedPreferences(p).target_roles,["Frontend","Analis"]);
});
test("sindikasi lintas situs tidak menggandakan kartu atau menggabungkan requisition terpisah di sumber yang sama",()=>{
  const a={...j,location:"Worldwide",source_name:"A",external_url:"https://a.example/1"},b={...a,source_name:"B",location:"Remote Global",external_url:"https://b.example/1"};
  const groups=combineListings([a,b,{...a,external_url:"https://a.example/2"}]);assert.equal(groups.length,2);
  assert.deepEqual(groups[0].source_links?.map(l=>l.source_name),["A","B"]);
  assert.equal(combineListings([a,{...b,external_url:a.external_url}])[0].source_links?.length,2);
  assert.equal(combineListings([{...a,location:"Tidak dicantumkan"},{...b,location:"Tidak dicantumkan"}]).length,2);
});
test("digest: hanya yang baru, relevan dan belum dibaca; pengingat tenggat/kalender pribadi tidak diulang",()=>{
  const p={...defaultPrefs,time_zone:"Asia/Jakarta",daily_email:true,deadline_email:true};
  const row=(id:string)=>({...j,id,published_at:date,created_at:date});
  const reminder={...row("due"),decision:"saved" as const,seen_at:date,deadline_at:new Date(now+86400000).toISOString()};
  assert.ok(dueSoon(reminder,p.time_zone,now));assert.ok(!dueSoon({...reminder,reminder_on:"2026-05-02"},p.time_zone,now));
  const jobs=[row("fresh"),{...row("seen"),seen_at:date},{...row("sent"),digest_at:date},{...row("old"),published_at:yesterday,created_at:yesterday},
    {...row("hidden"),decision:"skipped" as const},{...row("applied"),kanban_status:"applied" as const},{...row("US"),location:"United States"},reminder,
    {...reminder,id:"already",reminded_for:"2026-05-02"},{...reminder,id:"personal",reminder_on:"2026-05-01"}];
  const packet=digestContent(jobs,p,"me@example.org","radar@example.org",now)!;
  assert.deepEqual(packet.jobs,["fresh"]);assert.deepEqual(packet.reminders,[{id:"due",day:"2026-05-02"},{id:"personal",day:"2026-05-01"}]);
  assert.ok(stillWanted(packet,jobs,p,now));assert.ok(!stillWanted(packet,jobs.map(x=>x.id==="fresh"?{...x,seen_at:date}:x),p,now));
  assert.ok(!stillWanted(packet,jobs.map(x=>x.id==="due"?{...x,decision:"skipped"}:x),p,now));
  assert.ok(packet.text.includes(j.external_url));assert.equal(digestContent([],p,"x","y",now),null);
  assert.equal(digestContent(jobs,{...p,deadline_email:false,daily_email:false},"x","y",now),null);
});
test("kunci dan isi pengiriman tetap saat retry; tidak mengirim ulang setelah sukses/opt-out/penerima berubah",async()=>{
  const p={...defaultPrefs,daily_email:true},to="me@example.org",packet=digestContent([j],p,to,"radar@example.org",now)!;
  const entry={payload:packet,created_at:date,sent_at:null as string|null};
  const keys:string[]=[];let fail=true;
  const run=(recipient=to,enabled=true,time=now)=>sendDailyPacket({uid:"u",day:"2026-05-01",to:recipient,prefs:{...p,daily_email:enabled},entry,now:time,
    send:async(payload,key)=>{assert.deepEqual(payload,packet);keys.push(key);if(fail)throw Error("timeout");},finish:async()=>{entry.sent_at=date;}});
  await run("different@example.org");await run(to,false);await assert.rejects(run(to,true,now+86400000),/lama/);assert.equal(keys.length,0);
  await assert.rejects(run(),/timeout/);fail=false;await run();await run();assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
});
