"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { KENYA_COUNTIES } from "@/lib/constants";
import { ImageUploadGrid } from "@/components/marketplace/image-upload-grid";
import type { ListingInput } from "@/lib/validations/listing";
import type { PricingBreakdown } from "@/lib/dropshipping/pricing";

type Supplier = {
  id: string; name: string; slug: string; status: string; isPrivate: boolean;
  legalName: string | null; registrationNumber: string | null; contactName: string | null;
  contactEmail: string | null; contactPhone: string | null; physicalAddress: string | null;
  deliveryCounties: string[]; paymentResponsibility: string; paymentTerms: string | null;
  returnTerms: string | null; commercialTermsVerifiedAt: string | null;
  _count?: { products: number };
};
type SupplierProduct = {
  id: string; supplierId: string; title: string; sku: string | null; description: string | null;
  costMinor: number; currency: string; deliveryChargeMinor: number | null;
  availableQuantity: number | null; approvalStatus: string; stockStatus: string;
  stockVerifiedAt: string | null; costVerifiedAt: string | null;
  deliveryChargeVerifiedAt: string | null; manualRefreshRequired: boolean;
  externalProductId?: string | null; sourceUrl: string | null; imageUrl: string | null;
  supplier?: { name: string; status: string };
};
type Category = { id: string; name: string; slug: string };

