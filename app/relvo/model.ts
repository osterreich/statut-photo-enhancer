import type { OrderStatus } from "@/lib/order-types";

export { MAX_PHOTOS_PER_JOB as MAX_FILES } from "@/lib/upload-constants";

export type Photo = {
  id: string;
  before: string;
  after: string;
  name: string;
};

export type Checkout = {
  status: OrderStatus;
  total: number;
};

export type Batch = {
  id: string;
  photos: Photo[];
  freeAvailable: boolean;
  freeBeta?: boolean;
  checkout?: Checkout | null;
};

export function calculate(ids: string[], batch: Batch, unitAmount: number | null) {
  const freeId = batch.freeAvailable && !batch.freeBeta ? ids[0] ?? null : null;
  const charged = batch.freeBeta ? 0 : ids.length - Number(Boolean(freeId));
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
