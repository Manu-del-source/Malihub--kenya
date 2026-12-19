import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Returns and refunds",
  description: "How to report a missing, damaged or incorrect order to MaliHub Kenya and request a return or refund.",
  alternates: { canonical: "/returns" },
};

export default function ReturnsPage() {
  return (
    <Container className="marketing-page py-16 sm:py-20">
      <article className="mx-auto max-w-2xl space-y-7 text-sm leading-6 sm:text-base sm:leading-7">
        <h1 className="font-display text-3xl font-semibold">Returns and refunds</h1>
        <p>If an item arrives damaged, differs from the listing or never arrives, report it as soon as you can. Keep the item, packaging and proof of payment where available.</p>
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-xl font-semibold">Paid through MaliHub?</h2>
          <ol className="my-4 list-decimal space-y-2 pl-5">
            <li>Find your order number and note what happened. Take photos if the item is damaged or incorrect.</li>
            <li>Contact support with the order number and the outcome you want. Never share your PIN, password or one-time code.</li>
            <li>Before shipping anything back, confirm the return address, deadline and who will cover transport.</li>
          </ol>
          <Link href="/contact" className="inline-flex rounded-full bg-primary px-5 py-2 font-semibold text-primary-foreground">Contact MaliHub support</Link>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-semibold">Paid the seller directly?</h2>
          <p>Contact the seller about the payment and keep your messages. MaliHub cannot reverse a direct payment. You can still <Link href="/support" className="underline">report a problem</Link> to us.</p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-semibold">What qualifies for a refund?</h2>
          <p>Eligibility and timing depend on the order status, the terms shown when you bought the item, payment provider rules and applicable law. Check the return window before buying. MaliHub does not provide escrow.</p>
          <Link href="/terms" className="mt-3 inline-block font-medium text-primary underline">Read the full terms of service</Link>
        </section>
      </article>
    </Container>
  );
}
