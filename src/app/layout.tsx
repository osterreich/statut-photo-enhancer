import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { LocaleProvider } from "@/client/components/LocaleProvider";
import { getLocale, getRequestTranslator } from "@/server/services/locale";
import { defaultLocale } from "@/shared/i18n";
import "@/client/globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getRequestTranslator();
  return {
    title: t("common.metadata.title"),
    description: t("common.metadata.description"),
    icons: { icon: "/relvo/favicon.png" },
  };
}

async function LocalizedContent({ children }: { children: ReactNode }) {
  return <LocaleProvider locale={await getLocale()}>{children}</LocaleProvider>;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang={defaultLocale}><body><Suspense><LocalizedContent>{children}</LocalizedContent></Suspense></body></html>;
}
