import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const port = Number(process.env.KARIRPILOT_TEST_PORT || 3275), baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir:"./tests/browser", timeout:90000, expect:{timeout:12000}, workers:1, reporter:"list",
  use:{baseURL, viewport:{width:1366,height:900},launchOptions:{executablePath:process.env.CHROMIUM_PATH || (existsSync("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe") ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" : undefined)}},
  webServer:{command:`node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port ${port}`,url:baseURL,reuseExistingServer:!process.env.CI,timeout:120000,
    env:{NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_ANON_KEY:"",GEMINI_API_KEY:"",RESEND_API_KEY:"",NEXT_TELEMETRY_DISABLED:"1"}},
});
