import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import type { Job, JobsResponse } from "../jobs";
import s from "./Relvo.module.css";

const statusLabels: Record<string, string> = {
  draft: "Szkic",
  uploading: "Przesyłanie",
  queued: "W kolejce",
  processing: "W obróbce",
  saving: "Zapisywanie",
  completed: "Gotowe",
  partially_failed: "Obróbka zakończona z błędami",
};

export default function History({ data, error, refresh }: {
  data: JobsResponse | null;
  error: string;
  refresh: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState<string>();
  const [deleteError, setDeleteError] = useState("");

  async function deleteJob(job: Job) {
    if (!window.confirm("Usunąć to zadanie i wszystkie jego zdjęcia?")) return;
    setDeleting(job.jobId);
    setDeleteError("");
    try {
      const response = await fetch(`/api/jobs/${job.jobId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Nie udało się usunąć zadania.");
      await refresh();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Nie udało się usunąć zadania.");
    } finally {
      setDeleting(undefined);
    }
  }

  return <main className={s.results}>
    <div className={s.resultsTitle}>
      <div>
        <h1>Moje zdjęcia<em>.</em></h1>
        {data && <p>Pozostało dziś {data.quota.remaining} z {data.quota.limit} zdjęć.</p>}
      </div>
      <Link className={s.secondary} href="/"><Icon name="plus"/> Nowe zdjęcia</Link>
    </div>
    <button className={`${s.textButton} ${s.refresh}`} type="button" onClick={() => void refresh()}>Odśwież</button>
    {(error || deleteError) && <p role="alert" className={s.hint}>{deleteError || error}</p>}
    {!data && !error && <p role="status">Wczytujemy zdjęcia…</p>}
    {data?.jobs.length === 0 && <p>Nie masz jeszcze żadnych zdjęć.</p>}
    <ul className={s.history}>
      {data?.jobs.map((job) => {
        const cover = job.photos.find((photo) => photo.originalUrl) ?? job.photos[0];
        const progress = job.status === "draft" || job.status === "uploading"
          ? job.uploadedPhotos : job.completedPhotos + job.failedPhotos;
        return <li key={job.jobId}>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover.previewUrl} alt="Podgląd zdjęcia" loading="lazy" />
          )}
          <div className={s.historyDetails}>
            <h2>{statusLabels[job.status] ?? job.status}</h2>
            <time dateTime={job.createdAt}>{new Date(job.createdAt).toLocaleString("pl-PL")}</time>
            <progress aria-label="Postęp zadania" max={Math.max(1, job.totalPhotos)} value={progress}/>
            <p>{progress} / {job.totalPhotos}</p>
            {job.failedPhotos > 0 && <p>Nieudane: {job.failedPhotos}</p>}
          </div>
          <div className={s.historyActions}>
            {(job.completedPhotos > 0 || !job.canDelete) && <Link className={s.secondary} href={`/?job_id=${encodeURIComponent(job.jobId)}`}>
              {job.completedPhotos > 0 ? "Zobacz zdjęcia" : "Zobacz status"} <Icon name="right"/>
            </Link>}
            {job.canDelete && <button className={s.textButton} type="button" disabled={Boolean(deleting)} onClick={() => void deleteJob(job)}>
              {deleting === job.jobId ? "Usuwanie…" : "Usuń zadanie"}
            </button>}
          </div>
        </li>;
      })}
    </ul>
  </main>;
}
