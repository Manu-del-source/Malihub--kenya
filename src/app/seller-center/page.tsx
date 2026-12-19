import Link from "next/link";
import { ArrowRight, PackageCheck, ShieldCheck, Store } from "lucide-react";
import { Container } from "@/components/ui/container";

export const metadata = {
  title: "Sell products online in Kenya",
  alternates: { canonical: "/seller-center" },
  description: "Learn how to sell products online in Kenya with MaliHub. Apply for a seller account, publish approved listings and manage orders through Seller Centre.",
};

export default function SellerCentrePage() {
  return (
    <main className="min-h-svh bg-background text-foreground">
      <header className="border-b border-foreground/10 bg-card">
        <Container className="flex items-center justify-between py-4">
          <Link href="/" className="font-display text-xl font-bold tracking-tight">
            Mali<span className="text-primary">Hub</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/login?redirectTo=%2Fseller%2Fonboarding" className="text-foreground/80 transition hover:text-foreground">Sign in</Link>
            <Link href="/register?redirectTo=%2Fseller%2Fonboarding" className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground transition hover:bg-primary-400">Create account</Link>
          </div>
        </Container>
      </header>

      <Container className="max-w-5xl py-12 sm:py-16">
        <section className="overflow-hidden rounded-3xl border border-foreground/10 bg-card">
          <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary-300">
                MaliHub Seller Programme
              </p>
              <h1 className="mt-3 max-w-xl font-display text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
                Sell products online in Kenya.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">
                Bring your business to MaliHub. Create a shop profile, reach buyers across Kenya and manage your products and orders from one dedicated Seller Centre.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/register?redirectTo=%2Fseller%2Fonboarding" className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary-400">
                  Start your seller journey <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <Link href="/login?redirectTo=%2Fseller%2Fonboarding" className="inline-flex items-center rounded-full border border-foreground/15 px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-foreground/5">
                  I already have an account
                </Link>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Applications are reviewed by MaliHub before product publishing is enabled.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <div className="rounded-2xl border border-foreground/10 bg-muted/50 p-5">
                <Store className="h-5 w-5 text-primary-300" aria-hidden />
                <h2 className="mt-3 font-semibold text-foreground">Your own shop</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">Create a business profile buyers can recognise and trust.</p>
              </div>
              <div className="rounded-2xl border border-foreground/10 bg-muted/50 p-5">
                <PackageCheck className="h-5 w-5 text-primary-300" aria-hidden />
                <h2 className="mt-3 font-semibold text-foreground">Manage products and orders</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">Keep listings, stock and customer orders organised.</p>
              </div>
              <div className="rounded-2xl border border-foreground/10 bg-muted/50 p-5 sm:col-span-2 lg:col-span-1">
                <ShieldCheck className="h-5 w-5 text-primary-300" aria-hidden />
                <h2 className="mt-3 font-semibold text-foreground">Reviewed applications</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">MaliHub reviews business profiles before sellers can publish listings.</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="seller-getting-started" className="mt-8 rounded-2xl border border-foreground/10 bg-card p-6 sm:p-10">
          <h2 id="seller-getting-started" className="font-display text-2xl font-semibold">How to get started as a seller</h2>
          <ol className="mt-4 list-decimal space-y-4 pl-5 text-sm leading-6 text-muted-foreground">
            <li><strong className="text-foreground">Apply for a seller account.</strong> Create an account or sign in, then provide your business details and location in the seller application.</li>
            <li><strong className="text-foreground">Wait for review.</strong> MaliHub reviews seller applications before enabling product publication.</li>
            <li><strong className="text-foreground">Publish accurate listings.</strong> Once approved, add clear product photos, descriptions, prices in Kenyan shillings and current availability.</li>
            <li><strong className="text-foreground">Manage enquiries and orders.</strong> Keep product details up to date and arrange fulfilment for customer orders through your Seller Centre.</li>
          </ol>
          <p className="mt-5 text-sm leading-6 text-muted-foreground">Not sure whether MaliHub fits your business? <Link href="/marketplace" className="font-medium text-primary underline underline-offset-4">Browse current listings</Link> or <Link href="/contact" className="font-medium text-primary underline underline-offset-4">contact MaliHub</Link> before applying.</p>
        </section>
      </Container>
    </main>
  );
}
