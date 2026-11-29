import type { CVReview, Resume, ResumeProfile } from "@/types/career";
import { distinctSkills, professionalText } from "./cvEvidence";
import { uniq, webUrl } from "./matchingEngine";
import { record } from "./manual";

export const profileLabels = {summary:"Ringkasan",skills:"Keahlian",experience:"Pengalaman & proyek",education:"Pendidikan",languages:"Bahasa",portfolio:"Portofolio"} as const;
export const profileLists = ["skills","experience","education","languages","portfolio"] as const;
export function profileFacts(cv:ResumeProfile):ResumeProfile {
  return {summary:cv.summary,skills:cv.skills,experience:cv.experience,education:cv.education,languages:cv.languages,portfolio:cv.portfolio};
}
const bounds={skills:[60,60],experience:[24,400],education:[12,400],languages:[15,60],portfolio:[8,1200]} as const;
export function editedFacts(input:unknown):ResumeProfile {
  if(!record(input)||typeof input.summary!=="string"||input.summary.length>500)throw new Error("Ringkasan harus berupa teks, maksimal 500 karakter.");
  const out:ResumeProfile={summary:input.summary.trim(),skills:[],experience:[],education:[],languages:[],portfolio:[]};
  for(const key of profileLists){
    const list=input[key], [count,max]=bounds[key];
    if(!Array.isArray(list)||list.length>count||!list.every((v):v is string=>typeof v==="string"&&v.length<=max))
      throw new Error(`${profileLabels[key]}: maksimal ${count} baris, masing-masing ${max} karakter.`);
    out[key]=uniq(list);
  }
  if(out.portfolio.some(s=>!webUrl(s)))throw new Error("Gunakan tautan portofolio http atau https.");
  if(!out.summary&&!profileLists.some(k=>out[k].length))throw new Error("Isi sedikitnya satu fakta profil.");
  out.skills=distinctSkills(out.skills);return out;
}
export function coachTarget(input:unknown) {
  if(typeof input!=="string"||input.length>100)throw new Error("Posisi target harus berupa teks maksimal 100 karakter.");
  return input.trim().replace(/\s+/g," ");
}
export async function coachKey(cv:Resume,target:string) {
  const data=JSON.stringify(["cv-coach-v1",cv.id,profileFacts(cv.parsed_profile),target.trim().toLowerCase()]);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
export type CoachField=Exclude<keyof ResumeProfile,"portfolio">;
export type Excerpt={id:string;field:CoachField;text:string};
export type CoachPlan={
  highlights:{ref:string;advice:string}[];
  priorities:{field:CoachField;ref:string;advice:string}[];
  summaryRefs:string[];
  skillsFromEvidence:{ref:string;term:string}[];
};
const fieldCodes={summary:"R",experience:"P",skills:"K",education:"E",languages:"B"} as const;
const measured=/\b\d+(?:[.,]\d+)?\s*(?:%|persen|klien|pelanggan|dokumen|invoice|laporan|pengguna|transaksi|jam|menit|clients?|users?|hours?|tickets?|reports?)/i;
export const positiveEvidence=(s:string)=>!/\b(?:belum (?:pernah|menguasai|menggunakan)|tidak pernah|no experience|want to learn|ingin (?:belajar|mempelajari))\b/i.test(s);
export function relevantLines(lines:string[],focus:string) {
  const tokens=new Set((focus.toLowerCase().match(/[\p{L}\d+#.]{3,}/gu)??[]).filter(s=>!["dan","dengan","yang","the","for","with","and"].includes(s)));
  const score=(s:string)=>[...new Set(s.toLowerCase().match(/[\p{L}\d+#.]{3,}/gu)??[])].filter(w=>tokens.has(w)).length*3+Number(measured.test(s));
  return lines.map((s,i)=>({s,i,score:score(s)})).sort((a,b)=>b.score-a.score||a.i-b.i).map(r=>r.s);
}
export function coachExcerpts(p:ResumeProfile,focus:string,name=""):Excerpt[] {
  const lines:Record<CoachField,string[]>={summary:[p.summary],experience:relevantLines(p.experience,focus).slice(0,7),
    skills:[p.skills.slice(0,28).join(", ")],education:p.education.slice(0,3),languages:[p.languages.join(", ")]};
  return (Object.keys(fieldCodes) as CoachField[]).flatMap(field=>lines[field].map((s,i)=>{
    const text=professionalText(s,name);
    return {id:`${fieldCodes[field]}${i+1}`,field,text:text.length<=300?text:text.slice(0,299).replace(/\s+\S*$/,"")+"…"};
  }).filter(s=>s.text.length>=2));
}
export function localCoaching(e:Excerpt[],target:string):CoachPlan {
  const first=(f:CoachField)=>e.find(v=>v.field===f&&positiveEvidence(v.text)), work=first("experience"), skills=first("skills"), summary=first("summary"),edu=first("education");
  const impact=e.find(v=>v.field==="experience"&&positiveEvidence(v.text)&&measured.test(v.text));
  const role=target?` untuk ${target}`:"";
  const highlights:CoachPlan["highlights"]=[], priorities:CoachPlan["priorities"]=[];
  if(impact??work)highlights.push({ref:(impact??work)!.id,advice:impact?"Pertahankan butir ini: pembaca dapat melihat skala pekerjaan Anda.":"Butir pengalaman ini bisa menjadi dasar contoh kerja saat wawancara."});
  if(skills)highlights.push({ref:skills.id,advice:"Keahlian sudah disebutkan secara eksplisit; pilih yang juga muncul pada iklan."});
  if(!highlights.length&&edu)highlights.push({ref:edu.id,advice:"Pendidikan ini bisa menjadi titik awal untuk memilih proyek atau tugas yang relevan."});
  if(!summary||summary.text.length<55)priorities.push({field:"summary",ref:summary?.id??"",advice:`Tulis ringkasan${role}: sebutkan bidang Anda, lalu satu tugas atau proyek dari pengalaman di bawah. Jangan menambah klaim baru.`});
  if(!work||!impact)priorities.push({field:"experience",ref:work?.id??"",advice:work?"Perjelas kontribusi pada butir ini: apa yang Anda kerjakan, cara mengerjakannya, dan apa yang berubah? Tambahkan angka hanya jika dapat dibuktikan.":"Tambahkan satu pengalaman, magang, atau proyek nyata. Tulis peran dan hasilnya; proyek belajar tidak perlu disebut pekerjaan formal."});
  if(!skills||!work)priorities.push({field:"skills",ref:skills?.id??"",advice:skills?"Tautkan satu keahlian di sini dengan contoh pemakaian pada proyek nyata.":"Sebutkan alat atau metode yang benar-benar Anda gunakan, bukan semua kata kunci dari iklan."});
  if(!priorities.length)priorities.push({field:"experience",ref:work!.id,advice:`Letakkan butir yang paling relevan${role} lebih dulu. Bedakan hasil kerja Anda dari hasil keseluruhan tim.`});
  return {highlights,priorities:priorities.slice(0,3),summaryRefs:uniq([(impact??work??summary??edu)?.id??"",skills?.id??""]),skillsFromEvidence:[]};
}
export function groundedPlan(input:unknown,e:Excerpt[]):input is CoachPlan {
  if(!record(input)||!Array.isArray(input.highlights)||!Array.isArray(input.priorities)||!Array.isArray(input.summaryRefs)||!Array.isArray(input.skillsFromEvidence))return false;
  const evidence=new Map(e.map(x=>[x.id,x]));
  const nums=new Set(e.flatMap(x=>x.text.match(/\d+(?:[.,]\d+)?%?/g)??[]));
  const advice=(v:unknown)=>typeof v==="string"&&v.trim().length>=12&&v.length<=360&&!/https?:|@/.test(v)&&
    (v.match(/\d+(?:[.,]\d+)?%?/g)??[]).every(n=>nums.has(n));
  return input.highlights.length<=3 && input.highlights.every(h=>record(h)&&typeof h.ref==="string"&&evidence.has(h.ref)&&advice(h.advice)) &&
    input.priorities.length>=1&&input.priorities.length<=3&&input.priorities.every(a=>record(a)&&typeof a.field==="string"&&Object.hasOwn(fieldCodes,a.field)&&typeof a.ref==="string"&&
      (a.ref?evidence.get(a.ref)?.field===a.field:!e.some(x=>x.field===a.field))&&advice(a.advice)) &&
    input.summaryRefs.length<=3&&(!e.some(x=>positiveEvidence(x.text))||input.summaryRefs.length>0)&&input.summaryRefs.every(id=>typeof id==="string"&&evidence.has(id)&&positiveEvidence(evidence.get(id)!.text)) &&
    input.skillsFromEvidence.length<=6&&input.skillsFromEvidence.every(s=>{
      if(!record(s)||typeof s.ref!=="string"||typeof s.term!=="string"||s.term.trim().length<2||s.term.length>60||/[<>\n@]/.test(s.term))return false;
      const proof=evidence.get(s.ref);
      if(!proof||!["experience","summary","skills"].includes(proof.field)||!positiveEvidence(proof.text))return false;
      const term=s.term.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
      return new RegExp(`(?<![\\p{L}\\d])${term}(?![\\p{L}\\d])`,"iu").test(proof.text);
    });
}
export function assembleReview(p:ResumeProfile,e:Excerpt[],plan:CoachPlan,meta:Pick<CVReview,"target"|"engine"|"key"|"note">):CVReview {
  const get=(id:string)=>e.find(x=>x.id===id);
  const summary=uniq(plan.summaryRefs).map(ref=>get(ref)!).filter(Boolean).map(x=>{
    const prefix=x.field==="skills"?"Keahlian: ":x.field==="education"?"Pendidikan: ":x.field==="languages"?"Bahasa: ":"";
    return `${prefix}${x.text}`.replace(/[.;]+$/,"")+".";
  }).join(" ");
  const suggestion=summary.length<=500?summary:summary.slice(0,499).replace(/\s+\S*$/,"")+"…";
  return {...meta,highlights:plan.highlights.map(h=>({field:get(h.ref)!.field,quote:get(h.ref)!.text,advice:h.advice})),
    priorities:plan.priorities.map(a=>({field:a.field,quote:get(a.ref)?.text??null,advice:a.advice})),
    skillProofs:plan.skillsFromEvidence.map(s=>({term:s.term,quote:get(s.ref)!.text})),
    suggested:{...profileFacts(p),skills:distinctSkills([...p.skills,...plan.skillsFromEvidence.map(s=>s.term)]).slice(0,60),summary:suggestion||p.summary}};
}