function kesInput(value: FormDataEntryValue | null): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}
function money(value: number | null | undefined): string {
  return new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 2 }).format((value ?? 0) / 100);
}
function slugify(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    const missing = Array.isArray(body.missing) ? ` Missing: ${body.missing.join(", ")}.` : "";
    const fields = body.fieldErrors && typeof body.fieldErrors === "object" ? Object.entries(body.fieldErrors).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`).join("; ") : "";
    throw new Error((body.error ?? `Request failed (${response.status})`) + missing + (fields ? ` ${fields}` : ""));
  }
  return body as T;
}
function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="block space-y-1.5"><span className="text-xs font-medium text-foreground">{label}</span>{children}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</label>;
}
const inputClass = "min-h-10 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary";
const buttonClass = "inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

function SupplierPhoto({ product, large = false }: { product: SupplierProduct; large?: boolean }) {
  const [failed, setFailed] = useState("");
  const url = product.imageUrl;
  const size = large ? "mx-auto mb-4 h-56 w-full" : "float-left mr-3 h-14 w-14";
  if (url && /^https:\/\//i.test(url) && failed !== url) {
    // Supplier hosts vary, so load directly without forwarding the admin URL.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={size + " rounded-lg bg-muted object-contain"} loading="lazy" referrerPolicy="no-referrer" src={url} alt={product.title} onError={() => setFailed(url)} />;
  }
  const key = product.externalProductId;
  return <span className={size + " relative inline-flex items-center justify-center rounded-lg bg-muted text-center text-xs text-muted-foreground"}>
    {url ? "Unavailable" : "No photo"}
    {key && /^wa-[a-f0-9]{64}$/.test(key) && <span key={key} data-watch-photo={key} className="absolute inset-0 overflow-hidden rounded-lg" />}
  </span>;
}

type PreparationInput = {
  title: string; description: string; images: ListingInput["images"];
  categorySlug: string; priceCents: number; sellerFulfilmentCostCents: number;
  county: string; town: string; quantity: number;
};

function ProductPreparation({ product, supplierApproved, categories, busy, onCreate }: {
  product: SupplierProduct; supplierApproved: boolean; categories: Category[]; busy: boolean;
  onCreate: (body: PreparationInput) => Promise<void>;
}) {
  const [title, setTitle] = useState(product.title.slice(0, 120));
  // Supplier captions can contain confidential prices or references. Do not copy them into buyer-facing descriptions.
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<ListingInput["images"]>([]);
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [fulfilment, setFulfilment] = useState("0");
  const [county, setCounty] = useState("");
  const [town, setTown] = useState("");
  const [quantity, setQuantity] = useState("");
  const [quote, setQuote] = useState<{ signature: string; data: PricingBreakdown } | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [checking, setChecking] = useState(false);
  const priceCents = kesInput(price);
  const fulfilmentCents = kesInput(fulfilment);
  const validPrice = product.currency === "KES" && price.trim() !== "" && fulfilment.trim() !== "" &&
    Number.isFinite(Number(price)) && Number(price) >= 1 && priceCents <= 2_000_000_000 &&
    Number.isFinite(Number(fulfilment)) && Number(fulfilment) >= 0 && fulfilmentCents <= 2_000_000_000;
  const signature = JSON.stringify([product.id, product.costMinor, product.deliveryChargeMinor, product.costVerifiedAt,
    product.deliveryChargeVerifiedAt, product.approvalStatus, supplierApproved, category, priceCents, fulfilmentCents]);
  const breakdown = validPrice && quote?.signature === signature ? quote.data : null;
  const preliminary = priceCents - product.costMinor - (product.deliveryChargeMinor ?? 0) - fulfilmentCents;
  const approved = supplierApproved && product.approvalStatus === "APPROVED";
  const canPreview = validPrice && Boolean(category) && ["DRAFT", "PENDING_REVIEW", "APPROVED"].includes(product.approvalStatus);
  async function estimate() {
    if (!canPreview) return;
    setChecking(true); setQuoteError(""); setQuote(null);
    try {
      const result = await api<{ data: PricingBreakdown }>(
        `/api/admin/private-sourcing/supplier-products/${product.id}/pricing-preview`,
        { method: "POST", body: JSON.stringify({ categorySlug: category, priceCents, sellerFulfilmentCostCents: fulfilmentCents }) },
      );
      setQuote({ signature, data: result.data });
    } catch (reason) { setQuoteError(reason instanceof Error ? reason.message : "Unable to estimate pricing."); }
    finally { setChecking(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!approved || !validPrice || !breakdown || busy) return;
    await onCreate({ title, description, images, categorySlug: category, priceCents, sellerFulfilmentCostCents: fulfilmentCents, county, town, quantity: product.availableQuantity == null || quantity.trim() === "" ? 0 : Number(quantity) });
  }
  return (
    <form onSubmit={submit} className="mt-5 space-y-4 rounded-xl border border-border p-4">
      <div><h3 className="font-display text-lg font-medium">Prepare marketplace listing</h3><p className="text-xs text-muted-foreground">Edit buyer-facing details separately from the private quote. Nothing is published here.</p></div>
      {product.description && <details className="rounded-lg bg-muted/50 p-3"><summary className="cursor-pointer text-xs font-medium">Original private supplier caption</summary><p className="mt-2 whitespace-pre-wrap text-xs">{product.description}</p></details>}
      <Field label="Customer-facing title"><input required minLength={5} maxLength={120} className={inputClass} value={title} onChange={e => setTitle(e.target.value)} /></Field>
      <Field label="Customer-facing description" hint="Use verified specifications; exclude supplier prices and contact information."><textarea required minLength={20} maxLength={5000} className={inputClass + " min-h-24"} value={description} onChange={e => setDescription(e.target.value)} /></Field>
      <section className="space-y-2">
        <h4 className="text-sm font-semibold">Listing photos</h4>
        <p className="text-xs text-muted-foreground">Use authorized photos of the exact product. To use the local Watch photo editor, download your edited image from the supplier preview above, then upload here. Packaging photos are not a substitute for accurate product photos.</p>
        <ImageUploadGrid images={images} productTitle={title} onChange={setImages} />
        <p className="text-xs text-muted-foreground">Uploads use the existing MaliHub image service. Photos and text are attached when you create the draft; keep the editor open until then.</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category"><select required className={inputClass} value={category} onChange={e => setCategory(e.target.value)}><option value="">Choose category</option>{categories.map(item => <option value={item.slug} key={item.id}>{item.name}</option>)}</select></Field>
        <Field label="Selling price per unit (KES)"><input required type="number" min="1" max="20000000" step="0.01" className={inputClass} value={price} onChange={e => setPrice(e.target.value)} /></Field>
        <Field label="Your fulfilment cost per unit (KES)" hint="Include packaging or delivery costs you pay; do not count supplier delivery twice."><input required type="number" min="0" max="20000000" step="0.01" className={inputClass} value={fulfilment} onChange={e => setFulfilment(e.target.value)} /></Field>
        <div className="flex items-end"><button type="button" className={buttonClass} disabled={!canPreview || busy || checking} onClick={() => void estimate()}>{checking ? "Calculating…" : "Calculate estimated profit"}</button></div>
      </div>
      <section className="rounded-xl bg-muted/50 p-4 space-y-2" aria-live="polite">
        <h4 className="text-sm font-semibold">Per-unit pricing breakdown</h4>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <dt>Supplier purchase cost</dt><dd className="text-right">{product.currency === "KES" ? money(product.costMinor) : product.currency + " " + product.costMinor / 100}</dd>
          <dt>Supplier delivery</dt><dd className="text-right">{product.deliveryChargeMinor == null ? "Unknown" : product.currency === "KES" ? money(product.deliveryChargeMinor) : product.currency + " " + product.deliveryChargeMinor / 100}</dd>
          <dt>Your fulfilment cost</dt><dd className="text-right">{validPrice ? money(fulfilmentCents) : "—"}</dd>
          {breakdown && <>
            <dt>Platform commission</dt><dd className="text-right">{money(breakdown.platformFeeCents)}</dd>
            <dt>Payment fees</dt><dd className="text-right">{money(breakdown.paymentFeeCents)}</dd>
            <dt>Configured tax estimate</dt><dd className="text-right">{money(breakdown.taxCents)}</dd>
            <dt>Total estimated cost</dt><dd className="text-right">{money(breakdown.estimatedCostCents)}</dd>
          </>}
        </dl>
        {validPrice && <div className="border-t border-border pt-3">
          <p className="text-xs">{breakdown ? "Estimated profit after configured charges" : "Preliminary surplus before fees and tax"}</p>
          <p className={"text-2xl font-semibold " + ((breakdown?.estimatedGrossProfitCents ?? preliminary) < 0 ? "text-red-400" : "text-foreground")}>{money(breakdown?.estimatedGrossProfitCents ?? preliminary)}</p>
          {breakdown && <p className="text-sm">Estimated margin: {(breakdown.marginBps / 100).toFixed(2)}%</p>}
        </div>}
        {product.deliveryChargeMinor == null && <p className="text-xs text-amber-300">Delivery is unknown and treated as zero in the calculation. Actual profit may be lower.</p>}
        {!product.costVerifiedAt && <p className="text-xs text-amber-300">Confirm that this quote is a per-unit purchase cost, not a carton price.</p>}
        {breakdown && <ul className="list-disc pl-4 text-xs text-muted-foreground">{breakdown.warnings.filter(w => w !== "private_source_preview_only").map(w => <li key={w}>{w.replaceAll("_", " ")}</li>)}</ul>}
        {quoteError && <p role="alert" className="text-xs text-red-400">{quoteError}</p>}
        <p className="text-xs text-muted-foreground">Estimates only. Returns, overheads, changing costs and unconfigured charges can reduce actual earnings. Recalculate after editing your price, category or costs.</p>
      </section>
      <section className="rounded-xl border border-border p-3">
        <h4 className="mb-2 text-xs font-medium text-muted-foreground">Customer preview</h4>
        {images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={images[0].url} alt={title} className="h-44 w-full rounded-lg bg-muted object-contain" />
        ) : <div className="flex h-24 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">No listing photo yet</div>}
        <p className="mt-2 font-semibold">{title || "Product title"}</p>
        <p className="text-lg font-semibold">{validPrice ? money(priceCents) : "Set selling price"}</p>
        {description && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">{description}</p>}
      </section>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="County"><select required className={inputClass} value={county} onChange={e => setCounty(e.target.value)}><option value="">Choose county</option>{KENYA_COUNTIES.map(item => <option key={item}>{item}</option>)}</select></Field>
        <Field label="Town / area"><input required minLength={2} maxLength={80} className={inputClass} value={town} onChange={e => setTown(e.target.value)} /></Field>
        <Field label="Listing quantity (optional)" hint={product.availableQuantity == null ? "Exact supplier quantity unknown; no stock count is required." : "Leave blank to list without an exact count."}><input type="number" min="1" max={Math.min(9999, product.availableQuantity ?? 9999)} disabled={product.availableQuantity == null} className={inputClass} value={product.availableQuantity == null ? "" : quantity} placeholder="Unknown" onChange={e => setQuantity(e.target.value)} /></Field>
      </div>
      {!approved && <p className="text-xs text-amber-300">Complete supplier and product verification below before creating a marketplace draft.</p>}
      {approved && !breakdown && <p className="text-xs text-muted-foreground">Calculate the current estimate before creating a marketplace draft.</p>}
      <button className={buttonClass} disabled={!approved || !breakdown || busy || checking}>Create draft listing</button>
      <p className="text-xs text-muted-foreground">After creating the draft, review it in the seller dashboard before publication. Closing this editor discards unsaved preparation fields.</p>
    </form>
  );
}

export function PrivateSourcingWorkspace() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const selectedSupplier = useMemo(() => suppliers.find((item) => item.id === selectedSupplierId) ?? null, [suppliers, selectedSupplierId]);
  const selectedProduct = useMemo(() => products.find((item) => item.id === selectedProductId && item.supplierId === selectedSupplierId) ?? null, [products, selectedProductId, selectedSupplierId]);

  const loadSuppliers = useCallback(async () => {
    const result = await api<{ data: Supplier[] }>("/api/admin/suppliers?limit=50");
    const privateSuppliers = result.data.filter((item) => item.isPrivate);
    setSuppliers(privateSuppliers);
    setSelectedSupplierId((current) => privateSuppliers.some((item) => item.id === current) ? current : privateSuppliers[0]?.id ?? "");
  }, []);

  const loadProducts = useCallback(async (supplierId: string) => {
    if (!supplierId) { setProducts([]); setSelectedProductId(""); return; }
    const params = new URLSearchParams({ supplierId, limit: "20", page: String(page), q: query, status: statusFilter });
    const result = await api<{ data: SupplierProduct[]; pagination: { total: number; totalPages: number } }>(`/api/admin/supplier-products?${params}`);
    setTotal(result.pagination.total);
    setTotalPages(result.pagination.totalPages);
    setProducts(result.data);
    setSelectedProductId((current) => result.data.some((item) => item.id === current) ? current : "");
  }, [page, query, statusFilter]);

  useEffect(() => {
    void Promise.all([
      loadSuppliers(),
      api<{ data: Category[] }>("/api/categories").then((result) => setCategories(result.data)),
    ]).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load private sourcing data."));
  }, [loadSuppliers]);

  useEffect(() => {
    void loadProducts(selectedSupplierId).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Unable to load supplier products."));
  }, [selectedSupplierId, loadProducts]);

  async function runAction(action: () => Promise<void>, success: string) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice(current => current || success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "The action could not be completed."); }
    finally { setBusy(false); }
  }

  async function createSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("name") ?? "").trim();
    const counties = Array.from((event.currentTarget.elements.namedItem("deliveryCounties") as HTMLSelectElement).selectedOptions).map((option) => option.value);
    const body = {
      name, slug: String(form.get("slug") || slugify(name)), region: "KENYA", countryCode: "KE", isPrivate: true,
      legalName: String(form.get("legalName") ?? ""), registrationNumber: String(form.get("registrationNumber") ?? ""),
      contactName: String(form.get("contactName") ?? ""), contactEmail: String(form.get("contactEmail") ?? ""),
      contactPhone: String(form.get("contactPhone") ?? ""), physicalAddress: String(form.get("physicalAddress") ?? ""),
      deliveryCounties: counties, paymentResponsibility: String(form.get("paymentResponsibility") ?? "SELLER"),
      paymentTerms: String(form.get("paymentTerms") ?? ""), returnTerms: String(form.get("returnTerms") ?? ""),
      deliveryEstimateMinDays: Number(form.get("deliveryEstimateMinDays") || 1),
      deliveryEstimateMaxDays: Number(form.get("deliveryEstimateMaxDays") || 5),
      notes: String(form.get("notes") ?? ""),
    };
    await runAction(async () => {
      const created = await api<{ data: { id: string } }>("/api/admin/suppliers", { method: "POST", body: JSON.stringify(body) });
      await loadSuppliers();
      setSelectedSupplierId(created.data.id);
      formElement.reset();
    }, "Private supplier registered. It remains pending until you complete verification and approve it.");
  }

  async function approveSupplier(supplier: Supplier) {
    await runAction(async () => {
      await api(`/api/admin/suppliers/${supplier.id}`, {
        method: "PUT",
        body: JSON.stringify({
          legalName: supplier.legalName ?? undefined,
          registrationNumber: supplier.registrationNumber ?? undefined,
          contactName: supplier.contactName ?? undefined,
          contactEmail: supplier.contactEmail ?? undefined,
          contactPhone: supplier.contactPhone ?? undefined,
          physicalAddress: supplier.physicalAddress ?? undefined,
          deliveryCounties: supplier.deliveryCounties,
          paymentResponsibility: supplier.paymentResponsibility,
          paymentTerms: supplier.paymentTerms ?? undefined,
          returnTerms: supplier.returnTerms ?? undefined,
          commercialTermsVerified: true,
          commercialTermsNote: "Commercial terms manually checked by MaliHub administrator.",
        }),
      });
      await api(`/api/admin/suppliers/${supplier.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "APPROVED", reason: "Private local supplier manually verified by MaliHub administrator." }),
      });
      await loadSuppliers();
    }, "Supplier approved. You can now add products to this private source.");
  }

  async function createSupplierProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSupplierId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const body = {
      title: String(form.get("title") ?? ""),
      description: String(form.get("description") ?? ""),
      sku: String(form.get("sku") ?? ""),
      sourceUrl: String(form.get("sourceUrl") ?? ""),
      imageUrl: String(form.get("imageUrl") ?? ""),
      costMinor: kesInput(form.get("costKes")),
      currency: "KES",
      deliveryChargeMinor: String(form.get("deliveryKes") ?? "").trim() === "" ? null : kesInput(form.get("deliveryKes")),
      availableQuantity: String(form.get("availableQuantity") ?? "").trim() === "" ? null : Number(form.get("availableQuantity")),
      submitForReview: selectedSupplier?.status === "APPROVED",
    };
    await runAction(async () => {
      const created = await api<{ data: { id: string } }>(`/api/admin/suppliers/${selectedSupplierId}/products`, { method: "POST", body: JSON.stringify(body) });
      await loadProducts(selectedSupplierId);
      setSelectedProductId(created.data.id);
      formElement.reset();
    }, selectedSupplier?.status === "APPROVED" ? "Product submitted for review. Verify stock, cost and delivery before approval." : "Private draft saved. Supplier approval is required before commercial use.");
  }

  async function verifyProduct(product: SupplierProduct) {
    const form = document.getElementById("verify-product-form") as HTMLFormElement | null;
    if (!form) return;
    const values = new FormData(form);
    const stock = String(values.get("stockStatus") ?? "UNKNOWN");
    const quantity = String(values.get("verifiedQuantity") ?? "").trim();
    const delivery = String(values.get("verifiedDeliveryKes") ?? "").trim();
    await runAction(async () => {
      await api(`/api/admin/supplier-products/${product.id}/verify`, {
        method: "POST",
        body: JSON.stringify({
          stockStatus: stock,
          availableQuantity: quantity === "" ? null : Number(quantity),
          costMinor: kesInput(values.get("verifiedCostKes")),
          deliveryChargeMinor: delivery === "" ? null : kesInput(delivery),
          method: "MANUAL",
          sourceReference: String(values.get("sourceReference") ?? ""),
          note: String(values.get("verificationNote") ?? "Stock and price manually confirmed with supplier."),
        }),
      });
      await loadProducts(selectedSupplierId);
    }, "Verification snapshot recorded. It is not a stock guarantee; re-confirm before purchasing.");
  }

  async function approveProduct(product: SupplierProduct) {
    await runAction(async () => {
      await api(`/api/admin/supplier-products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision: "APPROVE", note: "Private supplier product verified and approved for local sourcing." }),
      });
      await loadProducts(selectedSupplierId);
    }, "Supplier product approved. You can now create your own draft marketplace listing.");
  }

  async function createListing(body: PreparationInput) {
    if (!selectedProduct) return;
    await runAction(async () => {
      const result = await api<{ data: { id: string; title: string; status: string }; pricing?: { estimatedGrossProfitCents: number; marginBps: number; warnings: string[] }; message: string }>(
        `/api/admin/private-sourcing/supplier-products/${selectedProduct.id}/create-listing`,
        { method: "POST", body: JSON.stringify(body) },
      );
      await loadProducts(selectedSupplierId);
      setSelectedProductId("");
      setNotice(`${result.message} Estimated gross profit: ${money(result.pricing?.estimatedGrossProfitCents)}.`);
    }, "Draft listing created. Review it in the seller dashboard before publishing.");
  }

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-display text-xl font-medium">Private supplier registry</h2><p className="mt-1 text-sm text-muted-foreground">Only administrators can access these suppliers and their commercial details.</p></div>
          <span className="rounded-full border border-primary/30 px-3 py-1 text-xs text-primary">Admin only · private sources</span>
        </div>
        <form onSubmit={createSupplier} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Supplier / shop name"><input name="name" required minLength={2} maxLength={120} className={inputClass} placeholder="e.g. Eldoret Electronics Shop" /></Field>
          <Field label="URL slug"><input name="slug" className={inputClass} placeholder="Auto-generated if blank" /></Field>
          <Field label="Legal business name"><input name="legalName" required className={inputClass} /></Field>
          <Field label="Registration number"><input name="registrationNumber" required className={inputClass} /></Field>
          <Field label="Contact person"><input name="contactName" className={inputClass} /></Field>
          <Field label="Contact email"><input name="contactEmail" type="email" required className={inputClass} /></Field>
          <Field label="Contact phone"><input name="contactPhone" required className={inputClass} placeholder="+254..." /></Field>
          <Field label="Physical address"><input name="physicalAddress" className={inputClass} /></Field>
          <Field label="Payment responsibility"><select name="paymentResponsibility" className={inputClass}><option value="SELLER">MaliHub seller pays supplier</option><option value="PLATFORM">Platform pays supplier</option><option value="SUPPLIER_CREDIT">Supplier credit</option></select></Field>
          <Field label="Payment terms"><input name="paymentTerms" required className={inputClass} placeholder="e.g. Pay at collection" /></Field>
          <Field label="Return terms"><input name="returnTerms" required className={inputClass} placeholder="e.g. Returns accepted within 7 days" /></Field>
          <Field label="Delivery estimate (min days)"><input name="deliveryEstimateMinDays" type="number" min="0" max="365" defaultValue="1" className={inputClass} /></Field>
          <Field label="Delivery estimate (max days)"><input name="deliveryEstimateMaxDays" type="number" min="0" max="365" defaultValue="5" className={inputClass} /></Field>
          <Field label="Counties served" hint="Select all counties the supplier can deliver to."><select name="deliveryCounties" multiple required className={inputClass + " min-h-32"}>{KENYA_COUNTIES.map((county) => <option key={county} value={county}>{county}</option>)}</select></Field>
          <Field label="Internal notes"><textarea name="notes" className={inputClass + " min-h-20"} /></Field>
          <div className="flex items-end"><button className={buttonClass} disabled={busy}>Register private supplier</button></div>
        </form>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-medium">Your private suppliers</h2>
        {suppliers.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No private suppliers registered yet.</p> : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {suppliers.map((supplier) => <button key={supplier.id} type="button" onClick={() => { setPage(1); setSelectedSupplierId(supplier.id); }} className={`rounded-xl border p-4 text-left transition ${selectedSupplierId === supplier.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}>
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{supplier.name}</span><span className="rounded-full bg-muted px-2 py-1 text-[10px]">{supplier.status}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">{supplier.contactPhone ?? "No phone"} · {supplier._count?.products ?? 0} products</p>
              <p className="mt-1 text-xs text-muted-foreground">{supplier.deliveryCounties.join(", ") || "No delivery counties set"}</p>
              {supplier.status !== "APPROVED" && <span className="mt-3 inline-block text-xs font-semibold text-primary">Select to review and approve →</span>}
            </button>)}
          </div>
        )}
        {selectedSupplier && selectedSupplier.status !== "APPROVED" && (
          <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
            <p className="text-sm font-medium">Supplier approval checklist</p>
            <p className="mt-1 text-xs text-muted-foreground">Confirm the legal identity, contact details, counties, payment terms and return terms with the supplier before approving.</p>
            <button type="button" className={buttonClass + " mt-3"} disabled={busy} onClick={() => void approveSupplier(selectedSupplier)}>Mark terms verified & approve supplier</button>
          </div>
        )}
      </div>

      {selectedSupplier && (
        <div className="space-y-4">
          <button type="button" className={buttonClass} onClick={() => setShowAdd(!showAdd)}>{showAdd ? "Hide product form" : "+ Add supplier product"}</button>
          {showAdd && <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="font-display text-xl font-medium">Add supplier product</h2>
            <p className="mt-1 text-xs text-muted-foreground">Record the shop&apos;s product and your private purchase cost. This information is not shown to buyers.</p>
            <form onSubmit={createSupplierProduct} className="mt-4 space-y-3">
              <Field label="Product title"><input name="title" required className={inputClass} /></Field>
              <Field label="Description"><textarea name="description" className={inputClass + " min-h-20"} /></Field>
              <Field label="SKU / shop reference"><input name="sku" className={inputClass} /></Field>
              <Field label="Supplier product URL"><input name="sourceUrl" type="url" className={inputClass} /></Field>
              <Field label="Image URL"><input name="imageUrl" type="url" className={inputClass} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Purchase cost (KES)"><input name="costKes" type="number" min="0" step="0.01" required className={inputClass} /></Field>
                <Field label="Supplier delivery (KES)" hint="Leave blank if unknown"><input name="deliveryKes" type="number" min="0" step="0.01" className={inputClass} /></Field>
                <Field label="Available quantity (optional)"><input name="availableQuantity" type="number" min="0" max="10000000" step="1" placeholder="Unknown" className={inputClass} /></Field>
              </div>
              <button className={buttonClass} disabled={busy || !["PENDING", "APPROVED"].includes(selectedSupplier.status)}>{selectedSupplier.status === "APPROVED" ? "Submit product for review" : "Save private draft"}</button>
              {selectedSupplier.status !== "APPROVED" && <p className="text-xs text-amber-300">Pending suppliers can receive private drafts. Approval is required before commercial use.</p>}
            </form>
          </section>}

          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-medium">Supplier product catalogue · {total}</h2>
              <button type="button" className={buttonClass} disabled={busy} onClick={() => void runAction(async () => { await loadProducts(selectedSupplierId); await loadSuppliers(); }, "Catalogue refreshed.")}>Refresh imports</button>
            </div>
            <div className="my-4 grid gap-3 sm:grid-cols-2">
              <input aria-label="Search products" className={inputClass} placeholder="Search product title or SKU" value={query} onChange={e => { setPage(1); setQuery(e.target.value); }} />
              <select aria-label="Filter approval status" className={inputClass} value={statusFilter} onChange={e => { setPage(1); setStatusFilter(e.target.value); }}>
                <option value="">All statuses</option>{["DRAFT", "PENDING_REVIEW", "APPROVED", "REJECTED", "SUSPENDED", "REMOVED"].map(s => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}
              </select>
            </div>
            {products.length === 0 ? <p className="text-sm text-muted-foreground">No matching products.</p> : (
              <div className="overflow-x-auto"><table className="w-full text-left text-sm">
                <thead className="text-xs text-muted-foreground"><tr><th className="p-3">Product</th><th className="p-3">Private cost</th><th className="p-3">Stock / Qty</th><th className="p-3">Status</th><th className="p-3">Action</th></tr></thead>
                <tbody>{products.map(product => <tr key={product.id} className={`border-t border-border ${selectedProductId === product.id ? "bg-primary/5" : ""}`}>
                  <td className="p-3 font-medium"><SupplierPhoto product={product} />{product.title}<p className="text-xs text-muted-foreground">{product.sku || "No SKU"}</p></td>
                  <td className="p-3 whitespace-nowrap">{money(product.costMinor)}</td>
                  <td className="p-3">{product.stockStatus} / {product.availableQuantity ?? "unknown"}</td>
                  <td className="p-3">{product.approvalStatus}</td>
                  <td className="p-3"><button type="button" className="text-primary underline" aria-haspopup="dialog" disabled={busy || product.supplierId !== selectedSupplierId} onClick={() => { setError(""); setNotice(""); setSelectedProductId(product.id); }}>Review</button></td>
                </tr>)}</tbody>
              </table></div>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" className={buttonClass} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              <span className="text-sm">Page {page} of {totalPages}</span>
              <button type="button" className={buttonClass} disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </section>
        </div>
      )}

      {selectedProduct && (
        <dialog
          key={selectedProduct.id}
          ref={(node) => { if (node && !node.open) node.showModal(); }}
          aria-labelledby="review-title"
          onCancel={(event) => { if (busy) event.preventDefault(); }}
          onClose={() => setSelectedProductId("")}
          className="fixed inset-0 m-auto max-h-[90dvh] w-[94vw] max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-5 text-foreground backdrop:bg-black/60"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="review-title" className="font-semibold">Review product · {selectedSupplier?.name}</h2>
            <button type="button" className={buttonClass} disabled={busy} onClick={(event) => event.currentTarget.closest("dialog")?.close()}>Close</button>
          </div>
          <SupplierPhoto product={selectedProduct} large />
          {(error || notice) && <p role="status" className="mb-3 rounded-lg bg-muted p-3 text-sm">{error || notice}</p>}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-display text-xl font-medium">{selectedProduct.title}</h2><p className="mt-1 text-xs text-muted-foreground">Supplier cost: {money(selectedProduct.costMinor)} · Supplier delivery: {selectedProduct.deliveryChargeMinor == null ? "Unknown" : money(selectedProduct.deliveryChargeMinor)}</p></div>
            <span className="rounded-full bg-muted px-3 py-1 text-xs">{selectedProduct.approvalStatus}</span>
          </div>
          <ProductPreparation key={selectedProduct.id} product={selectedProduct} supplierApproved={selectedSupplier?.status === "APPROVED"} categories={categories} busy={busy} onCreate={createListing} />
          {selectedProduct.approvalStatus !== "APPROVED" && (
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <form id="verify-product-form" className="space-y-3" onSubmit={(event) => { event.preventDefault(); void verifyProduct(selectedProduct); }}>
                <h3 className="text-sm font-semibold">Manual supplier verification</h3>
                <p className="text-xs text-muted-foreground">Contact the shop and confirm the actual stock, purchase price and delivery charge. This is a dated snapshot, not a guarantee.</p>
                <Field label="Stock status"><select name="stockStatus" defaultValue={selectedProduct.stockStatus} className={inputClass}><option value="UNKNOWN">Not confirmed yet</option><option value="IN_STOCK">Confirmed in stock</option><option value="LOW_STOCK">Confirmed low stock</option><option value="OUT_OF_STOCK">Confirmed out of stock</option><option value="DISCONTINUED">Discontinued</option></select></Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Qty (optional)" hint="Blank = unknown"><input name="verifiedQuantity" type="number" min="0" max="10000000" step="1" placeholder="Unknown" defaultValue={selectedProduct.availableQuantity ?? ""} className={inputClass} /></Field>
                  <Field label="Cost KES"><input name="verifiedCostKes" required type="number" min="0" step="0.01" defaultValue={(selectedProduct.costMinor / 100).toFixed(2)} className={inputClass} /></Field>
                  <Field label="Delivery KES" hint="Blank if unknown; 0 only if confirmed free"><input name="verifiedDeliveryKes" type="number" min="0" step="0.01" placeholder="Unknown" defaultValue={selectedProduct.deliveryChargeMinor == null ? "" : (selectedProduct.deliveryChargeMinor / 100).toFixed(2)} className={inputClass} /></Field>
                </div>
                <Field label="Supplier reference (optional)"><input name="sourceReference" className={inputClass} placeholder="Call / quote reference" /></Field>
                <Field label="Verification note"><textarea name="verificationNote" required minLength={4} placeholder="Record what the supplier actually confirmed." className={inputClass} /></Field>
                <button className={buttonClass} disabled={busy}>Save verification snapshot</button>
              </form>
              <div className="rounded-xl bg-muted/50 p-4">
                <h3 className="text-sm font-semibold">Approval requirements</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  <li>Supplier must be approved.</li><li>Availability must be confirmed; exact quantity can be unknown.</li><li>Purchase cost must be confirmed.</li><li>Delivery charge must be recorded, including zero if collection is free.</li>
                </ul>
                <p className="mt-3 text-xs">Current status: stock {selectedProduct.stockVerifiedAt ? "verified" : "not verified"}, cost {selectedProduct.costVerifiedAt ? "verified" : "not verified"}, delivery {selectedProduct.deliveryChargeVerifiedAt ? "verified" : "not verified"}.</p>
                <button type="button" className={buttonClass + " mt-4"} disabled={busy || !selectedProduct.stockVerifiedAt || !selectedProduct.costVerifiedAt || !selectedProduct.deliveryChargeVerifiedAt || selectedSupplier?.status !== "APPROVED"} onClick={() => void approveProduct(selectedProduct)}>Approve supplier product</button>
              </div>
            </div>
          )}
        </dialog>
      )}

      {!selectedProduct && (notice || error) && <div role="status" className={`rounded-xl border p-4 text-sm ${error ? "border-red-500/30 bg-red-500/5 text-red-300" : "border-primary/30 bg-primary/5 text-foreground"}`}>{error || notice}</div>}
    </div>
  );
}
