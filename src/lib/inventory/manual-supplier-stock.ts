export const MANUAL_SUPPLIER_AVAILABILITY = ["IN_STOCK", "LIMITED", "ON_ORDER", "OUT_OF_STOCK"] as const;
export type ManualSupplierAvailability = typeof MANUAL_SUPPLIER_AVAILABILITY[number];

export type ManualSupplierStock = {
  availability: ManualSupplierAvailability;
  confirmedAt: Date | null;
  quantity: number | null;
};

export function manualSupplierStockState(stock: ManualSupplierStock, now: Date, maxAgeHours = 48) {
  const age = stock.confirmedAt ? now.getTime() - stock.confirmedAt.getTime() : Infinity;
  const fresh = Number.isFinite(age) && age >= 0 && age <= maxAgeHours * 3600000;
  const available = stock.availability === "IN_STOCK" || stock.availability === "LIMITED";
  const knownQuantity = stock.quantity !== null && Number.isInteger(stock.quantity) && stock.quantity >= 0;
  return {
    fresh,
    requiresConfirmation: true,
    canRequest: stock.availability !== "OUT_OF_STOCK" && (!knownQuantity || stock.quantity! > 0),
    canCheckout: fresh && available && knownQuantity && stock.quantity! > 0,
    quantity: knownQuantity ? stock.quantity : null,
  };
}
