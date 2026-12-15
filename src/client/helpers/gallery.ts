import type { Batch } from "@/client/types/gallery";

export function calculate(ids: string[], batch: Batch, unitAmount: number | null) {
  const freeId = batch.freeAvailable ? ids[0] ?? null : null;
  const charged = ids.length - Number(Boolean(freeId));
  return { freeId, charged, total: charged === 0 ? 0 : unitAmount === null ? null : charged * unitAmount };
}

const priceFormatter = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN", minimumFractionDigits: 0 });

export function formatPrice(amount: number) {
  return priceFormatter.format(amount / 100);
}

export function photoCount(n: number) {
  if (n === 1) return "1 zdjęcie";
  if (n >= 2 && n <= 4) return n + " zdjęcia";
  return n + " zdjęć";
}

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}
