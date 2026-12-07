import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { getRedis } from "@/lib/redis";

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
};

/**
 * Create limiters lazily. Public low-risk reads retain fail-open behaviour
 * for missing Redis; sensitive operations use checkStrict and deny requests
 * in production when the limiter is unavailable.
 */
function buildLimiter(prefix: string, limit: number, windowSeconds: number): Ratelimit | null {
  const redis = getRedis();
  if (!redis) return null;
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
    prefix: `malihub:ratelimit:${prefix}`,
    analytics: true,
    // Do not let the SDK turn a timeout into an allowed request.
    timeout: 0,
  });
}

const limiters = {
  // Brute-force login protection: keyed by email, tighter than IP-based
  // alone since a single attacker can rotate IPs but not target emails as
  // easily. 8 attempts / 5 minutes is generous for a real forgetful user,
  // tight for credential-stuffing.
  login: () => buildLimiter("login", 8, 300),
  loginSource: () => buildLimiter("login-source", 30, 300),
  signup: () => buildLimiter("signup", 5, 600),
  passwordReset: () => buildLimiter("password-reset", 5, 600),
  passwordResetSource: () => buildLimiter("password-reset-source", 20, 600),
  passwordResetComplete: () => buildLimiter("password-reset-complete", 20, 600),
  verificationSend: () => buildLimiter("verification-send", 5, 600),
  verificationSendSource: () => buildLimiter("verification-send-source", 20, 600),
  verificationCheck: () => buildLimiter("verification-check", 8, 300),
  verificationCheckSource: () => buildLimiter("verification-check-source", 30, 300),
  chatSend: () => buildLimiter("chat-send", 30, 60),
  listingCreate: () => buildLimiter("listing-create", 10, 3600),
  // Signed listing-image upload signatures are capped at 30 per rolling 24 hours per seller.
  listingImageUpload: () => buildLimiter("listing-image-upload", 30, 86400),
  messageImageUpload: () => buildLimiter("message-image-upload", 20, 86400),
  // Order-creation spam control: each creation reserves stock and writes
  // rows. 10 per 5 minutes per buyer is generous for a real checkout (a
  // multi-seller cart creates at most a handful at once) and bounds a
  // scripted buyer from churning orders.
  orderCreate: () => buildLimiter("order-create", 10, 300),
  // Payment initiation spam control: each initiation can create a provider
  // transaction. The per-order attempt cap in the payment services is the
  // hard, always-on bound; this per-buyer sliding window is the cross-order
  // bound (a buyer cycling many orders to hammer the provider). 10 per 5
  // minutes is generous for real checkout browsing, tight for scripting.
  paymentInitiate: () => buildLimiter("payment-initiate", 10, 300),
  // Payment-status verification (the checkout "waiting for payment" poll and
  // the manual "check status" action). Unlike the initiation limiter this
  // caps PROVIDER round-trips, not money-moving requests: a status check can
  // call Paystack's transaction-verify endpoint when an attempt is awaiting
  // confirmation. A buyer watching one payment polls every few seconds
  // (10/min at the checkout interval), so 30/min is generous for a human and
  // bounded for a script. A read-only lookup that does not verify is not
  // limited — it never leaves our database.
  paymentStatusCheck: () => buildLimiter("payment-status-check", 30, 60),
  // Webhook delivery bound, keyed by source address. The signature check is
  // the real protection; this only stops scan storms (unsigned POSTs from
  // many single-source addresses) from reaching the database layer. 120/min
  // per source is far above anything Paystack itself would send to one URL.
  webhook: () => buildLimiter("webhook", 120, 60),
  // Cart mutations (add / update quantity / remove), keyed by buyer. Every
  // method is a per-buyer database write and — unlike an order cancellation
  // — none of them is self-limiting, so a script could otherwise churn
  // writes indefinitely. Real checkout behaviour is chatty but bounded
  // (add a few items, tweak a quantity, drop one), so 60/min per user is
  // generous for a human and tight for a script.
  cartMutate: () => buildLimiter("cart-mutate", 60, 60),
  // Avatar uploads each perform a Cloudinary upload and a profile write.
  // 10/hour per user is far above re-tuning a photo, tight for storage
  // abuse (10 × 3MB/hour ≈ 30MB/hour of provider spend per account).
  avatarUpload: () => buildLimiter("avatar-upload", 10, 3600),
  // Chat WebSocket ticket (POST /api/chat/ws-ticket): one ticket = one
  // 60-second-lived socket with a server-resolved identity, so 20/minute
  // per user covers reconnects while bounding how many sockets an abusive
  // session can spin up (each socket also costs a per-join DB check).
  chatWsTicket: () => buildLimiter("chat-ws-ticket", 20, 60),
  // Public supplier lead form: a small hourly allowance per source IP.
  supplierEnquiry: () => buildLimiter("supplier-enquiry", 5, 3600),
  analyticsSource: () => buildLimiter("analytics-source", 120, 60),
  analyticsGlobal: () => buildLimiter("analytics-global", 1200, 60),
  malibot: () => buildLimiter("malibot", 12, 60),
  search: () => buildLimiter("search", 90, 60),
  api: () => buildLimiter("api", 120, 60),
} as const;

