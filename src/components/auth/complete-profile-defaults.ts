import { completeProfileSchema, type CompleteProfileInput } from "@/lib/validations/auth";

/** First-time onboarding never grants seller privileges. The return URL,
 * not the profile role, carries the user's intent to apply to sell.
 */
export function completeProfileDefaults(
  fullName?: string,
  avatarUrl?: string,
): Partial<CompleteProfileInput> {
  // OAuth avatars can be external URLs, which aren't accepted by the
  // profile write. An optional prefill must not make the whole form invalid.
  const avatar = completeProfileSchema.shape.avatarUrl.safeParse(avatarUrl ?? "");
  return {
    fullName: fullName ?? "",
    phone: "",
    accountIntent: "BUYER",
    avatarUrl: avatar.success ? avatar.data ?? "" : "",
  };
}
