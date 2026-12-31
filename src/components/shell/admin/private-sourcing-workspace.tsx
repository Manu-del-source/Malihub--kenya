"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { KENYA_COUNTIES } from "@/lib/constants";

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
    try { await action(); setNotice(success); }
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
      deliveryChargeMinor: kesInput(form.get("deliveryKes")),
      availableQuantity: Number(form.get("availableQuantity") || 0),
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
    const stock = String(values.get("stockStatus") ?? "IN_STOCK");
    await runAction(async () => {
      await api(`/api/admin/supplier-products/${product.id}/verify`, {
        method: "POST",
        body: JSON.stringify({
          stockStatus: stock,
          availableQuantity: Number(values.get("verifiedQuantity") || 0),
          costMinor: kesInput(values.get("verifiedCostKes")),
          deliveryChargeMinor: kesInput(values.get("verifiedDeliveryKes")),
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

  async function createListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) return;
    const form = new FormData(event.currentTarget);
    const body = {
      categorySlug: String(form.get("categorySlug") ?? ""),
      priceCents: kesInput(form.get("retailPriceKes")),
      county: String(form.get("county") ?? ""),
      town: String(form.get("town") ?? ""),
      quantity: Number(form.get("listingQuantity") || 1),
      sellerFulfilmentCostCents: kesInput(form.get("sellerFulfilmentCostKes")),
    };
    await runAction(async () => {
      const result = await api<{ data: { id: string; title: string; status: string }; pricing?: { estimatedGrossProfitCents: number; marginBps: number; warnings: string[] }; message: string }>(
        `/api/admin/private-sourcing/supplier-products/${selectedProduct.id}/create-listing`,
        { method: "POST", body: JSON.stringify(body) },
      );
      await loadProducts(selectedSupplierId);
      setNotice(`${result.message} Estimated gross profit: ${money(result.pricing?.estimatedGrossProfitCents)}.`);
    }, "Draft listing created.");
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
                <Field label="Supplier delivery (KES)"><input name="deliveryKes" type="number" min="0" step="0.01" defaultValue="0" required className={inputClass} /></Field>
                <Field label="Available quantity"><input name="availableQuantity" type="number" min="0" defaultValue="1" required className={inputClass} /></Field>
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
          {selectedProduct.approvalStatus !== "APPROVED" && (
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <form id="verify-product-form" className="space-y-3" onSubmit={(event) => { event.preventDefault(); void verifyProduct(selectedProduct); }}>
                <h3 className="text-sm font-semibold">Manual supplier verification</h3>
                <p className="text-xs text-muted-foreground">Contact the shop and confirm the actual stock, purchase price and delivery charge. This is a dated snapshot, not a guarantee.</p>
                <Field label="Stock status"><select name="stockStatus" className={inputClass}><option value="IN_STOCK">In stock</option><option value="LOW_STOCK">Low stock</option><option value="OUT_OF_STOCK">Out of stock</option><option value="UNKNOWN">Unknown</option></select></Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Qty confirmed"><input name="verifiedQuantity" type="number" min="0" required defaultValue={selectedProduct.availableQuantity ?? ""} className={inputClass} /></Field>
                  <Field label="Cost KES"><input name="verifiedCostKes" required type="number" min="0" step="0.01" defaultValue={(selectedProduct.costMinor / 100).toFixed(2)} className={inputClass} /></Field>
                  <Field label="Delivery KES"><input name="verifiedDeliveryKes" type="number" min="0" step="0.01" required defaultValue={selectedProduct.deliveryChargeMinor == null ? "" : (selectedProduct.deliveryChargeMinor / 100).toFixed(2)} className={inputClass} /></Field>
                </div>
                <Field label="Supplier reference (optional)"><input name="sourceReference" className={inputClass} placeholder="Call / quote reference" /></Field>
                <Field label="Verification note"><textarea name="verificationNote" required minLength={4} defaultValue="Stock, purchase price and delivery charge confirmed directly with supplier." className={inputClass} /></Field>
                <button className={buttonClass} disabled={busy}>Save verification snapshot</button>
              </form>
              <div className="rounded-xl bg-muted/50 p-4">
                <h3 className="text-sm font-semibold">Approval requirements</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  <li>Supplier must be approved.</li><li>Stock must be manually checked and dated.</li><li>Purchase cost must be confirmed.</li><li>Delivery charge must be recorded, including zero if collection is free.</li>
                </ul>
                <p className="mt-3 text-xs">Current status: stock {selectedProduct.stockVerifiedAt ? "verified" : "not verified"}, cost {selectedProduct.costVerifiedAt ? "verified" : "not verified"}, delivery {selectedProduct.deliveryChargeVerifiedAt ? "verified" : "not verified"}.</p>
                <button type="button" className={buttonClass + " mt-4"} disabled={busy || !selectedProduct.stockVerifiedAt || !selectedProduct.costVerifiedAt || !selectedProduct.deliveryChargeVerifiedAt || selectedSupplier?.status !== "APPROVED"} onClick={() => void approveProduct(selectedProduct)}>Approve supplier product</button>
              </div>
            </div>
          )}
          {selectedProduct.approvalStatus === "APPROVED" && (
            <form onSubmit={createListing} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3"><h3 className="text-sm font-semibold">Create your MaliHub listing</h3><p className="mt-1 text-xs text-muted-foreground">The listing is created as a draft. Add/review images and publish it from your seller dashboard.</p></div>
              <Field label="Category"><select name="categorySlug" required className={inputClass}><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}</select></Field>
              <Field label="Your selling price (KES)"><input name="retailPriceKes" type="number" min="1" step="0.01" required className={inputClass} /></Field>
              <Field label="Your fulfilment cost (KES)"><input name="sellerFulfilmentCostKes" type="number" min="0" step="0.01" defaultValue="0" className={inputClass} /></Field>
              <Field label="County"><select name="county" required className={inputClass}><option value="">Choose county</option>{KENYA_COUNTIES.map((county) => <option key={county} value={county}>{county}</option>)}</select></Field>
              <Field label="Town / area"><input name="town" required minLength={2} className={inputClass} placeholder="e.g. Eldoret" /></Field>
              <Field label="Listing quantity"><input name="listingQuantity" type="number" min="1" max="9999" defaultValue="1" required className={inputClass} /></Field>
              <div className="sm:col-span-2 lg:col-span-3"><button className={buttonClass} disabled={busy}>Create draft listing</button></div>
            </form>
          )}
        </dialog>
      )}

      {!selectedProduct && (notice || error) && <div role="status" className={`rounded-xl border p-4 text-sm ${error ? "border-red-500/30 bg-red-500/5 text-red-300" : "border-primary/30 bg-primary/5 text-foreground"}`}>{error || notice}</div>}
    </div>
  );
}
