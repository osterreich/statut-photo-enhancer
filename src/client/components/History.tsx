import Link from "next/link";
import { useState } from "react";
import { useLocale } from "./LocaleProvider";
import AccentText from "./AccentText";
import { Icon } from "./Icon";
import type { Job, JobsResponse } from "@/client/services/jobs-api";
import s from "./Relvo.module.css";

export default function History({ data, error, refresh }: {
  data: JobsResponse | null;
  error: string;
  refresh: () => Promise<void>;
}) {
  const { locale, t } = useLocale();
  const [deleting, setDeleting] = useState<string>();
  const [deleteError, setDeleteError] = useState("");
  const statusLabels: Record<string, string> = {
    draft: t("history.status.draft"),
    uploading: t("history.status.uploading"),
    queued: t("history.status.queued"),
    processing: t("history.status.processing"),
    saving: t("history.status.saving"),
    completed: t("history.status.completed"),
    partially_failed: t("history.status.partiallyFailed"),
  };

  async function deleteJob(job: Job) {
    if (!window.confirm(t("history.delete.confirm"))) return;
    setDeleting(job.jobId);
    setDeleteError("");
    try {
      const response = await fetch(`/api/jobs/${job.jobId}`, { method: "DELETE" });
      if (!response.ok) throw new Error(t("history.delete.error"));
      await refresh();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : t("history.delete.error"));
    } finally {
      setDeleting(undefined);
    }
  }

  return <main className={s.results}>
    <div className={s.resultsTitle}>
      <h1><AccentText text={t("history.list.title")}/></h1>
      <Link className={s.secondary} href="/"><Icon name="plus"/> {t("photos.actions.new")}</Link>
    </div>
    <button className={`${s.textButton} ${s.refresh}`} type="button" onClick={() => void refresh()}>{t("history.actions.refresh")}</button>
    {(error || deleteError) && <p role="alert" className={s.hint}>{deleteError || error}</p>}
    {!data && !error && <p role="status">{t("history.list.loading")}</p>}
    {data?.jobs.length === 0 && <p>{t("history.list.empty")}</p>}
    <ul className={s.history}>
      {data?.jobs.map((job) => {
        const cover = job.photos.find((photo) => photo.originalUrl) ?? job.photos[0];
        const progress = job.status === "draft" || job.status === "uploading"
          ? job.uploadedPhotos : job.completedPhotos + job.failedPhotos;
        return <li key={job.jobId}>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover.previewUrl} alt={t("history.job.preview")} loading="lazy" />
          )}
          <div className={s.historyDetails}>
            <h2>{statusLabels[job.status] ?? job.status}</h2>
            <time dateTime={job.createdAt}>{new Date(job.createdAt).toLocaleString(locale)}</time>
            <progress aria-label={t("history.job.progress")} max={Math.max(1, job.totalPhotos)} value={progress}/>
            <p>{t("common.progress.fraction", { current: progress, total: job.totalPhotos })}</p>
            {job.failedPhotos > 0 && <p>{t("history.job.failed", { count: job.failedPhotos })}</p>}
          </div>
          <div className={s.historyActions}>
            {(job.completedPhotos > 0 || !job.canDelete) && <Link className={s.secondary} href={`/?job_id=${encodeURIComponent(job.jobId)}`}>
              {job.completedPhotos > 0 ? t("history.job.openPhotos") : t("history.job.openStatus")} <Icon name="right"/>
            </Link>}
            {job.canDelete && <button className={s.textButton} type="button" disabled={Boolean(deleting)} onClick={() => void deleteJob(job)}>
              {deleting === job.jobId ? t("history.delete.pending") : t("history.delete.action")}
            </button>}
          </div>
        </li>;
      })}
    </ul>
  </main>;
}
