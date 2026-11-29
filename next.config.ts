import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas", "nodemailer"],
  outputFileTracingIncludes: { "/": ["./supabase_schema.sql", "./supabase_daily.sql", "./.env.example"] },
};
export default config;
