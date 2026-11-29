import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";

const poppins = Poppins({ subsets:["latin"], weight:["400","500","600","700"], display:"swap",variable:"--font-poppins" });
export const metadata: Metadata = { title:"KarirPilot — Buku kerja pencari kerja",description:"Cari lowongan, audit kecocokan CV dan lacak setiap lamaran bersama tiga agen KarirPilot." };
export default function RootLayout({ children }: Readonly<{ children:React.ReactNode }>) {
  return <html lang="id" className={poppins.variable}><body><a className="skip" href="#utama">Lewati ke konten utama</a>{children}</body></html>;
}
