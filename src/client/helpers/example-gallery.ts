import { getTranslator, type Locale } from "@/shared/i18n";
import type { Batch } from "@/client/types/gallery";

export function exampleGallery(locale: Locale): Batch {
  const t = getTranslator(locale);
  const rooms = [
    t("gallery.example.livingRoom"),
    t("gallery.example.hallway"),
    t("gallery.example.bathroom"),
    t("gallery.example.terrace"),
    t("gallery.example.bedroom"),
  ];
  return {
    id: "examples",
    freeAvailable: true,
    photos: rooms.map((name, i) => ({
      id: String(i + 1), name,
      before: "/relvo/before" + (i || "") + ".jpg",
      after: "/relvo/after" + (i || "") + ".jpg",
    })),
  };
}
