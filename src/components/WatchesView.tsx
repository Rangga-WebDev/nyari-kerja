"use client";
import { useState, type FormEvent } from "react";
import { Clock, Plus, Save, Trash2 } from "lucide-react";
import { trimList } from "@/lib/matchingEngine";
import { validZone } from "@/lib/radar";
import type { Watch } from "@/types/career";
import { Action } from "./UI";
import type { Workbench } from "./useWorkbench";

export default function WatchesView({w,emailReady}:{w:Workbench;emailReady:boolean}) {
  const p=w.state.prefs,[rows,setRows]=useState<Watch[]>(p.watches),[zone,setZone]=useState(p.time_zone);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();const f=new FormData(e.currentTarget),field=(k:string)=>String(f.get(k)??"").trim();
    if(!validZone(zone)){w.setError("Zona waktu tidak dikenal. Gunakan zona perangkat atau nama IANA seperti Asia/Makassar.");return;}
    const watches=rows.map(({id})=>({id,name:field(`${id}-name`),roles:trimList(field(`${id}-roles`)),locations:trimList(field(`${id}-locations`)),companies:trimList(field(`${id}-companies`))}));
    await w.savePrefs({...p,watches,home_country:field("home"),time_zone:zone,strict_salary:f.has("strict"),
      min_salary_idr:Number(field("salary")),daily_email:f.has("daily"),deadline_email:f.has("deadline"),digest_hour:Number(field("hour")),autopilot_daily:f.has("autopilot")});
  }
  return <section id="pantauan" className="mt-8" aria-labelledby="watch-title"><div className="section-rule"><h2 id="watch-title">Pantauan & Ringkasan</h2></div>
    <p className="mb">Atur sekali apa yang ingin ditemukan Job Scout. Semua pantauan diproses bersama tanpa memakai Gemini.</p>
    <form className="stack" onSubmit={submit}><section className="panel stack"><h3>Pencarian tersimpan</h3>
    <p>{rows.length?"Iklan cukup cocok dengan salah satu pantauan. Mode kerja dan kata yang dihindari tetap mengikuti CV & Preferensi.":"Tanpa pantauan khusus, radar memakai posisi dan wilayah dari CV & Preferensi."}</p>
    {rows.map(r=><fieldset className="watch-row stack" key={r.id}><legend>{r.name||"Pantauan baru"}</legend>
      <label>Nama pantauan<input name={`${r.id}-name`} maxLength={70} required defaultValue={r.name}/></label>
      <label>Posisi (pisahkan dengan koma)<input name={`${r.id}-roles`} maxLength={300} defaultValue={r.roles.join(", ")} placeholder="Frontend, UI Engineer"/></label>
      <div className="pair"><label>Wilayah pantauan<input name={`${r.id}-locations`} maxLength={300} defaultValue={r.locations.join(", ")} placeholder="Indonesia, Remote Global"/></label>
      <label>Perusahaan pilihan<input name={`${r.id}-companies`} maxLength={300} defaultValue={r.companies.join(", ")} placeholder="Kosongkan untuk semua"/></label></div>
      <Action icon={Trash2} onClick={()=>setRows(rows.filter(x=>x.id!==r.id))}>Hapus pantauan</Action></fieldset>)}
    <Action icon={Plus} disabled={rows.length>=8} onClick={()=>setRows([...rows,{id:crypto.randomUUID(),name:"",roles:[],locations:[],companies:[]}])}>Tambah pantauan</Action></section>
    <section className="panel stack"><h3>Kelayakan wilayah dan gaji</h3><div className="pair"><label>Negara tempat Anda bekerja<input name="home" required maxLength={80} defaultValue={p.home_country}/></label>
      <label>Zona waktu radar<input required value={zone} maxLength={80} onChange={e=>setZone(e.target.value)} list="radar-zones"/><datalist id="radar-zones">{["Asia/Jakarta","Asia/Makassar","Asia/Jayapura","UTC","Europe/London","America/New_York"].map(k=><option key={k}>{k}</option>)}</datalist></label></div>
      <Action icon={Clock} onClick={()=>setZone(Intl.DateTimeFormat().resolvedOptions().timeZone)}>Pakai zona waktu perangkat</Action>
      <label>Gaji minimum per bulan (Rp)<input type="number" name="salary" min="0" max="100000000000" defaultValue={p.min_salary_idr}/></label>
      <div className="checks"><label><input name="strict" type="checkbox" defaultChecked={p.strict_salary}/>Jika ada batas gaji, sembunyikan nominal yang tidak diketahui atau tidak dapat dibandingkan.</label></div>
      <p>Label wilayah mengikuti keterangan iklan, bukan jaminan izin kerja. Remote khusus negara lain ditampilkan terpisah.</p></section>
    <section className="panel stack"><h3>Ringkasan pribadi, pengingat & autopilot harian</h3><p>Dashboard selalu tersedia. Email ringkasan hanya untuk akun Anda, maksimal satu per hari.</p>
      <div className="checks"><label><input type="checkbox" name="daily" defaultChecked={p.daily_email}/>Kirim peluang baru yang belum saya baca</label>
      <label><input type="checkbox" name="deadline" defaultChecked={p.deadline_email}/>Sertakan pengingat lowongan yang saya simpan</label>
      <label><input type="checkbox" name="autopilot" defaultChecked={p.autopilot_daily}/>Jalankan 3 agen otomatis sekali sehari, termasuk saat situs ditutup</label></div>
      <label>Mulai jam lokal (0–23)<input type="number" name="hour" required min={0} max={23} defaultValue={p.digest_hour}/></label>
      <p className="footnote">{w.preview?"Ini simulasi tab. Tidak ada email atau jadwal sungguhan.":`${emailReady?"Konfigurasi Resend terdeteksi di server web.":"Server web tidak memakai konfigurasi Resend."} Ringkasan dan autopilot harian memakai worker terjadwal di README. Tanpa worker, keduanya tidak berjalan saat situs ditutup.`}</p>
      <p>Autopilot harian mengikuti mode Agen 3, batas harian, dan ambang Anda. Pengingat muncul pada hari pilihan Anda, atau dua hari sebelum tenggat resmi. Tidak ada email jika tak ada isi baru.</p></section>
    <Action icon={Save} className="primary" type="submit" disabled={w.busy}>Simpan pengaturan pantauan</Action></form></section>;
}
