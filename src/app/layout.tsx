import type { Metadata } from "next";
import "@/client/globals.css";

export const metadata: Metadata = {
  title: "Relvo — Zdjęcia nieruchomości",
  description: "Przygotuj zdjęcia do ogłoszenia. Zobacz efekt i wybierz te, które chcesz pobrać.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="pl"><body>{children}</body></html>;
}
