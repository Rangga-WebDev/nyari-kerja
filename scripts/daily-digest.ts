import { createClient } from "@supabase/supabase-js";
import { collectDaily } from "../src/lib/scoutRun";
import { activeResume, checked, preferences } from "../src/lib/supabaseServer";
import { dayAt } from "../src/lib/radar";
import { validEmail } from "../src/lib/matchingEngine";
import { digestContent, sendDailyPacket, stillWanted, type Outbox } from "../src/lib/digest";
import { applierRun, consultantBatch } from "../src/lib/agents";
import { channelFor, gmailTransport } from "../src/lib/mailer";
import type { Agent, JobListing, Report } from "../src/types/career";

const message = (e:unknown) => e instanceof Error ? e.message : "Langkah tidak dapat diselesaikan.";
async function main() {
  const args=process.argv.slice(2);
  if(args.some(x=>x!=="--send"&&x!=="--dry-run")||(args.includes("--dry-run")&&args.includes("--send")))throw new Error("Gunakan --dry-run (bawaan) atau --send.");
  const send=args.includes("--send"), uid=process.env.DIGEST_USER_ID?.trim(),to=process.env.DIGEST_TO_EMAIL?.trim().toLowerCase();
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY, from=process.env.RESEND_FROM_EMAIL?.trim()??"";
  if(!uid||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uid)||!to||!validEmail(to)||!url||!key)
    throw new Error("Konfigurasi worker pribadi belum lengkap; lihat bagian Ringkasan terjadwal di README. Tidak ada email dikirim.");
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}),ctx={db,uid,email:to};
  const recipient=async ()=>{
    const r=await db.auth.admin.getUserById(uid);
    if(r.error||!r.data.user?.email||r.data.user.email.toLowerCase()!==to)throw new Error("Email akun tidak cocok dengan penerima yang ditetapkan operator.");
  };
  await recipient();
  const p=await preferences(ctx);
  if(!p.daily_email&&!p.deadline_email&&!p.autopilot_daily)return "Email dan autopilot nonaktif untuk akun ini.";
  const start=Date.now(),day=dayAt(start,p.time_zone);
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:p.time_zone,hour:"2-digit",hourCycle:"h23"}).format(start));
  if(send && hour<p.digest_hour)return "Belum masuk jam ringkasan lokal.";
  const log=(agent:Agent,status:string,summary:string,count=0)=>db.from("agent_runs").insert({user_id:uid,agent_name:agent,
    run_kind:agent==="scout"?"scan":agent==="consultant"?"audit":null,status,items_processed:count,summary_message:summary}).then(checked);
  const scan=async ()=>{
    const last=checked(await db.from("agent_runs").select("created_at").eq("user_id",uid).eq("run_kind","scan").in("status",["completed","partial"]).order("created_at",{ascending:false}).limit(1).maybeSingle());
    if(last&&start-Date.parse(last.created_at)<6*3600000&&dayAt(last.created_at,p.time_zone)===day)return;
    try {
      const r=await collectDaily(ctx,p);await log("scout",r.partial?"partial":"completed",`Pemantauan terjadwal. ${r.summary}`,r.count);
    } catch(e) { await log("scout","failed",`Radar terjadwal: ${message(e)}`);throw e; }
  };
  let notes="";
  // Opt-in daily autopilot, claimed once per local day so overlapping schedulers never repeat it.
  if(send&&p.autopilot_daily&&checked(await db.from("autopilot_days").upsert({user_id:uid,local_day:day},{onConflict:"user_id,local_day",ignoreDuplicates:true}).select("user_id"))?.length) {
    const done:string[]=[];
    try{await scan();}catch(e){done.push(`Job Scout memakai data tersimpan (${message(e)}).`);}
    try {
      const cv=await activeResume(ctx),channel=channelFor(ctx.email),mail={channel,transport:channel.ready?gmailTransport():null};
      for(const [agent,run] of [["consultant",()=>consultantBatch(ctx,p,cv)],["applier",()=>applierRun(ctx,p,cv,mail)]] as [Agent,()=>Promise<Report>][]) {
        try {const r=await run();await log(agent,r.partial?"partial":"completed",`Autopilot terjadwal. ${r.summary}`,r.count);done.push(r.summary);}
        catch(e){await log(agent,"failed",`Autopilot terjadwal: ${message(e)}`);done.push(message(e));}
      }
    } catch(e) { done.push(message(e)); }
    notes=`Autopilot hari ini: ${done.join(" ")}`;
  }
  if(!p.daily_email&&!p.deadline_email)return notes||"Autopilot sudah berjalan hari ini atau menunggu mode kirim.";
  const outbox=()=>db.from("daily_digest_runs").select("payload,created_at,sent_at").eq("user_id",uid).eq("local_day",day).maybeSingle<Outbox>().then(checked);
  let entry=await outbox();
  if(entry?.sent_at)return [notes,"Ringkasan sudah dikirim hari ini."].filter(Boolean).join(" ");
  if(send && (!validEmail(from)||!process.env.RESEND_API_KEY))throw new Error("Pengirim Resend belum dikonfigurasi.");
  if(!entry) {
    if(send && p.daily_email) {
      try { await scan(); } catch(e) {
        if(!p.deadline_email)throw e;
        console.error("Pemindaian gagal. Pengingat diperiksa dari data tersimpan.");
      }
    }
    const jobs:JobListing[]=[];
    for(let i=0;;i+=250) {
      const batch=checked(await db.from("jobs").select("*").eq("user_id",uid).in("decision",["new","saved"]).in("kanban_status",["scouted","qualified","queued"]).order("id").range(i,i+249).returns<JobListing[]>())??[];
      jobs.push(...batch);if(batch.length<250)break;
    }
    const packet=digestContent(jobs,p,to,from,start,p.daily_email?notes:"");
    if(!packet)return "Tidak ada peluang baru atau pengingat. Email tidak dikirim.";
    if(!send)return `Pratinjau data tersimpan: ${packet.jobs.length} peluang dan ${packet.reminders.length} pengingat. Tidak ada perubahan atau pengiriman.`;
    checked(await db.from("daily_digest_runs").upsert({user_id:uid,local_day:day,payload:packet},{onConflict:"user_id,local_day",ignoreDuplicates:true}));
    entry=await outbox();
  }
  if(!send)return "Ada ringkasan tertunda. Dry-run tidak mengirim atau mengubah data.";
  if(!entry)throw new Error("Ringkasan tidak dapat dipesan.");
  await recipient();
  const consent=await preferences(ctx);
  if(dayAt(Date.now(),consent.time_zone)!==day)return "Hari lokal berubah. Jalankan pada siklus berikutnya.";
  if(Number(new Intl.DateTimeFormat("en-GB",{timeZone:consent.time_zone,hour:"2-digit",hourCycle:"h23"}).format(Date.now()))<consent.digest_hour)
    return "Menunggu jam ringkasan yang baru.";
  const ids=[...new Set([...entry.payload.jobs,...entry.payload.reminders.map(r=>r.id)])],latest:JobListing[]=[];
  for(let i=0;i<ids.length;i+=40)latest.push(...(checked(await db.from("jobs").select("*").eq("user_id",uid).in("id",ids.slice(i,i+40)).returns<JobListing[]>())??[]));
  if(!stillWanted(entry.payload,latest,consent))return "Ringkasan tertunda tidak dikirim karena status kartu atau preferensi berubah.";
  return sendDailyPacket({uid,day,to,prefs:consent,entry,
    send:async (packet,idempotencyKey)=>{
      const r=await fetch("https://api.resend.com/emails",{method:"POST",signal:AbortSignal.timeout(12000),
        headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},
        body:JSON.stringify({from:packet.from,to:[to],subject:packet.subject,text:packet.text})});
      if(!r.ok||typeof (await r.json())?.id!=="string")throw new Error(`Tanda terima Resend belum diperoleh (HTTP ${r.status}); percobaan ulang memakai kunci yang sama.`);
    },finish:async()=>{checked(await db.rpc("finish_daily_digest",{owner_id:uid,send_day:day}));}});
}
main().then(result=>console.log(result)).catch((e:unknown)=>{console.error(e instanceof Error?e.message:"Worker gagal.");process.exitCode=1;});
