import "server-only";
import type { Listing, UserPreferences } from "@/types/career";
import type { SourceKind } from "./jobSources";
import { applyEmail, plain, uniq, webUrl } from "./matchingEngine";
import { assess, combineListings, feedPreferences, sourceDate, sourceDay } from "./radar";
import { record } from "./manual";

export type Feed = { kind: SourceKind; name: string; url: string; company?: string };
const simple = (kind: SourceKind, url: string): Feed => ({ kind, name: kind, url });
const UNKNOWN = "Tidak dicantumkan";

function boards(kind: "Lever" | "Greenhouse", base: string, extra = ""): Feed[] {
  const slugs = [base, ...extra.split(",").map(s => s.trim())];
  const seen = new Set<string>();
  return slugs.filter(s => {
    if (!/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(s) || seen.has(s.toLowerCase())) return false;
    seen.add(s.toLowerCase()); return true;
  }).slice(0, 5).map(slug => {
    const company = slug === "GoToGroup" ? "GoTo Group" : slug === "xendit" ? "Xendit" : slug;
    return { kind, name: `${kind} (${company})`, company, url: kind === "Lever"
      ? `https://api.lever.co/v0/postings/${slug}?mode=json&limit=100`
      : `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true` };
  });
}
export function scoutFeeds(prefs?: Pick<UserPreferences,"target_roles"|"preferred_locations">, lever = process.env.SCOUT_LEVER_BOARDS, greenhouse = process.env.SCOUT_GREENHOUSE_BOARDS): Feed[] {
  const roles = prefs?.target_roles.map(s => s.trim()).filter(Boolean) ?? [];
  const keyword = roles.join(",");
  const jobicy = new URL("https://jobicy.com/api/jobs?count=100");
  if (roles.length && roles.every(s => s.length >= 2 && /^[\p{L}\d +#.&-]+$/u.test(s)) && keyword.length <= 70) jobicy.searchParams.set("tag", keyword);
  const himalayas = new URL("https://himalayas.app/jobs/api/search?sort=recent");
  if (roles.length === 1 && jobicy.searchParams.has("tag")) himalayas.searchParams.set("q", roles[0]);
  const locations = prefs?.preferred_locations ?? [];
  if (locations.some(s => /^indonesia$/i.test(s)) && locations.every(s => /^(indonesia|remote global|worldwide|global)$/i.test(s))) himalayas.searchParams.set("country","ID");
  return [
    simple("Remotive", "https://remotive.com/api/remote-jobs?limit=80"),
    simple("Arbeitnow", "https://www.arbeitnow.com/api/job-board-api"),
    simple("Jobicy", jobicy.href),
    simple("Remote OK", "https://remoteok.com/api"),
    simple("Himalayas", himalayas.href),
    ...boards("Lever", "GoToGroup", lever), ...boards("Greenhouse", "xendit", greenhouse),
  ];
}
const clean = (v: unknown, max = 250) => typeof v === "string" ? plain(v.slice(0, max * 4)).slice(0, max) : "";
const strings = (v: unknown) => Array.isArray(v) ? v.map(x => clean(x)).filter(Boolean) : [];
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (s: string) => /^[a-z]{2}$/i.test(s) ? countryNames.of(s.toUpperCase()) ?? s : s;
function pay(lo: unknown, hi: unknown, currency: unknown, period: unknown) {
  const min = typeof lo === "number" && Number.isFinite(lo) && lo > 0 ? lo : 0;
  const max = typeof hi === "number" && Number.isFinite(hi) && hi > 0 ? hi : 0;
  if (!min && !max) return "";
  const amounts = min ? (max > min ? `${min}–${max}` : `${min}`) : `${max}`;
  return `${min ? "" : "Maksimal "}${clean(currency, 12) || "Mata uang tidak dicantumkan"} ${amounts} (${clean(period, 32) || "periode tidak dicantumkan"})`;
}
function workMode(hint: string) {
  return /\bhybrid\b/i.test(hint) ? "Hybrid" : /\b(remote|wfh)\b/i.test(hint) ? "WFH / Remote" : /\bon[- ]?site\b/i.test(hint) ? "Onsite" : UNKNOWN;
}

export function parseFeed(feed: Feed, payload: unknown, now = Date.now()): Listing[] {
  const rows = feed.kind === "Remote OK" || feed.kind === "Lever" ? payload : record(payload) ? payload[feed.kind === "Arbeitnow" ? "data" : "jobs"] : undefined;
  if (!Array.isArray(rows)) throw new Error("format respons berubah");
  const candidates = rows.slice(0, 1000).filter(r => !(record(r) && (
    (feed.kind === "Remote OK" && "legal" in r) ||
    (feed.kind === "Himalayas" && typeof r.expiryDate === "number" && r.expiryDate * 1000 <= now))));
  const listings = candidates.filter(record).flatMap(r => {
    let url = r.url, title = r.title, company = r.company_name, area = clean(r.location), desc = r.description;
    let mode = "WFH / Remote", salary = clean(r.salary), email = "";
    let published_at:string|null=null,published_on:string|null=null,deadline_at:string|null=null,deadline_on:string|null=null,expires_at:string|null=null;
    switch (feed.kind) {
      case "Remotive": area = clean(r.candidate_required_location); published_at=sourceDate(r.publication_date);published_on=sourceDay(clean(r.publication_date).slice(0,10));break;
      case "Arbeitnow":
        published_at=sourceDate(r.created_at,"seconds");
        mode = r.remote === true ? mode : /\bhybrid\b/i.test(`${clean(title)} ${clean(desc, 16000)}`) ? "Hybrid" : r.remote === false ? "Onsite" : UNKNOWN;
        break;
      case "Jobicy":
        published_at=sourceDate(r.pubDate);
        title = r.jobTitle; company = r.companyName; area = clean(r.jobGeo); desc = r.jobDescription || r.jobExcerpt;
        salary = pay(r.salaryMin, r.salaryMax, r.salaryCurrency, r.salaryPeriod);
        break;
      case "Remote OK":
        published_at=sourceDate(r.epoch,"seconds")??sourceDate(r.date);
        title = r.position; company = r.company; salary = pay(r.salary_min, r.salary_max, r.salary_currency, r.salary_period);
        break;
      case "Himalayas": {
        // pubDate is the last update, and expiryDate is the listing expiry, not an employer deadline.
        expires_at=sourceDate(r.expiryDate,"seconds");
        url = r.applicationLink; company = r.companyName; desc = r.description || r.excerpt;
        const regions = strings(r.locationRestrictions).map(countryName);
        area = regions.length ? regions.join(", ") : Array.isArray(r.locationRestrictions) && !r.locationRestrictions.length ? "Remote Global" : "";
        const offsets=Array.isArray(r.timezoneRestrictions)?r.timezoneRestrictions.filter((x):x is number=>typeof x==="number"&&x>=-12&&x<=14):[];
        if (offsets.length && offsets.length<25) area+=`${area?" · ":""}Zona waktu UTC: ${offsets.join(", ")}`;
        salary = pay(r.minSalary, r.maxSalary, r.currency, r.salaryPeriod);
        break;
      }
      case "Lever": {
        // Lever createdAt is creation of a posting, not necessarily publication.
        const categories = record(r.categories) ? r.categories : {};
        url = r.hostedUrl; title = r.text; company = feed.company;
        area = uniq([...strings(categories.allLocations), clean(categories.location), countryName(clean(r.country))]).join(", ");
        mode = workMode(clean(r.workplaceType));
        const details = Array.isArray(r.lists) ? r.lists.filter(record).map(x => `${clean(x.text)}\n${clean(x.content, 6000)}`) : [];
        desc = [clean(r.descriptionPlain || r.description, 16000), ...details, clean(r.additionalPlain, 2000)].filter(Boolean).join("\n");
        if (record(r.salaryRange)) salary = pay(r.salaryRange.min, r.salaryRange.max, r.salaryRange.currency, r.salaryRange.interval);
        break;
      }
      case "Greenhouse":
        published_at=sourceDate(r.first_published);deadline_at=sourceDate(r.application_deadline);deadline_on=sourceDay(r.application_deadline);
        url = r.absolute_url; company = r.company_name || feed.company; area = record(r.location) ? clean(r.location.name) : "";
        mode = workMode(`${area} ${clean(title)}`);
        // Greenhouse embeds entity-encoded HTML in JSON; decode before stripping tags.
        desc = clean(r.content, 64000); break;
    }
    const link = typeof url === "string" && url.length <= 2000 ? webUrl(url) : "";
    const position = clean(title), employer = clean(company), description = clean(desc, 16000);
    if (!link || !position || !employer) return [];
    if (feed.kind === "Remotive" || feed.kind === "Arbeitnow") email = applyEmail(description);
    return [{ source_name: feed.name, external_url: link, title: position, company: employer, location: area || UNKNOWN,
      work_mode: mode, salary_text: salary || UNKNOWN, description, hr_email: email, published_at,published_on,deadline_at,deadline_on,expires_at }];
  });
  if (candidates.length && !listings.length) throw new FeedError("tidak ada entri yang dapat dibaca");
  return listings;
}

class FeedError extends Error {
  constructor(message: string, readonly retryMs = 60000) { super(message); }
}
async function readFeed(feed: Feed) {
  const response = await fetch(feed.url, { headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const ms = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : retry ? Date.parse(retry) - Date.now() : 0;
    throw new FeedError(`HTTP ${response.status}`, Math.max(60000, ms || 0));
  }
  const reader = response.body?.getReader();
  if (!reader) throw new FeedError("respons kosong");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 8 * 1024 * 1024) { await reader.cancel(); throw new FeedError("respons terlalu besar"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return parseFeed(feed, JSON.parse(Buffer.concat(chunks).toString("utf8")));
}
// Cache public responses, not user matches. Raw feeds can exceed Next's 2 MB cache limit.
const cache = new Map<string, { until: number; rows: Promise<Listing[]> }>();
export function source(feed: Feed) {
  const entry = cache.get(feed.url);
  if (entry && entry.until > Date.now()) return entry.rows;
  if (cache.size >= 32 && !entry) cache.delete(cache.keys().next().value!);
  const rows: Promise<Listing[]> = readFeed(feed).catch((e: unknown) => {
    const failed = cache.get(feed.url);
    if (failed?.rows === rows) failed.until = Date.now() + (e instanceof FeedError ? e.retryMs : 60000);
    throw e;
  });
  cache.set(feed.url, { until: Date.now() + 6 * 3600000, rows });
  return rows;
}

export async function searchFeeds(prefs: UserPreferences, feeds = scoutFeeds(feedPreferences(prefs)), read = source) {
  const responses = await Promise.allSettled(feeds.map(read));
  const failures: string[] = [], counts: string[] = [], pools: Listing[][] = [];
  let scanned = 0;
  const rejected: Record<string,number> = {};
  responses.forEach((result, i) => {
    const name = feeds[i].name;
    if (result.status === "rejected") {
      const reason: unknown = result.reason;
      failures.push(`${name} (${reason instanceof FeedError ? reason.message : reason instanceof Error && reason.name === "TimeoutError" ? "waktu habis" : "respons tidak tersedia"})`);
    } else {
      scanned += result.value.length;
      const matches = result.value.filter(j=>{
        const {reject}=assess(j,prefs);
        if (reject) rejected[reject]=(rejected[reject]??0)+1;
        return !reject;
      });
      counts.push(`${name} ${matches.length}/${result.value.length}`);
      pools.push(matches);
    }
  });
  const matches: Listing[] = [];
  for (let i = 0; pools.some(pool => i < pool.length); i++) for (const pool of pools) {
    const j = pool[i];
    if(j)matches.push(j);
  }
  return { matches:combineListings(matches), scanned, counts, failures, rejected };
}
