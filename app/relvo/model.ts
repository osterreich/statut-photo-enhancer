import { PHOTO_PRICE_PLN, type OrderStatus } from "@/lib/order-types";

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

export function calculate(ids: string[], batch: Batch) {
  if (batch.checkout) {
    const { total } = batch.checkout;
    return { freeId: null, charged: total / PHOTO_PRICE_PLN, total };
  }
  const freeId = batch.freeAvailable && !batch.freeBeta ? ids[0] ?? null : null;
  const charged = batch.freeBeta ? 0 : ids.length - Number(Boolean(freeId));
  return { freeId, charged, total: charged * PHOTO_PRICE_PLN };
}

export function photoCount(n: number) {
  if (n === 1) return "1 zdjęcie";
  if (n >= 2 && n <= 4) return n + " zdjęcia";
  return n + " zdjęć";
}

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}
