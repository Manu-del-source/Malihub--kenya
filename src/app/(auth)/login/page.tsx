import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { GoogleSignInButton } from "@/components/auth/google-signin-button";
import { BUYER_DASHBOARD_PATH } from "@/lib/auth/config";
import { AuthDivider } from "@/components/auth/auth-divider";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  alternates: { canonical: "/login" },
  title: "Sign in",
  description: "Sign in to your MaliHub Kenya account.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ redirectTo?: string }> }) {
  const params = await searchParams;
  const redirectTo = params.redirectTo?.startsWith("/") && !params.redirectTo.startsWith("//") ? params.redirectTo : BUYER_DASHBOARD_PATH;
  const registerHref = `/register?redirectTo=${encodeURIComponent(redirectTo)}`;
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to continue buying and selling on MaliHub."
      footer={
        <>
          Don&rsquo;t have an account?{" "}
          <Link href={registerHref} className="text-primary-400 hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <Suspense fallback={null}>
        <GoogleSignInButton next={redirectTo} />
      </Suspense>
      <AuthDivider />
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
