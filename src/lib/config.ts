const placeholder = /proyek[-_ ]?anda|your[-_ ]?(project|key)|placeholder|contoh|ganti[-_]|\.{3}|\*{2,}|[<>]/i;
export function configured(url: string | undefined, key: string | undefined) {
  if (!url || !key || placeholder.test(url) || placeholder.test(key)) return false;
  try {
    const u = new URL(url);
    if (u.username || u.password || u.search || u.hash || !((u.protocol === "https:" && u.hostname.includes(".")) || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname)))) return false;
    if (/^sb_publishable_[\w-]{12,}$/.test(key)) return true;
    const [head, payload, signature, extra] = key.split(".");
    if (!head || !payload || !signature || extra !== undefined) return false;
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role === "anon";
  } catch { return false; }
}
export const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
export const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
export const isConfigured = configured(publicUrl, publicKey);
