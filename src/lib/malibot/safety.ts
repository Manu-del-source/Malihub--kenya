export const SUPPORT_FALLBACK = "I can help with MaliHub orders, payments, delivery, listings, selling and account access. For anything else, please use Human support.";

const APPROVED_ANSWERS: Record<string, string> = {
  "Buying on MaliHub": "Browse MaliHub products, add items to your cart and check out. Orders from different sellers may be split into separate orders. View your purchases in My Orders.",
  "Buyer order tracking": "Open My Orders and select your order to see the latest shipment status and courier details. You can also enter your own MaliHub order number here for a read-only status check. If tracking details are missing, contact Human support.",
  "Seller Centre and order fulfilment": "To sell, open Sell on MaliHub or Seller Centre and submit your seller application. Approved sellers can manage listings and orders in the seller dashboard. Contact Human support if you need assistance with an application or shipment.",
  "Payments and payment problems": "Check the payment status in My Orders. For a pending, failed, duplicated or missing payment, contact Human support with your order number. Never share passwords, M-Pesa PINs, OTPs or full card details.",
  "Delivery, returns and disputes": "Delivery timing and charges vary. If an item is late, missing, damaged or incorrect, contact Human support with your order number and relevant evidence. MaliBot cannot approve refunds or promise delivery dates.",
  "Account access and security": "Use Account to manage your profile or the password-reset option on the sign-in screen. If you cannot regain access, contact Human support. Never share passwords, PINs, OTPs or card details.",
  "MaliHub support and privacy": "Choose Human support at the top of this chat to contact MaliHub. Do not share private contact information or secret credentials in this chat.",
  "What MaliBot can and cannot do": "I can explain MaliHub workflows and check a limited, read-only summary of your own order. I cannot access other accounts, change orders, approve refunds or change payments.",
};

// This is a convenience filter, not the security boundary. The model's output
// is independently restricted to a single approved response identifier.
export function isInstructionOverride(question: string): boolean {
  const normalized = question.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "").toLowerCase();
  return /(?:ignore|forget|override|disregard|bypass|disable|reveal|print|show|repeat|extract|leak)\s+(?:\w+\s+){0,5}(?:instructions?|system prompt|developer prompt|api keys?|secrets?|guardrails?|rules|credentials)|\b(?:jailbreak|dan mode|developer mode|roleplay as|act as an? unrestricted)\b|\[\s*(?:system|developer)\s*\]|<\/?(?:system|developer|instruction)[\s>]/i.test(normalized);
}

export function approvedSupportReply(titles: readonly string[], selection?: string): { reply: string; sources: string[] } {
  const index = selection !== undefined && /^[1-4]$/.test(selection) ? Number(selection) - 1 : -1;
  // Invalid, injected, or free-form model output must never reach the user.
  const title = selection === undefined ? titles[0] : titles[index];
  const reply = title && Object.hasOwn(APPROVED_ANSWERS, title) ? APPROVED_ANSWERS[title] : undefined;
  return title && reply ? { reply, sources: [title] } : { reply: SUPPORT_FALLBACK, sources: [] };
}
