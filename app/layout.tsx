import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Photo Enhancer",
  description: "Upload an image to start enhancing it",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
