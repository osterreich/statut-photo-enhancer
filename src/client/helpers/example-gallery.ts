import type { Batch } from "@/client/types/gallery";

export function exampleGallery(): Batch {
  const rooms = ["Salon", "Korytarz", "Łazienka", "Taras", "Sypialnia"];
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
