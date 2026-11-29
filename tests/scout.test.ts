import test from "node:test";
import assert from "node:assert/strict";
import { parseFeed, scoutFeeds, searchFeeds, source } from "../src/lib/feeds";
import { listingLink, portalSearch, type SourceKind } from "../src/lib/jobSources";
import { assess } from "../src/lib/radar";
import { defaultPrefs } from "../src/types/career";

const feeds = scoutFeeds(defaultPrefs,"","");
const feed = (kind:SourceKind) => feeds.find(x => x.kind === kind)!;
const prefs = {...defaultPrefs,work_modes:[],preferred_locations:[]};
const base = {title:"Analis",company_name:"Contoh",description:"<p>Syarat SQL</p>",url:"https://example.org/posisi/123?utm_source=board"};
test("membaca tujuh format publik; mempertahankan tautan atribusi dan tidak mengarang mode/gaji",() => {
  const fixtures: [SourceKind, unknown, string, string][] = [
    ["Remotive",{jobs:[{...base,candidate_required_location:"Worldwide"}]},"Worldwide","WFH / Remote"],
    ["Arbeitnow",{data:[{...base,remote:false,description:"Posisi hybrid di tim analitik.",location:"Berlin"}]},"Berlin","Hybrid"],
    ["Remote OK",[{legal:"Credit Remote OK"},{...base,company:"Contoh",position:"Analis",location:"Jakarta"}],"Jakarta","WFH / Remote"],
    ["Jobicy",{jobs:[{url:base.url,jobTitle:"Analis",companyName:"Contoh",jobGeo:"Indonesia",jobDescription:"<p>Posisi data.</p>",salaryMin:144000000,salaryCurrency:"IDR",salaryPeriod:"yearly"}]},"Indonesia","WFH / Remote"],
    ["Himalayas",{jobs:[{...base,companyName:"Contoh",locationRestrictions:[],applicationLink:"https://himalayas.app/companies/contoh/jobs/analis?utm_source=api"}]},"Remote Global","WFH / Remote"],
    ["Lever",[{text:"Analis",categories:{location:"Jakarta"},country:"ID",workplaceType:"onsite",hostedUrl:base.url,descriptionPlain:"Tim data",lists:[{text:"Syarat",content:"<li>SQL</li>"}]}],"Jakarta, Indonesia","Onsite"],
    ["Greenhouse",{jobs:[{title:"Analis",absolute_url:base.url,location:{name:"Jakarta, Indonesia"},content:"&lt;p&gt;SQL&lt;/p&gt;"}]},"Jakarta, Indonesia","Tidak dicantumkan"],
  ];
  assert.equal(feeds.length,fixtures.length);
  for (const [kind,payload,location,work_mode] of fixtures) {
    const [j,...rest] = parseFeed(feed(kind),payload);
    assert.ok(j,kind); assert.equal(rest.length,0); assert.equal(j.location,location); assert.equal(j.work_mode,work_mode);
    assert.equal(j.title,"Analis"); assert.ok(j.company); assert.ok(!j.description.includes("<"));
    if (kind === "Himalayas") {
      assert.equal(j.external_url,"https://himalayas.app/companies/contoh/jobs/analis");
      assert.equal(listingLink(j),j.external_url+"?utm_source=api");
    }
    else assert.equal(listingLink(j),"https://example.org/posisi/123");
    if (kind === "Jobicy") {
      assert.equal(assess(j,{...prefs,min_salary_idr:12000000}).reject,"");
      assert.equal(assess(j,{...prefs,min_salary_idr:12000001}).reject,"gaji minimum");
    } else assert.equal(j.salary_text,"Tidak dicantumkan");
    if (kind === "Lever") assert.match(j.description,/Syarat\nSQL/);
  }
});
test("data kosong sah, data rusak atau lowongan kedaluwarsa bukan temuan",() => {
  assert.deepEqual(parseFeed(feed("Jobicy"),{jobs:[]}),[]);
  assert.throws(()=>parseFeed(feed("Jobicy"),{other:[]}),/format/);
  assert.deepEqual(parseFeed(feed("Himalayas"),{jobs:[{...base,companyName:"Contoh",applicationLink:base.url,expiryDate:1}]}),[]);
  assert.deepEqual(parseFeed(feed("Remote OK"),[{legal:"credit"}]),[]);
  assert.throws(()=>parseFeed(feed("Remote OK"),[{legal:"credit"},{position:"A",company:"B",url:"javascript:1"}]),/tidak ada entri/);
  assert.equal(parseFeed(feed("Himalayas"),{jobs:[{...base,companyName:"Contoh",locationRestrictions:["US","ID"],applicationLink:base.url}]})[0].location,"United States, Indonesia");
  assert.equal(parseFeed(feed("Lever"),[{text:"Analis",categories:{},hostedUrl:base.url}])[0].work_mode,"Tidak dicantumkan");
  assert.equal(assess({...base,source_name:"x",external_url:base.url,company:"c",work_mode:"Hybrid",location:"Jakarta",salary_text:"Maksimal IDR 20000000 (monthly)",hr_email:""},{...prefs,min_salary_idr:5000000,strict_salary:true}).reject,"gaji minimum");
});
test("sumber parsial tidak menghapus hasil; filter sebelum giliran dan deduplikasi lintas situs",async () => {
  const rem=feed("Remotive"), arbeid=feed("Arbeitnow"), job=feed("Jobicy");
  const make=(id:string,title="Analis")=>parseFeed(rem,{jobs:[{...base,title,url:"https://example.org/"+id}]})[0];
  const result=await searchFeeds({...prefs,target_roles:["Analis"]},[rem,arbeid,job],async f=>{
    if(f === job)throw new Error("offline");
    return f === rem ? [make("1"),make("2")] : [make("no","Manager"), make("3"),{...make("1"),external_url:"https://example.org/1?utm_campaign=x"}];
  });
  assert.deepEqual(result.matches.map(j=>new URL(j.external_url).pathname),["/1","/3","/2"]);
  assert.equal(result.scanned,5);assert.deepEqual(result.counts,["Remotive 2/2","Arbeitnow 2/3"]);assert.match(result.failures[0],/Jobicy/);
  const unavailable=await searchFeeds(prefs,[rem],async()=>{throw Error("down");});
  assert.equal(unavailable.counts.length,0);assert.equal(unavailable.failures.length,1);
  const empty=await searchFeeds(prefs,[rem],async()=>[]);
  assert.equal(empty.failures.length,0);assert.deepEqual(empty.counts,["Remotive 0/0"]);
});
test("papan tambahan dibatasi ke slug di host resmi; keyword disandikan dan pencarian negara tidak diasumsikan",() => {
  const f=scoutFeeds({...prefs,target_roles:["R&D"],preferred_locations:["Indonesia","Remote Global"]},"GoToGroup,MoreJobs,../invalid,morejobs,https://example.org","xendit,new-board");
  assert.equal(f.length,9);assert.equal(new URL(f.find(x=>x.kind==="Jobicy")!.url).searchParams.get("tag"),"R&D");
  const h=new URL(f.find(x=>x.kind==="Himalayas")!.url);
  assert.equal(h.searchParams.get("q"),"R&D");assert.equal(h.searchParams.get("country"),"ID");
  assert.ok(!scoutFeeds({...prefs,preferred_locations:["Berlin"]},"","").find(x=>x.kind==="Himalayas")!.url.includes("country=ID"));
  assert.ok(f.some(x=>x.url==="https://api.lever.co/v0/postings/MoreJobs?mode=json&limit=100"));
  assert.ok(f.every(x=>!x.url.includes("example.org")));
  assert.equal(new URL(portalSearch("R&D")[2].href).searchParams.get("keywords"),"R&D");
});
test("satu pengambilan bersama per feed dan 429 tidak menimbulkan pengulangan langsung",async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async (address:string)=>{
    calls++;
    return address.endsWith("retry") ? new Response(null,{status:429,headers:{"Retry-After":"120"}}): Response.json({jobs:[base]});
  });
  const ok={...feed("Remotive"),url:"https://example.org/snapshot"}, retry={...feed("Remotive"),url:"https://example.org/retry"};
  const replies=await Promise.all([source(ok),source(ok)]);assert.equal(calls,1);assert.equal(replies[0][0].title,"Analis");
  await assert.rejects(source(retry),/HTTP 429/);await assert.rejects(source(retry),/HTTP 429/);assert.equal(calls,2);
});
