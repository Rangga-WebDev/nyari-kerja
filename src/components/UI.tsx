"use client";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, Compass, Copy, X, type LucideIcon } from "lucide-react";
import { listingLink } from "@/lib/jobSources";
import type { Listing } from "@/types/career";

export function SourceCredit({ job, preview }: { job: Pick<Listing,"external_url"|"source_name">; preview: boolean }) {
  const link = preview ? "" : listingLink(job);
  return link ? <a href={link} target="_blank" rel="noreferrer">{job.source_name}</a> : <>{job.source_name}</>;
}

export function Action({ icon:Icon,children,className="",type="button",...props }: ButtonHTMLAttributes<HTMLButtonElement> & {icon:LucideIcon}) {
  return <button type={type} className={`btn ${className}`} {...props}><Icon aria-hidden="true" size={19}/><span>{children}</span></button>;
}
export function Brand() {
  return <div className="brand"><span className="brand-mark"><Compass size={28} aria-hidden="true"/></span><span>Karir<strong>Pilot</strong></span></div>;
}
export function Masthead() {
  return <header className="masthead"><Brand/><span className="eyebrow edition">BUKU KERJA DIGITAL <span className="rule"/> EDISI 01</span></header>;
}
export function Heading({ kicker,title,children }: {kicker:string;title:string;children?:ReactNode}) {
  return <header className="page-heading"><span className="eyebrow">{kicker}</span><h1>{title}</h1>{children && <p>{children}</p>}</header>;
}
export function Dialog({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); },[]);
  return <dialog ref={ref} aria-labelledby={id} onCancel={e => { e.preventDefault();onClose(); }} className={wide ? "wide-dialog" : ""}>
    <div className="dialog-head"><h2 id={id}>{title}</h2><Action icon={X} onClick={onClose}>Tutup</Action></div>{children}</dialog>;
}
export function CopyButton({ value,label }: {value:string;label:string}) {
  const [status,set] = useState<"idle"|"ok"|"manual">("idle");
  return <div><Action icon={status === "ok" ? Check : Copy} onClick={async () => {
    try { await navigator.clipboard.writeText(value);set("ok"); } catch { set("manual"); }
  }}>{label}</Action>{status === "ok" && <span className="copy-note" role="status">Tersalin.</span>}
  {status === "manual" && <label>Salin manual dari kotak ini<textarea readOnly value={value} onFocus={e => e.currentTarget.select()}/></label>}</div>;
}
export const stamp = (d:string) => new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeStyle:"short"}).format(new Date(d));
export function RouteArt() {
  return <figure className="route-art"><figcaption><span className="eyebrow">ATLAS KARIER</span><span className="folio">FIG. 01</span></figcaption>
    <svg viewBox="0 0 360 160" aria-hidden="true" focusable="false"><defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#d4d9d3" strokeWidth="0.8"/></pattern></defs>
      <rect width="360" height="160" fill="url(#grid)"/><g fill="none" stroke="#c1cabb" strokeWidth="1.2"><path d="M-40 164C42 143 26 44 117 67S209 141 249 83S310 13 389 35"/><path d="M-35 178C50 154 35 58 116 80S217 155 258 92S317 27 389 49"/><path d="M-29 193C63 166 48 73 120 94S222 171 268 100S328 38 390 62"/></g>
      <path d="M34 118C89 118 103 41 160 58S222 129 308 40" fill="none" stroke="#1D3557" strokeWidth="3" strokeDasharray="6 4"/>
      {[[34,118],[160,58],[308,40]].map(([x,y],i) => <g key={x}><circle cx={x} cy={y} r="14" fill={i === 2 ? "#1D3557" : "#f7f6f2"} stroke="#1D3557" strokeWidth="2"/><text x={x} y={y+4.5} textAnchor="middle" fill={i === 2 ? "white" : "#1D3557"} fontSize="12" fontWeight="700">{`0${i+1}`}</text></g>)}</svg>
    <div className="route-caption team-caption"><span>Job Scout</span><span>Career Consultant</span><span>Auto-Applier</span></div></figure>;
}
