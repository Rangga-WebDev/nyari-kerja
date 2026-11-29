// Canonical labels keep aliases from counting twice in a CV or a job requirement.
const aliases = [
  ["TypeScript","Typescript","TS"],["JavaScript","Javascript","JS"],["React","React.js","ReactJS"],["Next.js","NextJS"],["Vue","Vue.js","VueJS"],
  ["Angular"],["HTML","HTML5"],["CSS","CSS3"],["Tailwind CSS","TailwindCSS","Tailwind"],["Node.js","NodeJS"],["Python"],["Java"],["Go","Golang"],["PHP"],["C++"],["C#"],
  ["SQL"],["PostgreSQL","Postgres"],["Excel","Microsoft Excel","MS Excel"],["Power BI","PowerBI"],["Google Sheets","Google Spreadsheet"],["Tableau"],
  ["PowerPoint","Microsoft PowerPoint"],["Word","Microsoft Word","MS Word"],["Figma"],["UI/UX","UX/UI"],["Design System","Design Systems"],["User Research"],
  ["Prototyping"],["Accessibility","Aksesibilitas"],["Git"],["Docker"],["Kubernetes","K8s"],["AWS","Amazon Web Services"],["Agile"],["Scrum"],["Jira"],
  ["Project Management","Manajemen Proyek"],["Akuntansi","Accounting"],["Pembukuan","Bookkeeping"],["Rekonsiliasi","Reconciliation"],["Pajak","Taxation"],
  ["Administrasi","Administration"],["Entri Data","Data Entry"],["Komunikasi","Communication"],["Customer Service","Layanan Pelanggan","Pelayanan Pelanggan"],
  ["SEO","Search Engine Optimization"],["Copywriting"],["Analisis Data","Data Analysis","Data Analytics"],["Marketing","Pemasaran"],["Sales","Penjualan"],
  ["Inventaris","Inventory Management"],["Pengadaan","Procurement"],["Rekrutmen","Recruitment"],["Penggajian","Payroll"],["Canva"],["Adobe Illustrator"],["Adobe Photoshop"],
];
const fold=(s:string)=>s.normalize("NFKC").trim().toLowerCase();
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const byName=new Map(aliases.flatMap(([label,...rest])=>[label,...rest].map(alias=>[fold(alias),label] as const)));
export const canonicalSkill=(s:string)=>byName.get(fold(s))??s.trim();
function pattern(terms:string[]) {return new RegExp(`(?:^|[^\\p{L}\\d])(?:${terms.map(escape).join("|")})(?=$|[^\\p{L}\\d])`,"iu");}
const patterns=aliases.map(([label,...rest])=>({
  label, re:pattern(label==="Go"?["Golang","Go programming","bahasa Go"]:label==="Word"?rest:[label,...rest]),
}));
export function mentionedSkills(text:string,extra:string[]=[]) {
  const found=patterns.filter(({re})=>re.test(text)).map(x=>x.label);
  for(const name of ["Go","Word"])if(new RegExp(`(?:^|[,;|:]\\s*)${name}(?:$|\\s*[,;|])`,"m").test(text))found.push(name);
  for(const s of extra)if(!byName.has(fold(s))&&s.length>1&&pattern([s]).test(text))found.push(s);
  return distinctSkills(found);
}
export function distinctSkills(skills:string[]) {
  const found=new Map<string,string>();
  for(const entry of skills){const name=canonicalSkill(entry);if(name&&!found.has(fold(name)))found.set(fold(name),name);}
  return [...found.values()];
}
export function skillMatch(requiredText:string,cvSkills:string[]) {
  const required=mentionedSkills(requiredText,cvSkills);
  const mine=new Set(cvSkills.map(s=>fold(canonicalSkill(s))));
  return {required,matched:required.filter(s=>mine.has(fold(s))),missing:required.filter(s=>!mine.has(fold(s)))};
}
export function professionalText(value:string,name="") {
  const personal=/^(?:nama(?: lengkap)?|full name|alamat(?: lengkap)?|address|tgl\.? lahir|tanggal lahir|agama|nik|nomor ktp|marital status|status pernikahan|jenis kelamin|date of birth|gender|nationality|telepon|nomor hp|phone|e-?mail)\s*:/i;
  let text=value.split(/[\r\n|]/).map(s=>s.trim()).filter(s=>!personal.test(s)).join(" ")
    .replace(/[\w.%+-]+@[\w.-]+\.[\p{L}]{2,}|(?:https?:\/\/|www\.|(?:github|linkedin)\.com\/)[^\s<>]+/giu,"")
    .replace(/(?:\+?\d[\d ().-]{7,}\d)/g,s=>s.replace(/\D/g,"").length<9?s:"")
    .replace(/\s+/g," ").trim();
  if(name.trim().length>=2)text=text.replace(new RegExp(`(?<![\\p{L}\\d])${escape(name.trim())}(?![\\p{L}\\d])`,"giu"),"").trim();
  return text;
}

const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const monthAliases:Record<string,string>={mei:"may",agu:"aug",ags:"aug",okt:"oct",des:"dec"};
function monthIndex(value:string) {
  const parts=value.toLowerCase().replace(/\./g,"").split(/[\s/-]+/);
  const year=Number(parts[1]),m=Number(parts[0]);
  const month=Number.isInteger(m)&&m>=1&&m<=12?m-1:months.indexOf(monthAliases[parts[0].slice(0,3)]??parts[0].slice(0,3));
  return month>=0?year*12+month:null;
}
const namedMonth="(?:jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch|et)?|apr(?:il)?|may|mei|jun(?:e|i)?|jul(?:y|i)?|aug(?:ust)?|agu(?:stus)?|ags|sep(?:t(?:ember)?)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|des(?:ember)?)";
const monthDate=`(?:${namedMonth}\\.?\\s+|(?:0?[1-9]|1[0-2])[/\\-])(?:19|20)\\d{2}`;
const rangePattern=new RegExp(`\\b(${monthDate})\\s*(?:[-–—]|to|hingga|sampai|s\\/d)\\s*(${monthDate}|present|current|sekarang|saat ini)\\b`,"giu");
export function workMonths(lines:string[],asOf=new Date()) {
  const current=asOf.getUTCFullYear()*12+asOf.getUTCMonth(),spans:[number,number][]=[];
  for(const line of lines.filter(l=>!/^Proyek:/i.test(l)))for(const m of line.matchAll(rangePattern)) {
    const start=monthIndex(m[1]),last=/^(present|current|sekarang|saat ini)$/i.test(m[2])?current:monthIndex(m[2]);
    if(start!==null&&last!==null&&last>=start&&start<=current)spans.push([start,Math.min(last,current)+1]);
  }
  let last=0,count=0;
  for(const [a,b] of spans.sort((x,y)=>x[0]-y[0])) {count+=Math.max(0,b-Math.max(a,last));last=Math.max(last,b);}
  return count||null;
}
