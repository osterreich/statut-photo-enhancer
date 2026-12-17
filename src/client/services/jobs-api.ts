import { t } from "@/shared/i18n";
import type { CreateJobResponse } from "@/client/types/upload";
import type { Checkout } from "@/client/types/gallery";

export type Job = {
  jobId: string;
  status: string;
  createdAt: string;
  canDelete: boolean;
  checkout: Checkout | null;
  completedPhotos: number;
  failedPhotos: number;
  uploadedPhotos: number;
  totalPhotos: number;
  photos: { photoId: string; previewUrl: string; originalUrl?: string }[];
};

export type JobsResponse = {
  auth: { enabled: boolean; signedIn: boolean };
  freeAvailable: boolean;
  jobs: Job[];
};

export function isFinished(job: Job) {
  return job.status === "completed" || job.status === "partially_failed";
}

async function json<T>(response: Response, fallback: string): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.message ?? fallback);
  return body as T;
}

export async function fetchJobs(): Promise<JobsResponse> {
  const response = await fetch("/api/jobs", {
    cache: "no-store",
  });
  return json(response, t("jobs.load.error"));
}

export async function submitPhotos(
  files: File[], additionalPrompt: string, removeConstructionDebris: boolean,
  onProgress: (completed: number) => void,
) {
  const response = await fetch("/api/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      additionalPrompt: additionalPrompt.trim() || undefined,
      removeConstructionDebris,
      photos: files.map(({ type, name, size }) => ({ contentType: type, fileName: name, size })),
    }),
  });
  const { jobId, uploads } = await json<CreateJobResponse>(response, t("upload.create.error"));
  if (!jobId || !uploads || uploads.length !== files.length) throw new Error(t("upload.prepare.error"));

  for (const [index, file] of files.entries()) {
    const { photoId, url, fields } = uploads[index];
    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) formData.append(key, value);
    formData.append("file", file);
    const uploaded = await fetch(url, { method: "POST", body: formData });
    if (!uploaded.ok) throw new Error(t("upload.file.error", { name: file.name }));
    const confirmation = await fetch(`/api/jobs/${jobId}/photos/${photoId}/uploaded`, { method: "POST" });
    if (!confirmation.ok) throw new Error(t("upload.file.confirmError", { name: file.name }));
    onProgress(index + 1);
  }

  const started = await fetch(`/api/jobs/${jobId}/start`, {
    method: "POST",
  });
  if (!started.ok) {
    const body = await started.json().catch(() => null);
    throw new Error(body?.message ?? t("processing.start.error"));
  }
  return jobId;
}

export async function checkoutPhotos(jobId: string, signal: AbortSignal, selection?: { photoIds: string[]; total: number }) {
  const checkout = await fetch(`/api/jobs/${jobId}/checkout`, {
    method: "POST",
    ...(selection && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(selection) }),
    signal,
  });
  const order = await json<{ checkoutUrl?: string; orderStatus?: string }>(checkout, t("gallery.payment.openError"));
  if (order.checkoutUrl) return order.checkoutUrl;
  if (order.orderStatus !== "paid") throw new Error(t("gallery.download.unavailable"));
  return null;
}

export async function fetchOrderDownloads(jobId: string, signal: AbortSignal) {
  const response = await fetch(`/api/jobs/${jobId}/download`, { signal });
  const { downloads } = await json<{ downloads: { fileName: string; url: string }[] }>(response, t("gallery.download.prepareError"));
  return downloads;
}
