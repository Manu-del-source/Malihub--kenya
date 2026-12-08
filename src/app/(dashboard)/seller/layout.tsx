import type { ReactNode } from "react";

/**
 * Seller routes are first-class authenticated dashboard routes in the installed
 * app as well as on the website. Signed-in buyers apply at /seller/onboarding;
 * /seller-center remains the public introduction and sign-up entry point.
 */
export default function SellerLayout({ children }: { children: ReactNode }) {
  return children;
}
