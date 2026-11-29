import { webUrl } from "./matchingEngine";
import type { Listing } from "@/types/career";

export const sourceSites = {
  Remotive: "https://remotive.com/remote-jobs",
  Arbeitnow: "https://www.arbeitnow.com",
  Jobicy: "https://jobicy.com/jobs",
  "Remote OK": "https://remoteok.com",
  Himalayas: "https://himalayas.app/jobs",
  Lever: "https://jobs.lever.co/GoToGroup",
  Greenhouse: "https://job-boards.greenhouse.io/xendit",
} as const;
export type SourceKind = keyof typeof sourceSites;

export function listingLink(job: Pick<Listing, "external_url" | "source_name">) {
  const link = webUrl(job.external_url);
  if (link && job.source_name === "Himalayas" && new URL(link).hostname === "himalayas.app") {
    const url = new URL(link);
    url.searchParams.set("utm_source", "api");
    return url.href;
  }
  return link;
}

export function portalSearch(role: string) {
  const keyword = encodeURIComponent(role.trim().slice(0, 120));
  return [
    { name: "JobStreet", href: keyword ? `https://id.jobstreet.com/jobs?keywords=${keyword}` : "https://id.jobstreet.com/jobs" },
    { name: "Glints", href: `https://glints.com/id/opportunities/jobs/explore${keyword ? `?keyword=${keyword}` : ""}` },
    { name: "LinkedIn", href: `https://www.linkedin.com/jobs/search/?location=Indonesia${keyword ? `&keywords=${keyword}` : ""}` },
    { name: "Dealls", href: "https://dealls.com/loker" },
  ];
}