const allowed = (): RateLimitResult => ({ success: true, limit: Infinity, remaining: Infinity, reset: 0 });
const unavailable = (): RateLimitResult => ({ success: false, limit: 0, remaining: 0, reset: Date.now() + 60_000 });

async function check(limiter: Ratelimit | null, key: string, strict = false): Promise<RateLimitResult> {
  if (!limiter) return strict && process.env.NODE_ENV === "production" ? unavailable() : allowed();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Bound latency without using the SDK's fail-open timeout behaviour.
    return await Promise.race([
      limiter.limit(key),
      new Promise<RateLimitResult>((resolve) => {
        timer = setTimeout(() => resolve(strict ? unavailable() : allowed()), 5000);
      }),
    ]);
  } catch {
    return strict ? unavailable() : allowed();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function checkStrict(limiter: Ratelimit | null, key: string): Promise<RateLimitResult> {
  return check(limiter, key, true);
}

export const rateLimit = {
  login: (email: string) => checkStrict(limiters.login(), email.toLowerCase()),
  loginSource: (source: string) => checkStrict(limiters.loginSource(), source),
  signup: (ip: string) => checkStrict(limiters.signup(), ip),
  passwordReset: (email: string) => checkStrict(limiters.passwordReset(), email.toLowerCase()),
  passwordResetSource: (source: string) => checkStrict(limiters.passwordResetSource(), source),
  passwordResetComplete: (source: string) => checkStrict(limiters.passwordResetComplete(), source),
  verificationSend: (account: string) => checkStrict(limiters.verificationSend(), account),
  verificationSendSource: (source: string) => checkStrict(limiters.verificationSendSource(), source),
  verificationCheck: (account: string) => checkStrict(limiters.verificationCheck(), account),
  verificationCheckSource: (source: string) => checkStrict(limiters.verificationCheckSource(), source),
  chatSend: (userId: string) => checkStrict(limiters.chatSend(), userId),
  listingCreate: (sellerId: string) => checkStrict(limiters.listingCreate(), sellerId),
  listingImageUpload: (sellerId: string) => checkStrict(limiters.listingImageUpload(), sellerId),
  messageImageUpload: (userId: string) => checkStrict(limiters.messageImageUpload(), userId),
  orderCreate: (buyerId: string) => checkStrict(limiters.orderCreate(), buyerId),
  paymentInitiate: (buyerId: string) => checkStrict(limiters.paymentInitiate(), buyerId),
  paymentStatusCheck: (buyerId: string) => checkStrict(limiters.paymentStatusCheck(), buyerId),
  cartMutate: (buyerId: string) => checkStrict(limiters.cartMutate(), buyerId),
  avatarUpload: (userId: string) => checkStrict(limiters.avatarUpload(), userId),
  chatWsTicket: (userId: string) => checkStrict(limiters.chatWsTicket(), userId),
  webhook: (sourceIp: string) => check(limiters.webhook(), sourceIp),
  supplierEnquiry: (ip: string) => checkStrict(limiters.supplierEnquiry(), ip),
  analyticsSource: (source: string) => checkStrict(limiters.analyticsSource(), source),
  analyticsGlobal: () => checkStrict(limiters.analyticsGlobal(), "all"),
  malibot: (userId: string) => checkStrict(limiters.malibot(), userId),
  search: (source: string) => check(limiters.search(), source),
  api: (userIdOrIp: string) => check(limiters.api(), userIdOrIp),
};

/** Friendly "try again in Xs/Xm" string from a reset timestamp. */
export function formatRetryAfter(resetMs: number): string {
  const seconds = Math.max(1, Math.ceil((resetMs - Date.now()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.ceil(seconds / 60)}m`;
}
