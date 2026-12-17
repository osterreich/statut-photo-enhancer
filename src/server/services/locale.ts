import { cookies } from "next/headers";
import { defaultLocale, getTranslator, isLocale } from "@/shared/i18n";

export const LOCALE_COOKIE = "relvo_locale";

export async function getLocale() {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : defaultLocale;
}

export async function getRequestTranslator() {
  return getTranslator(await getLocale());
}
