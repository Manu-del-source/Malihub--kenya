"use client";

import Link from "next/link";
import { useRef } from "react";
import { formatKes, productDetailPath } from "@/utils";
import type { ListingCardData } from "./listing-card";

const rows: [string, (item: ListingCardData) => string][] = [
  ["Price", item => formatKes(item.priceCents)],
  ["Negotiable", item => item.isNegotiable ? "Yes" : "No"],
  ["Condition", item => ({ NEW: "Brand new", LIKE_NEW: "Like new", GOOD: "Good", FAIR: "Fair" })[item.condition]],
  ["Location", item => item.county],
  ["Seller", item => item.sellerName],
  ["Verified seller", item => item.isVerifiedSeller ? "Yes" : "No"],
];

export function Comparison({ items, clear }: { items: ListingCardData[]; clear: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  if (!items.length) return null;
  return (
    <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm shadow-sm">
      <span role="status" className="mr-auto">{items.length} of 3 selected</span>
      <button type="button" onClick={clear} className="p-2 underline">Clear</button>
      <button type="button" disabled={items.length < 2} onClick={() => dialog.current?.showModal()}
        className="rounded-full bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50">
        Compare
      </button>
      <dialog ref={dialog} aria-label="Compare products" className="fixed inset-0 m-auto max-h-[85svh] w-[96vw] max-w-3xl overflow-auto rounded-2xl bg-card p-4 text-foreground shadow-xl backdrop:bg-black/60">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Compare products</h2>
          <button type="button" className="rounded-full border border-border px-4 py-2" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Selected listings and seller information</caption>
            <thead><tr>
              <th scope="col" className="p-2">Product</th>
              {items.map(item => (
                <th scope="col" key={item.id} className="min-w-36 max-w-56 break-words p-2 align-top">
                  <Link className="text-primary underline" href={productDetailPath(item.slug)}>{item.title}</Link>
                </th>
              ))}
            </tr></thead>
            <tbody>{rows.map(([label, render]) => (
              <tr key={label} className="border-t border-border">
                <th scope="row" className="sticky left-0 bg-card p-2 font-medium">{label}</th>
                {items.map(item => <td className="break-words p-2" key={item.id}>{render(item)}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Delivery costs may vary. Open a product to check your county.</p>
      </dialog>
    </div>
  );
}
