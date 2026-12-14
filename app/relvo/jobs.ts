import type { CreateJobResponse } from "@/app/upload-types";
import type { Checkout } from "./model";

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
  quota: { remaining: number; limit: number };
  freeAvailable: boolean;
  freeBeta: boolean;
  jobs: Job[];
};

export function isFinished(job: Job) {
  return job.status === "completed" || job.status === "partially_failed";
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

async function json<T>(response: Response, fallback: string): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.message ?? fallback);
  return body as T;
}

export async function fetchJobs(): Promise<JobsResponse> {
  const response = await fetch("/api/jobs", {
    cache: "no-store",
    headers: { "X-Time-Zone": timeZone() },
  });
  return json(response, "Nie udało się wczytać zdjęć.");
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
  const { jobId, uploads } = await json<CreateJobResponse>(response, "Nie udało się utworzyć zadania.");
  if (!jobId || !uploads || uploads.length !== files.length) throw new Error("Nie udało się przygotować przesyłania.");

  for (const [index, file] of files.entries()) {
    const { photoId, url, fields } = uploads[index];
    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) formData.append(key, value);
    formData.append("file", file);
    const uploaded = await fetch(url, { method: "POST", body: formData });
    if (!uploaded.ok) throw new Error(`Nie udało się przesłać ${file.name}.`);
    const confirmation = await fetch(`/api/jobs/${jobId}/photos/${photoId}/uploaded`, { method: "POST" });
    if (!confirmation.ok) throw new Error(`Nie udało się potwierdzić przesłania ${file.name}.`);
    onProgress(index + 1);
  }

  const started = await fetch(`/api/jobs/${jobId}/start`, {
    method: "POST",
    headers: { "X-Time-Zone": timeZone() },
  });
  if (!started.ok) {
    const body = await started.json().catch(() => null);
    const message = started.status === 429 ? "Wykorzystano dzienny limit zdjęć." : "Nie udało się rozpocząć obróbki.";
    throw new Error(started.status === 429 ? message : body?.message ?? message);
  }
  return jobId;
}

export async function checkoutPhotos(jobId: string, signal: AbortSignal, selection?: { photoIds: string[]; total: number }) {
  const checkout = await fetch(`/api/jobs/${jobId}/checkout`, {
    method: "POST",
    ...(selection && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(selection) }),
    signal,
  });
  const order = await json<{ checkoutUrl?: string; orderStatus?: string }>(checkout, "Nie udało się otworzyć płatności.");
  if (order.checkoutUrl) return order.checkoutUrl;
  if (order.orderStatus !== "paid") throw new Error("Zdjęcia nie są dostępne do pobrania.");
  return null;
}

export async function fetchOrderDownloads(jobId: string, signal: AbortSignal) {
  const response = await fetch(`/api/jobs/${jobId}/download`, { signal });
  const { downloads } = await json<{ downloads: { fileName: string; url: string }[] }>(response, "Nie udało się przygotować pobierania.");
  return downloads;
}
