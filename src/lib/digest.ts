import type { JobListing, UserPreferences } from "@/types/career";
import { listingLink } from "./jobSources";
import { dayAt, dueSoon, isApplied, ranked, reminderDate } from "./radar";

export type DigestPacket = { jobs:string[]; reminders:{id:string;day:string}[]; text:string; subject:string; to:string; from:string };
export function digestContent(jobs:JobListing[],p:UserPreferences,to:string,from:string,now=Date.now(),notes=""):DigestPacket|null {
  const rows=p.daily_email ? ranked(jobs,p,now).filter(({j,analysis,fresh})=>
    !analysis.reject && analysis.geo.kind!=="restricted" && fresh!=="older" && !j.seen_at && !j.digest_at && (j.decision??"new")==="new" && !isApplied(j)) : [];
  const reminders=p.deadline_email ? jobs.filter(j=>dueSoon(j,p.time_zone,now)&&reminderDate(j,p.time_zone)!==j.reminded_for) : [];
  if(!rows.length&&!reminders.length&&!notes)return null;
  const top=rows.slice(0,10),day=dayAt(now,p.time_zone);
  const text=[`Radar pribadi ${day} (${p.time_zone})`,...(notes?[notes]:[]),
    ...top.map(({j,fresh,analysis})=>`${fresh==="published"?"Terbit hari ini":"Baru ditemukan; bukan tanggal terbit"}: ${j.title} — ${j.company}\n${analysis.geo.label} · ${j.salary_text}\nSumber: ${j.source_name} ${listingLink(j)||"(iklan teks manual)"}`),
    ...(rows.length>top.length?[`${rows.length-top.length} peluang lain tersedia di dashboard.`]:[]),
    ...reminders.map(j=>`${j.reminder_on?"Pengingat pribadi":"Mendekati tenggat"} ${reminderDate(j,p.time_zone)}: ${j.title} — ${j.company}\n${j.source_name}: ${listingLink(j)||"(iklan teks manual)"}`),
    "Lamaran portal tetap Anda kirim sendiri lewat Lamar 1-Klik. Untuk berhenti menerima email, matikan opsi di CV & Preferensi → Pantauan & Ringkasan."].join("\n\n");
  return {jobs:top.map(r=>r.j.id),reminders:reminders.map(j=>({id:j.id,day:reminderDate(j,p.time_zone)!})),subject:`KarirPilot ${day}: ${rows.length} peluang, ${reminders.length} pengingat`,text,to,from};
}
export type Outbox = {payload:DigestPacket;created_at:string;sent_at:string|null};
export function stillWanted(packet:DigestPacket,jobs:JobListing[],p:UserPreferences,now=Date.now()) {
  const rows=new Map(jobs.map(j=>[j.id,j]));
  return packet.jobs.every(id=>{
    const j=rows.get(id);if(!j||!p.daily_email||j.seen_at||j.digest_at||(j.decision??"new")!=="new"||isApplied(j))return false;
    const [r]=ranked([j],p,now);return !r.analysis.reject&&r.analysis.geo.kind!=="restricted"&&r.fresh!=="older";
  }) && packet.reminders.every(r=>{
    const j=rows.get(r.id);return !!j&&p.deadline_email&&dueSoon(j,p.time_zone,now)&&reminderDate(j,p.time_zone)===r.day&&j.reminded_for!==r.day;
  });
}
export async function sendDailyPacket(args:{
  uid:string;day:string;to:string;prefs:UserPreferences;entry:Outbox;
  send:(packet:DigestPacket,key:string)=>Promise<void>;finish:()=>Promise<void>;now?:number;
}) {
  const {uid,day,to,prefs,entry}=args, p=entry.payload;
  if(entry.sent_at)return "Ringkasan hari ini sudah dikirim.";
  if(p.to!==to || (p.jobs.length&&!prefs.daily_email) || (p.reminders.length&&!prefs.deadline_email))return "Pengiriman dibatalkan karena izin atau penerima berubah.";
  if((args.now??Date.now())-Date.parse(entry.created_at)>=23*3600000)throw new Error("Tanda terima terlalu lama untuk dicoba ulang dengan aman. Periksa riwayat Resend.");
  await args.send(p,`karirpilot-radar-${uid}-${day}`);await args.finish();
  return "Ringkasan diterima Resend.";
}
