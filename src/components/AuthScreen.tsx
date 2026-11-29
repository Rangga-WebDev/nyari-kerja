"use client";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, LogIn, UserPlus } from "lucide-react";
import { browserDB } from "@/lib/supabaseClient";
import { Action, Heading, Masthead, RouteArt } from "./UI";

export default function AuthScreen() {
  const [signup,setSignup] = useState(false), [show,setShow] = useState(false), [busy,setBusy] = useState(false), [note,setNote] = useState("");
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);setBusy(true);setNote("");
    try {
      const creds = { email:String(f.get("email")).trim(),password:String(f.get("password")) };
      const auth = browserDB().auth;
      const {data,error} = signup ? await auth.signUp(creds) : await auth.signInWithPassword(creds);
      if (error) setNote(error.code === "invalid_credentials" ? "Email atau kata sandi tidak cocok." : error.code === "email_not_confirmed" ? "Konfirmasikan email Anda sebelum masuk." : "Belum berhasil masuk atau mendaftar. Periksa isian, koneksi, dan pengaturan Email di Supabase.");
      else if (!data.session) setNote("Periksa kotak masuk untuk konfirmasi, lalu masuk dengan kata sandi Anda.");
    } catch { setNote("Tidak dapat menghubungi Supabase. Periksa koneksi Anda."); } finally { setBusy(false); }
  }
  return <div className="cover"><Masthead/><main id="utama" className="auth-grid"><section className="panel"><Heading kicker="AKSES PRIBADI / 01" title={signup ? "Daftar akun KarirPilot" : "Masuk ke ruang kerja"}>CV, lowongan, dan lamaran hanya tampil di akun Anda.</Heading>
    <form className="stack" onSubmit={submit}><label>Email<input type="email" name="email" autoComplete="email" required/></label>
    <label>Kata sandi<input type={show ? "text" : "password"} name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : 1} required/></label>
    <Action icon={show ? EyeOff : Eye} aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}</Action>
    {note && <p role="status" className="notice">{note}</p>}
    <Action type="submit" className="primary" icon={signup ? UserPlus : LogIn} disabled={busy}>{busy ? "Memproses…" : signup ? "Daftar akun" : "Masuk"}</Action></form>
    <Action className="quiet" icon={KeyRound} onClick={() => {setSignup(!signup);setNote("");}}>{signup ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar"}</Action></section><RouteArt/></main></div>;
}
