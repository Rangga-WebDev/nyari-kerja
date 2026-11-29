import type { JobListing, Listing, Resume, ResumeProfile, UserPreferences, Watch } from "@/types/career";
import { auditJob, salaryIDR, uniq, webUrl, type Semantic } from "./matchingEngine";
import { profileFacts } from "./cvCoach";

const fold = (s:string) => s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g," ");
const norm = (s:string) => fold(s).replace(/[^\p{L}\d+#]+/gu," ").trim();
const known = (s:string) => !!s && !/^(?:remote|unknown|unspecified|tidak dicantumkan|n\/a)$/i.test(s.trim());
const anywhere = /\b(?:worldwide|anywhere|global|seluruh dunia)\b/i;
const globalPlace = (s:string) => /^(?:remote )?(?:worldwide|anywhere(?: in the world)?|global|seluruh dunia)(?: remote)?$/.test(norm(s));
export const isApplied = (j:JobListing) => ["applied","interview","closed"].includes(j.kanban_status);
export const validZone = (z:string) => { try { new Intl.DateTimeFormat("en",{timeZone:z});return !!z; } catch {return false;} };
export function checkRadarPrefs(p:UserPreferences) {
  if(typeof p.time_zone!=="string"||!validZone(p.time_zone)||typeof p.home_country!=="string"||!p.home_country.trim()||p.home_country.length>80)
    throw new Error("Periksa negara dan zona waktu pada pengaturan radar.");
  if(!Number.isInteger(p.digest_hour)||p.digest_hour<0||p.digest_hour>23)throw new Error("Jam ringkasan harus antara 0 dan 23.");
  if(!Number.isInteger(p.max_daily_applications)||p.max_daily_applications<1||p.max_daily_applications>50)throw new Error("Batas paket lamaran per hari harus 1–50.");
  if(!Number.isInteger(p.ai_budget)||p.ai_budget<0||p.ai_budget>10)throw new Error("Kuota Gemini per agen harus 0–10.");
  if(!["auto_email","copilot_approval"].includes(p.applier_mode))throw new Error("Pilih mode eksekusi Agen 3 yang tersedia.");
  if(!Array.isArray(p.watches)||p.watches.length>8||p.watches.some(w=>!w||typeof w.id!=="string"||typeof w.name!=="string"||!w.name.trim()||
    [w.roles,w.locations,w.companies].some(a=>!Array.isArray(a)||a.length>40||a.some(v=>typeof v!=="string"||!v.trim()))))
    throw new Error("Setiap pantauan perlu nama dan daftar posisi, wilayah, atau perusahaan yang valid (maksimal delapan pantauan).");
  return p;
}
const calendars = new Map<string,Intl.DateTimeFormat>();
export function dayAt(date:string|number|Date, zone:string) {
  let fmt = calendars.get(zone);
  if (!fmt) { fmt=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});calendars.set(zone,fmt); }
  const parts=fmt.formatToParts(new Date(date));
  return ["year","month","day"].map(k=>parts.find(p=>p.type===k)!.value).join("-");
}
export function sourceDay(value:unknown):string|null {
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const ms=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value ? value : null;
}
export function sourceDate(value:unknown, unit:"seconds"|"ms"|"iso"="iso"):string|null {
  if (value == null || value === "") return null;
  let ms:number;
  if (unit !== "iso") {
    if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return null;
    ms=Number(value)*(unit==="seconds"?1000:1);
  } else {
    if (typeof value !== "string" || !sourceDay(value.slice(0,10))) return null;
    const iso=value.trim().replace(" ","T");
    // A date-only publication has no instant to assign to a local calendar day.
    if (!/T\d{2}:\d{2}.*(?:Z|[+-]\d\d:?\d\d)$/i.test(iso)) return null;
    ms=Date.parse(iso);
  }
  return Number.isFinite(ms) && ms>=Date.UTC(2000,0,1) && ms<Date.UTC(2100,0,1) ? new Date(ms).toISOString() : null;
}
const passedDate = (value:string|null|undefined,now:number) => !!value && Date.parse(value)<=now;
export const expired = (j:Listing,now=Date.now(),zone="UTC") => passedDate(j.deadline_at,now) || passedDate(j.expires_at,now) || !!j.deadline_on&&j.deadline_on<dayAt(now,zone);
export type Eligibility = "eligible"|"unknown"|"restricted";
const countryAliases:Record<string,string[]> = {
  indonesia:["indonesia","jakarta","bandung","surabaya","bali","yogyakarta","denpasar"],
  usa:["usa","us","united states","as"], uk:["uk","united kingdom","inggris"], germany:["germany","jerman","berlin"],
  canada:["canada","kanada"], australia:["australia"], singapore:["singapore","singapura"], india:["india"],
  malaysia:["malaysia"], japan:["japan","jepang"], netherlands:["netherlands","belanda"], france:["france","prancis"],
};
const word = (s:string,k:string) => ` ${norm(s)} `.includes(` ${norm(k)} `);
export function eligibility(job:Listing, home:string):{kind:Eligibility;label:string} {
  const place=job.location, remote=job.work_mode==="WFH / Remote", c=fold(home);
  const aliases=Object.values(countryAliases).find(a=>a.includes(c)) ?? [c];
  const evidence=`${place} ${job.title} ${job.description.slice(0,2500)}`.replace(/\bU\.S\.(?:A\.)?/gi,"US").replace(/\bU\.K\./gi,"UK");
  const restrict=evidence.match(/\b(?:us|usa|united states|uk|united kingdom|canada|germany|australia|indonesia)[ -](?:residents? |based |citizens? )?only\b|\b(?:must (?:be (?:based|located)|reside|live) in|residents? of)\s+(?:the )?(?:united states|usa?\b|united kingdom|uk\b|canada|germany|australia|indonesia)\b/i);
  if (restrict && !aliases.some(a=>word(restrict[0],a))) return {kind:"restricted",label:`Dibatasi sumber: ${restrict[0]}`};
  if (/\b(except|excluding|kecuali)\b/i.test(place) && aliases.some(a=>word(place.split(/\b(?:except|excluding|kecuali)\b/i).slice(1).join(" "),a))) return {kind:"restricted",label:`Pembatasan wilayah: ${place}`};
  if (/\b(time ?zone|zona waktu)\b/i.test(place)) return {kind:"unknown",label:`Periksa syarat zona waktu: ${place}`};
  if (aliases.some(a=>a && word(place,a))) return {kind:"eligible",label:`Wilayah sesuai: ${place}`};
  if (remote && globalPlace(place)) return {kind:"eligible",label:"Remote global menurut sumber"};
  if (remote && c==="indonesia" && /\b(?:south|east|central|west|north) asia\b/i.test(place) && !/\bsouth[- ]?east asia\b/i.test(place)) return {kind:"restricted",label:`Wilayah yang diminta: ${place}`};
  if (remote && c==="indonesia" && /^(?:remote )?(?:apac|asia pacific|asia pasifik|asia|asean|south ?east asia)(?: only| remote)?$/.test(norm(place))) return {kind:"eligible",label:`Mencakup wilayah Indonesia: ${place}`};
  if (known(place) && Object.values(countryAliases).flat().some(a=>word(place,a))) return {kind:"restricted",label:`Lokasi tercantum di luar ${home}: ${place}`};
  return {kind:"unknown",label:"Kelayakan lokasi belum jelas; periksa iklan asli"};
}
export function activeWatches(p:UserPreferences):Watch[] {
  return p.watches?.length ? p.watches : [{id:"utama",name:"Pantauan utama",roles:p.target_roles,locations:p.preferred_locations,companies:[]}];
}
export function assess(j:Listing,p:UserPreferences,now=Date.now()) {
  const geo=eligibility(j,p.home_country), salary=salaryIDR(j.salary_text), reasons:string[]=[];
  let reject="";
  if (expired(j,now,p.time_zone)) reject="tenggat lewat";
  else if (p.excluded_keywords.some(k=>fold(`${j.title} ${j.company} ${j.description}`).includes(fold(k)))) reject="kata kunci dihindari";
  else if (p.work_modes.length && !p.work_modes.includes("Semua") && known(j.work_mode) && !p.work_modes.includes(j.work_mode)) reject="mode kerja";
  else if (p.min_salary_idr>0 && (salary===null ? p.strict_salary : salary<p.min_salary_idr)) reject="gaji minimum";
  const watch=activeWatches(p).find(w=>(!w.roles.length || w.roles.some(k=>fold(j.title).includes(fold(k)))) &&
    (!w.companies.length || w.companies.some(k=>fold(j.company).includes(fold(k)))) &&
    (!w.locations.length || !known(j.location) || w.locations.some(k=>word(j.location,k) || (anywhere.test(k) && j.work_mode==="WFH / Remote") || (fold(k)===fold(p.home_country) && geo.kind==="eligible"))));
  if (!reject && !watch) reject="posisi, perusahaan atau wilayah pantauan";
  if (watch?.roles.length) reasons.push(`Posisi sesuai ${watch.roles.find(k=>fold(j.title).includes(fold(k)))}`);
  if (watch?.companies.length) reasons.push("Perusahaan dalam pantauan");
  reasons.push(geo.label);
  if (salary!==null && p.min_salary_idr>0 && salary>=p.min_salary_idr) reasons.push("Gaji minimum terpenuhi");
  if (salary===null && p.min_salary_idr>0 && !p.strict_salary) reasons.push("Gaji belum bisa dibandingkan dengan batas rupiah Anda");
  const rank=(geo.kind==="eligible"?60:geo.kind==="unknown"?20:0)+(watch?.roles.length?20:0)+(watch?.companies.length?15:0)+(p.work_modes.includes(j.work_mode)?8:0)+(salary!==null?4:0);
  const location=geo.kind==="eligible"?100:geo.kind==="unknown"?50:0;
  const mode=!p.work_modes.length||p.work_modes.includes("Semua")||p.work_modes.includes(j.work_mode)?100:known(j.work_mode)?0:50;
  const pay=!p.min_salary_idr?100:salary===null?(p.strict_salary?0:50):salary>=p.min_salary_idr?100:0;
  return {reject,rank,geo,reasons,watch:watch?.name,fit:{location,preferences:((watch?100:0)+mode+pay+location)/4}};
}
export function compareCV(j:Listing,cv:ResumeProfile,p:UserPreferences,semantic?:Semantic) {
  return auditJob(j,cv,p,assess(j,p).fit,semantic);
}
export function keyRequirements(description:string):string[] {
  const heading=/^(?:(?:minimum|required|preferred|basic) )?(?:requirements|qualifications|skills|what (?:you['’]ll (?:bring|need)|we['’]re looking for)|syarat|persyaratan|kualifikasi|keahlian|anforderungen)\s*[:–-]?\s*/i;
  const end=/^(?:responsibilities|benefits|about (?:us|the)|what (?:we offer|you['’]ll do)|tanggung jawab|tentang kami|fasilitas)\b/i;
  const signals=/\b(?:wajib|harus|minimal|pengalaman|mahir|gelar|must|required|proficien\w*|fluency|fluent|experience (?:with|in)|\d+\+? (?:years?|tahun)|degree in)\b/i;
  const inSection:string[]=[],elsewhere:string[]=[];let inside=false;
  for(let line of description.split(/\n+|(?<=[.!?;])\s+/)){
    line=line.trim().replace(/^[-•*]\s*/,"");
    if(end.test(line))inside=false;
    if(heading.test(line)){inside=true;line=line.replace(heading,"").trim();}
    if(line.length<3)continue;
    if(inside||signals.test(line))(inside?inSection:elsewhere).push(line.length>200?line.slice(0,197)+"…":line);
  }
  return uniq([...inSection,...elsewhere]).slice(0,3);
}
export function freshness(j:JobListing,zone:string,now=Date.now()):"published"|"discovered"|"older" {
  const today=dayAt(now,zone);
  if (j.published_at && Date.parse(j.published_at)<=now && dayAt(j.published_at,zone)===today) return "published";
  return dayAt(j.created_at,zone)===today ? "discovered" : "older";
}
export function ranked(jobs:JobListing[],p:UserPreferences,now=Date.now()) {
  return jobs.map(j=>({j,analysis:assess(j,p,now),fresh:freshness(j,p.time_zone,now)})).sort((a,b)=>
    b.analysis.rank-a.analysis.rank || Number(b.fresh==="published")-Number(a.fresh==="published") ||
    (b.j.published_at??b.j.created_at).localeCompare(a.j.published_at??a.j.created_at) || a.j.id.localeCompare(b.j.id));
}
export function radarKey(j:Listing) {
  return known(j.location) ? [norm(j.company),norm(j.title),globalPlace(j.location)?"worldwide":norm(j.location),norm(j.work_mode)].join("|") : `url:${webUrl(j.external_url)||j.external_url}`;
}
export const linksOf = (j:Listing) => j.source_links?.length ? j.source_links : [{source_name:j.source_name,external_url:j.external_url}];
export function combineListings(list:Listing[]) {
  const groups:Listing[]=[],urls=new Map<string,Listing>(),keys=new Map<string,Listing[]>();
  for (const j of list) {
    const url=webUrl(j.external_url)||j.external_url,key=radarKey(j);
    const group=urls.get(url) ?? keys.get(key)?.find(g=>!linksOf(g).some(l=>l.source_name===j.source_name));
    if (!group) {
      const copy={...j,source_links:[...linksOf(j)]};groups.push(copy);urls.set(url,copy);keys.set(key,[...(keys.get(key)??[]),copy]);
    } else {
      const seen=new Set(linksOf(group).map(l=>`${l.source_name}|${l.external_url}`));
      group.source_links=[...linksOf(group),...linksOf(j).filter(l=>!seen.has(`${l.source_name}|${l.external_url}`))];urls.set(url,group);
      group.published_at=[group.published_at,j.published_at].filter((d):d is string=>!!d).sort()[0]??null;
      group.deadline_at=group.deadline_at??j.deadline_at??null;group.deadline_on??=j.deadline_on;group.published_on??=j.published_on;
    }
  }
  return groups;
}
export async function auditFingerprint(j:Listing,cv:Resume,p:UserPreferences) {
  const evidence=JSON.stringify(["radar-audit-v2",cv.id,profileFacts(cv.parsed_profile),j.title,j.company,j.description,j.location,j.work_mode,j.salary_text,
    p.home_country,p.min_salary_idr,p.strict_salary,p.min_match_score,[...p.work_modes].sort(),[...p.excluded_keywords].sort(),
    activeWatches(p).map(w=>JSON.stringify([[...w.roles].sort(),[...w.locations].sort(),[...w.companies].sort()])).sort()]);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(evidence));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
export function reminderDate(j:JobListing,zone:string) {
  return j.reminder_on || (j.deadline_at ? dayAt(j.deadline_at,zone) : j.deadline_on??null);
}
export function dueSoon(j:JobListing,zone:string,now=Date.now()) {
  if (j.decision!=="saved" || isApplied(j) || expired(j,now,zone)) return false;
  const day=reminderDate(j,zone);if (!day) return false;
  const days=(Date.parse(day)-Date.parse(dayAt(now,zone)))/86400000;
  return days>=0 && days<=(j.reminder_on ? 0 : 2);
}
export function feedPreferences(p:UserPreferences) {
  const watches=activeWatches(p);
  return {...p,target_roles:watches.some(w=>!w.roles.length)?[]:uniq(watches.flatMap(w=>w.roles)),preferred_locations:watches.some(w=>!w.locations.length)?[]:uniq(watches.flatMap(w=>w.locations))};
}
