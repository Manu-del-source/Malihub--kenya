"use client";

import { useRouter } from "next/navigation";
import { useForm, Controller, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowRight, Save } from "lucide-react";
import { listingSchema, type ListingInput } from "@/lib/validations/listing";
import { createListingAction, updateListingAction } from "@/app/(dashboard)/seller/listings/actions";
import { FormField } from "@/components/auth/form-field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ImageUploadGrid } from "@/components/marketplace/image-upload-grid";
import { KENYA_COUNTIES, PRODUCT_CONDITIONS } from "@/lib/constants";
import { cn } from "@/utils";

const selectClass =
  "h-11 w-full rounded-xl border border-border bg-background/60 px-4 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ListingForm({
  productId,
  defaultValues,
  categories,
}: {
  productId?: string;
  defaultValues?: Partial<ListingInput>;
  categories: Array<{ name: string; slug: string }>;
}) {
  const router = useRouter();

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ListingInput>({
    resolver: zodResolver(listingSchema),
    defaultValues: {
      isNegotiable: false,
      quantity: 1,
      priceTiers: [],
      contactPreference: "ANY",
      images: [],
      status: "DRAFT",
      ...defaultValues,
    },
  });

  const images = watch("images");
  const isNegotiable = watch("isNegotiable");
  const watchedPriceTiers = watch("priceTiers");
  const { fields: priceTierFields, append: appendPriceTier, remove: removePriceTier } = useFieldArray({ control, name: "priceTiers" });

  async function submit(status: ListingInput["status"], input: ListingInput) {
    const payload = { ...input, status };
    const result = productId
      ? await updateListingAction(productId, payload)
      : await createListingAction(payload);

    if (!result.success) {
      const fieldErrors = result.fieldErrors;
      const firstFieldError = fieldErrors
        ? Object.values(fieldErrors).flat().find((message): message is string => Boolean(message))
        : undefined;
      toast.error(firstFieldError || result.error);
      return;
    }
    toast.success(status === "ACTIVE" ? "Listing published!" : "Draft saved.");
    router.push("/seller/listings");
    router.refresh();
  }

  return (
    <form className="flex flex-col gap-6">
      <FormField
        id="images"
        label="Photos"
        error={typeof errors.images?.message === "string" ? errors.images.message : undefined}
      >
        <ImageUploadGrid images={images} onChange={(imgs) => setValue("images", imgs, { shouldValidate: true })} />
      </FormField>

      <FormField id="title" label="Title" error={errors.title?.message}>
        <Input
          id="title"
          placeholder="e.g. Samsung Galaxy phone, excellent condition"
          invalid={!!errors.title}
          {...register("title")}
        />
      </FormField>

      <FormField id="description" label="Description" error={errors.description?.message}>
        <textarea
          id="description"
          rows={5}
          placeholder="Describe the item's condition, features, and anything a buyer should know…"
          className={cn(
            "w-full rounded-xl border border-border bg-background/60 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            errors.description && "border-destructive"
          )}
          {...register("description")}
        />
      </FormField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id="categorySlug" label="Category" error={errors.categorySlug?.message}>
          <select id="categorySlug" className={selectClass} defaultValue="" {...register("categorySlug")}>
            <option value="" disabled>
              Select a category
            </option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="condition" label="Condition" error={errors.condition?.message}>
          <select id="condition" className={selectClass} defaultValue="" {...register("condition")}>
            <option value="" disabled>
              Select condition
            </option>
            {PRODUCT_CONDITIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id="size" label="Size (optional)" error={errors.size?.message}>
          <Input id="size" placeholder="e.g. 8, 42, M" {...register("size")} />
        </FormField>
        <FormField id="sizeSystem" label="Size system" error={errors.sizeSystem?.message}>
          <select id="sizeSystem" className={selectClass} {...register("sizeSystem")}>
            <option value="">Not applicable</option>
            <option value="UK">UK shoe size</option>
            <option value="US">US shoe size</option>
            <option value="EU">EU shoe size</option>
            <option value="CLOTHING">Clothing size</option>
            <option value="OTHER">Other</option>
          </select>
        </FormField>
      </div>
      <FormField id="availableSizes" label="Available sizes (optional)" error={errors.availableSizes?.message}>
        <Input id="availableSizes" placeholder="e.g. UK 7, UK 8, UK 9 or S, M, L" {...register("availableSizes")} />
      </FormField>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id="brand" label="Brand (optional)" error={errors.brand?.message}>
          <Input id="brand" placeholder="e.g. Samsung, Nike, Sony" {...register("brand")} />
        </FormField>
        <FormField id="quantity" label="Available stock (sets / units)" error={errors.quantity?.message}>
          <Input id="quantity" type="number" min={1} {...register("quantity")} />
        </FormField>
      </div>

      <FormField id="packSize" label="Pack size / unit (optional)" error={errors.packSize?.message}>
        <Input id="packSize" placeholder="e.g. 6 pieces per set, 500 ml, 2 kg" {...register("packSize")} />
      </FormField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id="priceCents" label="Price (KSh)" error={errors.priceCents?.message}>
          <Controller
            name="priceCents"
            control={control}
            render={({ field }) => (
              <Input
                id="priceCents"
                type="number"
                min={1}
                placeholder="e.g. 850000"
                invalid={!!errors.priceCents}
                value={field.value ? field.value / 100 : ""}
                onChange={(e) => field.onChange(Math.round(Number(e.target.value) * 100))}
              />
            )}
          />
        </FormField>

        <div className="flex items-end pb-2.5">
          <label className="flex items-center gap-2.5 text-sm text-foreground/90">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-border accent-primary-500"
              checked={isNegotiable}
              onChange={(e) => setValue("isNegotiable", e.target.checked)}
            />
            Price is negotiable
          </label>
        </div>
      </div>

      <section className="rounded-2xl border border-border p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Quantity pricing (optional)</h3>
            <p className="mt-1 max-w-xl text-xs leading-5 text-muted-foreground">
              Offer a lower unit price when buyers order more. The standard price applies below the first threshold.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={priceTierFields.length >= 8 || (Number(watch("priceCents")) || 0) <= 100}
            onClick={() => appendPriceTier({
              minQuantity: watchedPriceTiers.length ? watchedPriceTiers[watchedPriceTiers.length - 1]!.minQuantity + 1 : 2,
              unitPriceCents: Math.max(100, Math.floor((Number(watch("priceCents")) || 100) * 0.9)),
            })}
          >
            Add price tier
          </Button>
        </div>
        {priceTierFields.length > 0 ? (
          <div className="mt-4 space-y-3">
            {priceTierFields.map((tier, index) => (
              <div key={tier.id} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_auto] items-end gap-2">
                <FormField id={`priceTiers.${index}.minQuantity`} label="From (units)" error={errors.priceTiers?.[index]?.minQuantity?.message}>
                  <Input
                    id={`priceTiers.${index}.minQuantity`}
                    type="number"
                    min={2}
                    max={9999}
                    invalid={!!errors.priceTiers?.[index]?.minQuantity}
                    {...register(`priceTiers.${index}.minQuantity`, { valueAsNumber: true })}
                  />
                </FormField>
                <FormField id={`priceTiers.${index}.unitPriceCents`} label="Price per unit (KSh)" error={errors.priceTiers?.[index]?.unitPriceCents?.message}>
                  <Controller
                    name={`priceTiers.${index}.unitPriceCents`}
                    control={control}
                    render={({ field }) => (
                      <Input
                        id={`priceTiers.${index}.unitPriceCents`}
                        type="number"
                        min={1}
                        invalid={!!errors.priceTiers?.[index]?.unitPriceCents}
                        value={field.value ? field.value / 100 : ""}
                        onChange={(event) => field.onChange(Math.round(Number(event.target.value) * 100))}
                      />
                    )}
                  />
                </FormField>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove price tier ${index + 1}`} onClick={() => removePriceTier(index)}>
                  ×
                </Button>
              </div>
            ))}
            {errors.priceTiers?.root?.message && <p className="text-xs text-destructive">{errors.priceTiers.root.message}</p>}
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">No quantity discounts added. Buyers pay the standard unit price.</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField id="county" label="County" error={errors.county?.message}>
          <select id="county" className={selectClass} defaultValue="" {...register("county")}>
            <option value="" disabled>
              Select county
            </option>
            {KENYA_COUNTIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="town" label="Town / area (optional)" error={errors.town?.message}>
          <Input id="town" placeholder="e.g. Kilimani, CBD (optional)" invalid={!!errors.town} {...register("town")} />
        </FormField>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          size="lg"
          disabled={isSubmitting}
          onClick={handleSubmit((data) => submit("DRAFT", data))}
        >
          <Save className="h-4 w-4" aria-hidden />
          Save as draft
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={isSubmitting}
          onClick={handleSubmit((data) => submit("ACTIVE", data))}
        >
          {isSubmitting ? "Publishing…" : "Publish listing"}
          {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden />}
        </Button>
      </div>
    </form>
  );
}
