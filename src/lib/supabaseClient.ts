"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isConfigured, publicKey, publicUrl } from "./config";

let client: SupabaseClient | undefined;
export function browserDB() {
  if (!isConfigured || !publicKey || !publicUrl) throw new Error("Selesaikan konfigurasi Supabase atau buka pratinjau.");
  return client ??= createClient(publicUrl, publicKey);
}
