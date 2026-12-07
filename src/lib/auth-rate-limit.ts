import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { rateLimit, formatRetryAfter } from "@/lib/rate-limit";
import { requestSource } from "@/lib/request-source";

type Operation = "login" | "signup" | "reset-request" | "reset-complete" | "verify-send" | "verify-check";

export async function authRateLimit(operation: Operation, email?: string): Promise<string | null> {
  const source = requestSource(await headers());
  // Do not store raw email addresses, passwords, verification codes or tokens in Redis.
  const account = email ? createHash("sha256").update(email.trim().toLowerCase()).digest("hex") : "";
  const checks = {
    login: [() => rateLimit.loginSource(source), () => rateLimit.login(account)],
    signup: [() => rateLimit.signup(source)],
    "reset-request": [() => rateLimit.passwordResetSource(source), () => rateLimit.passwordReset(account)],
    "reset-complete": [() => rateLimit.passwordResetComplete(source)],
    "verify-send": [() => rateLimit.verificationSendSource(source), () => rateLimit.verificationSend(account)],
    "verify-check": [() => rateLimit.verificationCheckSource(source), () => rateLimit.verificationCheck(account)],
  };
  for (const check of checks[operation]) {
    const result = await check();
    if (!result.success) return `Too many attempts. Try again in ${formatRetryAfter(result.reset)}.`;
  }
  return null;
}
