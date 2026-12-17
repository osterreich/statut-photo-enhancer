import type { Metadata } from "next";
import { locale, t } from "@/shared/i18n";
import "@/client/globals.css";

export const metadata: Metadata = {
  title: t("common.metadata.title"),
  description: t("common.metadata.description"),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang={locale}><body>{children}</body></html>;
}
