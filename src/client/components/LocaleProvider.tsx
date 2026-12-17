"use client";

import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from "react";
import { getTranslator, type Locale, type Translate } from "@/shared/i18n";

const LocaleContext = createContext<{ locale: Locale; t: Translate } | null>(null);

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("Missing LocaleProvider");
  return context;
}

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: getTranslator(locale) }), [locale]);

  useLayoutEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
