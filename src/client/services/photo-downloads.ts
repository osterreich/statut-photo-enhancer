import { t } from "@/shared/i18n";
import { fetchOrderDownloads } from "./jobs-api";
import type { Photo } from "@/client/types/gallery";

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

export async function downloadExamplePhotos(photos: Photo[], signal: AbortSignal) {
  const items = await Promise.all(photos.map(async photo => {
    const response = await fetch(photo.after, { signal });
    if (!response.ok) throw new Error(t("gallery.download.exampleError"));
    return new Uint8Array(await response.arrayBuffer());
  }));
  let blob: Blob;
  if (items.length === 1) {
    blob = new Blob([items[0]], { type: "image/jpeg" });
  } else {
    const { zipSync } = await import("fflate");
    const files = Object.fromEntries(items.map((data, i) => ["relvo-" + (i + 1) + ".jpg", data]));
    blob = new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" });
  }
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  download(url, photos.length === 1 ? "relvo.jpg" : "relvo.zip");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadOrder(jobId: string, signal: AbortSignal) {
  const downloads = await fetchOrderDownloads(jobId, signal);
  const files = await Promise.all(downloads.map(async ({ fileName, url }) => {
    const photo = await fetch(url, { signal });
    if (!photo.ok) throw new Error(t("gallery.download.photoError"));
    return [fileName, new Uint8Array(await photo.arrayBuffer())] as const;
  }));
  const { zipSync } = await import("fflate");
  const archive = zipSync(Object.fromEntries(files), { level: 0 });
  signal.throwIfAborted();
  const url = URL.createObjectURL(new Blob([archive], { type: "application/zip" }));
  download(url, `relvo-${jobId}.zip`);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
