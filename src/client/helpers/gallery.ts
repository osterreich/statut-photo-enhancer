import { getTranslator, type Locale } from "@/shared/i18n";
import type { Batch } from "@/client/types/gallery";

export function calculate(ids: string[], batch: Batch, unitAmount: number | null) {
  const freeId = batch.freeAvailable ? ids[0] ?? null : null;
  const charged = ids.length - Number(Boolean(freeId));
  return { freeId, charged, total: charged === 0 ? 0 : unitAmount === null ? null : charged * unitAmount };
}

export function formatPrice(amount: number, locale: Locale) {
  const priceFormatter = new Intl.NumberFormat(locale, { style: "currency", currency: "PLN", minimumFractionDigits: 0 });
  return priceFormatter.format(amount / 100);
}

export function photoCount(count: number, locale: Locale) {
  const category = new Intl.PluralRules(locale).select(count);
  const key = category === "one" ? "photos.count.one" : category === "few" ? "photos.count.few" : "photos.count.other";
  return getTranslator(locale)(key, { count });
}

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
}
