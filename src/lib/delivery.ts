import "server-only";
import { validEmail } from "./matchingEngine";

export function senderReady() {
  return !!process.env.RESEND_API_KEY?.trim() && validEmail(process.env.RESEND_FROM_EMAIL?.trim()??"");
}
