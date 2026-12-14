"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { JobPhotoGallery, type JobPhoto } from "@/app/job-photo-gallery";
import { UploadForm } from "@/app/upload-form";

type JobSummary = {
  canDelete: boolean;
  canDownload: boolean;
  completedPhotos: number;
  createdAt: string;
  failedPhotos: number;
  freeBeta: boolean;
  jobId: string;
  orderStatus: string | null;
  photos: JobPhoto[];
  status: string;
  totalPhotos: number;
  uploadedPhotos: number;
};

type JobsResponse = {
  auth: { enabled: boolean; signedIn: boolean };
  jobs: JobSummary[];
  message?: string;
  quota: { limit: number; remaining: number };
};

type CheckoutResponse = {
  checkoutUrl?: string;
  message?: string;
  orderStatus?: string;
};

type DownloadsResponse = {
  downloads?: {
    fileName: string;
    url: string;
  }[];
  message?: string;
};

export function PhotoJobs() {
  const [data, setData] = useState<JobsResponse | null>(null);
  const [error, setError] = useState("");
  const quota = data?.quota;
  const auth = data?.auth;

  function loadJobs() {
    return fetch("/api/jobs", {
      cache: "no-store",
      headers: { "X-Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone },
    })
      .then(async (response) => {
        const result = (await response.json()) as JobsResponse;
        if (!response.ok) {
          throw new Error(result.message ?? "The jobs could not be loaded");
        }

        setData(result);
        setError("");
      })
      .catch((loadError: unknown) => {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "The jobs could not be loaded",
        );
      });
  }

  async function startProcessing(jobId: string) {
    try {
      const response = await fetch(`/api/jobs/${jobId}/start`, {
        method: "POST",
        headers: { "X-Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone },
      });

      if (response.status === 429) {
        const { message } = (await response.json()) as { message: string };
        throw new Error(message);
      }
      if (!response.ok) {
        throw new Error("The job could not be started");
      }
    } finally {
      loadJobs();
    }
  }

  useEffect(() => {
    loadJobs();
  }, []);

  return (
    <>
      {auth?.enabled && (
        <form
          action={auth.signedIn ? "/api/auth/logout" : "/api/auth/login"}
          method={auth.signedIn ? "post" : "get"}
          className="mb-4"
        >
          <button
            type="submit"
            className="cursor-pointer rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
          >
            {auth.signedIn ? "Sign out" : "Continue with Google"}
          </button>
        </form>
      )}
      <Suspense>
        <SignInError />
      </Suspense>
      {quota && (
        <p aria-live="polite" className="mb-3 text-sm text-zinc-600">
          Photos left today: {quota.remaining} of {quota.limit}
        </p>
      )}
      <UploadForm startProcessing={startProcessing} />
      <div className="mt-10 border-t border-zinc-200 pt-8">
        <JobList error={error} jobs={data?.jobs ?? null} loadJobs={loadJobs} />
      </div>
    </>
  );
}

function SignInError() {
  const searchParams = useSearchParams();
  if (searchParams.get("auth") !== "failed") return null;

  return (
    <p role="alert" className="mb-3 text-sm text-red-700">
      Could not sign in with Google. Try again.
    </p>
  );
}

function JobList({
  error,
  jobs,
  loadJobs,
}: {
  error: string;
  jobs: JobSummary[] | null;
  loadJobs: () => Promise<void>;
}) {
  const [deleteJobId, setDeleteJobId] = useState<string | null>(null);
  const [downloadJobId, setDownloadJobId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");

  async function deleteJob(jobId: string) {
    if (!window.confirm("Permanently delete this job and all its photos?")) return;

    setDeleteJobId(jobId);
    setActionError("");

    try {
      const response = await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
      if (!response.ok) {
        const { message } = (await response.json()) as { message?: string };
        throw new Error(message ?? "The job could not be deleted");
      }
      await loadJobs();
    } catch (deleteError) {
      setActionError(
        deleteError instanceof Error ? deleteError.message : "The job could not be deleted",
      );
    } finally {
      setDeleteJobId(null);
    }
  }

  async function downloadJob(job: JobSummary) {
    const { jobId } = job;
    setDownloadJobId(jobId);
    setActionError("");

    try {
      if (!job.canDownload) {
        const response = await fetch(`/api/jobs/${jobId}/checkout`, {
          method: "POST",
        });
        const result = (await response.json()) as CheckoutResponse;

        if (!response.ok) {
          throw new Error(result.message ?? "Checkout could not be started");
        }

        if (result.checkoutUrl) {
          window.location.assign(result.checkoutUrl);
          return;
        }

        if (result.orderStatus !== "paid") {
          throw new Error(result.message ?? "Checkout could not be started");
        }
        loadJobs();
      }

      const response = await fetch(`/api/jobs/${jobId}/download`);
      const result = (await response.json()) as DownloadsResponse;

      if (!response.ok || !result.downloads?.length) {
        throw new Error(result.message ?? "The ZIP could not be prepared");
      }

      const { zipSync } = await import("fflate");
      const photos = await Promise.all(
        result.downloads.map(async ({ fileName, url }) => {
          const photo = await fetch(url);
          if (!photo.ok) {
            throw new Error(`Could not download ${fileName}`);
          }
          return [fileName, new Uint8Array(await photo.arrayBuffer())] as const;
        }),
      );
      const archive = zipSync(Object.fromEntries(photos), { level: 0 });
      const url = URL.createObjectURL(
        new Blob([archive], { type: "application/zip" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `photos-${jobId}.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadLoadError) {
      setActionError(
        downloadLoadError instanceof Error
          ? downloadLoadError.message
          : "The ZIP could not be prepared",
      );
    } finally {
      setDownloadJobId(null);
    }
  }

  if (error) {
    return <p className="text-sm text-red-600">{error}</p>;
  }

  if (jobs === null) {
    return <p className="text-sm text-zinc-500">Loading jobs…</p>;
  }

  if (jobs.length === 0) {
    return <p className="text-sm text-zinc-500">No jobs yet.</p>;
  }

  return (
    <section className="space-y-3" aria-labelledby="jobs-heading">
      <div className="flex items-center justify-between">
        <h2 id="jobs-heading" className="text-sm font-semibold text-zinc-900">
          Your jobs
        </h2>
        <button
          aria-label="Refresh jobs"
          className="grid size-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-500"
          onClick={loadJobs}
          title="Refresh jobs"
          type="button"
        >
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.75"
            viewBox="0 0 24 24"
          >
            <path d="M20 4v5h-5m5 0a8 8 0 1 0 .4 5" />
          </svg>
        </button>
      </div>
      <ul className="space-y-2">
        {jobs.map((job) => {
          const progressCount =
            job.status === "draft" || job.status === "uploading"
              ? job.uploadedPhotos
              : job.completedPhotos + job.failedPhotos;
          const progress = Math.round(
            (progressCount / Math.max(job.totalPhotos, 1)) * 100,
          );
          let downloadLabel = "Download ZIP";
          if (!job.canDownload) {
            downloadLabel =
              job.orderStatus === "pending"
                ? "Continue to payment"
                : job.freeBeta
                  ? "Download ZIP for free"
                  : "Download for $5";
          }
          if (downloadJobId === job.jobId) {
            downloadLabel =
              job.canDownload || job.freeBeta
                ? "Preparing ZIP…"
                : "Opening checkout…";
          }

          return (
            <li
              className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4"
              key={job.jobId}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs text-zinc-500">
                    {job.jobId}
                  </p>
                  <p className="mt-1 text-sm font-medium text-zinc-900">
                    {job.status}
                  </p>
                </div>
                <span className="shrink-0 text-sm text-zinc-600">
                  {progressCount}/{job.totalPhotos}
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full rounded-full bg-zinc-900 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                {new Date(job.createdAt).toLocaleString()}
              </p>
              {job.photos.length > 0 && (
                <JobPhotoGallery photos={job.photos} />
              )}
              {job.status === "completed" && (
                <>
                  <button
                    className="mt-3 w-full rounded-full bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
                    disabled={downloadJobId !== null || deleteJobId !== null}
                    onClick={() => downloadJob(job)}
                    type="button"
                  >
                    {downloadLabel}
                  </button>
                  {job.canDownload && job.orderStatus === "paid" && (
                    <p className="mt-2 text-sm font-medium text-emerald-700">
                      Paid
                    </p>
                  )}
                </>
              )}
              {job.canDelete && (
                <button
                  className="mt-3 rounded-md px-2 py-1 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={deleteJobId !== null || downloadJobId !== null}
                  onClick={() => deleteJob(job.jobId)}
                  type="button"
                >
                  {deleteJobId === job.jobId ? "Deleting…" : "Delete job"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {actionError && (
        <p role="alert" className="text-sm text-red-600">{actionError}</p>
      )}
    </section>
  );
}
