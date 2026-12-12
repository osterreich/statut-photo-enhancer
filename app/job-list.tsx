"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { UploadForm } from "@/app/upload-form";

type JobSummary = {
  canDownload: boolean;
  completedPhotos: number;
  createdAt: string;
  failedPhotos: number;
  freeBeta: boolean;
  jobId: string;
  orderStatus: string | null;
  photos: {
    photoId: string;
    previewUrl: string;
  }[];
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
  freeBeta?: boolean;
  message?: string;
  orderStatus?: string;
};

type DownloadsResponse = {
  downloads?: {
    fileName: string;
    photoId: string;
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
      <UploadForm onUploaded={loadJobs} />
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
  loadJobs: () => void;
}) {
  const [startingJobId, setStartingJobId] = useState<string | null>(null);
  const [startError, setStartError] = useState("");
  const [checkoutJobId, setCheckoutJobId] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [downloadJobId, setDownloadJobId] = useState<string | null>(null);
  const [downloadLinks, setDownloadLinks] = useState<
    Record<string, DownloadsResponse["downloads"]>
  >({});
  const [downloadError, setDownloadError] = useState("");

  async function startJob(jobId: string) {
    setStartingJobId(jobId);
    setStartError("");

    try {
      const response = await fetch(`/api/jobs/${jobId}/start`, {
        method: "POST",
        headers: { "X-Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone },
      });
      loadJobs();

      if (response.status === 429) {
        const { message } = (await response.json()) as { message: string };
        setStartError(message);
      } else if (!response.ok) {
        throw new Error("The job could not be started");
      }
    } catch (startRequestError) {
      setStartError(
        startRequestError instanceof Error
          ? startRequestError.message
          : "The job could not be started",
      );
    } finally {
      setStartingJobId(null);
    }
  }

  async function startCheckout(jobId: string) {
    setCheckoutJobId(jobId);
    setCheckoutError("");

    try {
      const response = await fetch(`/api/jobs/${jobId}/checkout`, {
        method: "POST",
      });
      const result = (await response.json()) as CheckoutResponse;

      if (result.orderStatus === "paid") {
        loadJobs();
        setCheckoutJobId(null);
        return;
      }

      if (!response.ok || !result.checkoutUrl) {
        throw new Error(result.message ?? "Checkout could not be started");
      }

      window.location.assign(result.checkoutUrl);
    } catch (checkoutLoadError) {
      setCheckoutError(
        checkoutLoadError instanceof Error
          ? checkoutLoadError.message
          : "Checkout could not be started",
      );
      setCheckoutJobId(null);
    }
  }

  async function loadDownloads(jobId: string) {
    setDownloadJobId(jobId);
    setDownloadError("");

    try {
      const response = await fetch(`/api/jobs/${jobId}/download`);
      const result = (await response.json()) as DownloadsResponse;

      if (!response.ok || !result.downloads) {
        throw new Error(result.message ?? "Downloads could not be prepared");
      }

      setDownloadLinks((current) => ({
        ...current,
        [jobId]: result.downloads,
      }));
    } catch (downloadLoadError) {
      setDownloadError(
        downloadLoadError instanceof Error
          ? downloadLoadError.message
          : "Downloads could not be prepared",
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
          const draft = job.status === "draft";
          const progressCount =
            draft || job.status === "uploading"
              ? job.uploadedPhotos
              : job.completedPhotos + job.failedPhotos;
          const progress = Math.round(
            (progressCount / Math.max(job.totalPhotos, 1)) * 100,
          );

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
              {draft && (
                <button
                  className="mt-3 w-full rounded-full bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
                  disabled={startingJobId !== null}
                  onClick={() => startJob(job.jobId)}
                  type="button"
                >
                  {startingJobId === job.jobId ? "Starting…" : "Start"}
                </button>
              )}
              {job.photos.length > 0 && (
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {job.photos.map((photo) => (
                    <a
                      aria-label="Open photo preview"
                      href={photo.previewUrl}
                      key={photo.photoId}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        alt="Photo preview"
                        className="aspect-square w-full rounded-lg object-cover transition hover:opacity-80"
                        src={photo.previewUrl}
                      />
                    </a>
                  ))}
                </div>
              )}
              {job.status === "completed" &&
                (job.canDownload ? (
                  <>
                    <button
                      className="mt-3 w-full rounded-full bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
                      disabled={downloadJobId === job.jobId}
                      onClick={() => loadDownloads(job.jobId)}
                      type="button"
                    >
                      {downloadJobId === job.jobId
                        ? "Preparing downloads…"
                        : "Download photos"}
                    </button>
                    {downloadLinks[job.jobId] && (
                      <ul className="mt-2 space-y-1 text-sm">
                        {downloadLinks[job.jobId]?.map((download) => (
                          <li key={download.photoId}>
                            <a
                              className="text-zinc-700 underline hover:text-zinc-950"
                              href={download.url}
                              rel="noreferrer"
                              target="_blank"
                            >
                              {download.fileName}
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    {job.orderStatus === "paid" && (
                      <p className="mt-2 text-sm font-medium text-emerald-700">
                        Paid
                      </p>
                    )}
                  </>
                ) : (
                  <button
                    className="mt-3 w-full rounded-full bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
                    disabled={checkoutJobId === job.jobId}
                    onClick={() => startCheckout(job.jobId)}
                    type="button"
                  >
                    {checkoutJobId === job.jobId
                      ? "Opening checkout…"
                      : job.orderStatus === "pending"
                        ? "Continue to payment"
                      : job.freeBeta
                        ? "Download for free"
                        : "Download for $5"}
                  </button>
                ))}
            </li>
          );
        })}
      </ul>
      {startError && <p className="text-sm text-red-600">{startError}</p>}
      {checkoutError && <p className="text-sm text-red-600">{checkoutError}</p>}
      {downloadError && <p className="text-sm text-red-600">{downloadError}</p>}
    </section>
  );
}
