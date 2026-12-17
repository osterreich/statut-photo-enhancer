import { defaultLocale, getTranslator, isLocale, type Translate } from "@/shared/i18n";

export const t: Translate = (key, values) => {
  const locale = document.documentElement.lang;
  return getTranslator(isLocale(locale) ? locale : defaultLocale)(key, values);
};
