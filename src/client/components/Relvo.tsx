"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type DragEvent } from "react";
import { ALLOWED_IMAGE_TYPES, MAX_PHOTOS_PER_JOB, MAX_UPLOAD_SIZE_BYTES, MAX_UPLOAD_SIZE_MB } from "@/shared/constants/upload";
import { languageNames } from "@/shared/i18n";
import { changeLocale } from "@/server/actions/change-locale";
import AccentText from "./AccentText";
import Comparison from "./Comparison";
import Gallery from "./Gallery";
import History from "./History";
import { Icon } from "./Icon";
import { useLocale } from "./LocaleProvider";
import Modal from "./Modal";
import { exampleGallery } from "@/client/helpers/example-gallery";
import { fetchJobs, isFinished, submitPhotos, type JobsResponse } from "@/client/services/jobs-api";
import { formatPrice, photoCount } from "@/client/helpers/gallery";
import type { Batch } from "@/client/types/gallery";
import s from "./Relvo.module.css";

const panelTitles = {
  how: "main.how.title", pricing: "main.pricing.title", menu: "main.menu.title", login: "auth.signIn.title",
  terms: "legal.terms.title", privacy: "legal.privacy.title", cookies: "legal.cookies.title",
  contact: "legal.contact.title", upload: "upload.dialog.title", trueview: "main.trueView.title", wait: "processing.dialog.title",
} as const;

type Panel = keyof typeof panelTitles;
type Entry = { file: File; url: string };

export default function Relvo({ history = false, initialJobId, payment, buildLabel, signInFailed, unitAmount }: {
  history?: boolean;
  initialJobId?: string;
  payment?: "success" | "cancelled";
  buildLabel: string;
  signInFailed?: boolean;
  unitAmount: number | null;
}) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const [changingLanguage, startLanguageChange] = useTransition();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [jobId, setJobId] = useState(initialJobId);
  const [sample, setSample] = useState(false);
  const [files, setFiles] = useState<Entry[]>([]);
  const [instructions, setInstructions] = useState("");
  const [removeDebris, setRemoveDebris] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [uploaded, setUploaded] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<JobsResponse | null>(null);
  const [jobsError, setJobsError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const response = await fetchJobs();
      if (id === requestId.current) {
        setData(response);
        setJobsError("");
      }
    } catch (error) {
      if (id === requestId.current) setJobsError(error instanceof Error ? error.message : t("jobs.load.error"));
    }
  }, [t]);

  const job = data?.jobs.find((item) => item.jobId === jobId);
  const finished = job && isFinished(job);
  const waiting = jobId && (!data || (!job && jobId !== initialJobId) || (job && !finished && job.status !== "draft" && job.status !== "uploading"));
  const paymentPending = job?.checkout?.status === "pending" && payment === "success";
  const poll = Boolean(waiting || paymentPending || (history && data?.jobs.some((item) => !isFinished(item) && !["draft", "uploading"].includes(item.status))));
  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);
  useEffect(() => {
    if (!poll) return;
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => window.clearInterval(timer);
  }, [poll, refresh]);
  useEffect(() => {
    const previews = urls.current;
    return () => { previews.forEach((url) => URL.revokeObjectURL(url)); };
  }, []);

  const batch: Batch | null = sample ? exampleGallery(locale) : finished && job.completedPhotos > 0 ? {
    id: job.jobId,
    photos: job.photos.flatMap(({ photoId, originalUrl, previewUrl }, index) => originalUrl
      ? [{ id: photoId, before: originalUrl, after: previewUrl, name: t("photos.item.name", { index: index + 1 }) }] : []),
    freeAvailable: data?.freeAvailable ?? false,
    checkout: job.checkout,
  } : null;
  const hero = !history && !batch && (!jobId || Boolean(waiting));
  const visiblePanel = panel ?? (hero && waiting ? "wait" : null);

  function closePanel() {
    if (submitting) return;
    if (panel) setPanel(null);
    else router.push("/moje-zdjecia");
  }

  function clearFiles() {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
    setFiles([]);
    if (input.current) input.current.value = "";
  }

  function reset() {
    if (submitting) return;
    if (history || initialJobId || signInFailed) {
      router.push("/");
      return;
    }
    clearFiles();
    setInstructions("");
    setRemoveDebris(false);
    setSample(false);
    setJobId(undefined);
    setPanel(null);
    setError("");
    window.scrollTo(0, 0);
  }

  function add(incoming: File[]) {
    if (!incoming.length || submitting || !hero || jobId) return;
    const messages: string[] = [];
    const valid = incoming.filter((file) => file.size > 0 && ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase()));
    if (valid.length !== incoming.length) messages.push(t("upload.validation.fileType"));
    const sized = valid.filter((file) => file.size <= MAX_UPLOAD_SIZE_BYTES);
    if (sized.length !== valid.length) messages.push(t("upload.validation.fileSize", { size: MAX_UPLOAD_SIZE_MB }));
    const unique = sized.filter((file, index) => ![...files.map((entry) => entry.file), ...sized.slice(0, index)]
      .some((other) => other.name === file.name && other.size === file.size && other.lastModified === file.lastModified));
    if (unique.length !== sized.length) messages.push(t("upload.validation.duplicates"));
    const accepted = unique.slice(0, MAX_PHOTOS_PER_JOB - files.length);
    if (accepted.length < unique.length) messages.push(t("upload.validation.fileCount", { count: MAX_PHOTOS_PER_JOB }));
    const entries = accepted.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { file, url };
    });
    setFiles([...files, ...entries]);
    setError(messages.join(" "));
    setPanel("upload");
  }

  async function processPhotos() {
    if (submitting || !files.length) return;
    setSubmitting(true);
    setError("");
    setUploaded(0);
    setPanel("wait");
    let confirmed = 0;
    try {
      const id = await submitPhotos(files.map(({ file }) => file), instructions, removeDebris, (count) => {
        confirmed = count;
        setUploaded(count);
      });
      setJobId(id);
      clearFiles();
      setInstructions("");
      setRemoveDebris(false);
      setPanel(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : t("upload.submit.error"));
      if (confirmed === files.length) clearFiles();
      setPanel("upload");
    } finally {
      setSubmitting(false);
      void refresh();
    }
  }

  function drop(event: DragEvent) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDrag(false);
    add(Array.from(event.dataTransfer.files));
  }

  const nav = <>
    <button onClick={() => setPanel("how")}>{t(panelTitles.how)}</button>
    <button onClick={() => setPanel("pricing")}>{t(panelTitles.pricing)}</button>
    {(history || jobId || data?.jobs.length) ? <Link href="/moje-zdjecia">{t("history.navigation.label")}</Link> : null}
    <div className={s.login}>
      {data?.auth.signedIn ? <form method="post" action="/api/auth/logout"><button type="submit">{t("auth.signOut.action")}</button></form>
        : <button onClick={() => setPanel("login")}>{t(panelTitles.login)}</button>}
    </div>
  </>;
  const canOfferFree = data?.freeAvailable ?? true;
  const price = unitAmount === null ? null : formatPrice(unitAmount, locale);
  const openHistory = <Link className={s.secondary} href="/moje-zdjecia">{t("history.navigation.label")} <Icon name="right"/></Link>;

  return (
    <div className={s.app} lang={locale} data-home={hero}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        if (hero && !visiblePanel) setDrag(true);
      }}
      onDragLeave={event => { if (!event.relatedTarget) setDrag(false); }} onDrop={drop}>
      <input ref={input} hidden type="file" multiple accept={ALLOWED_IMAGE_TYPES.join(",")}
        aria-label={t("upload.input.label")} onChange={event => {
          add(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}/>
      <header className={s.header}>
        <button className={s.logo} aria-label={t("common.navigation.home")} onClick={reset}><AccentText text={t("common.brand.wordmark")}/></button>
        <div className={s.headerActions}>
          <nav className={s.nav}>{nav}</nav>
          <select className={s.language} aria-label={t("common.language.label")} value={locale} disabled={changingLanguage}
            onChange={(event) => {
              const value = event.currentTarget.value;
              startLanguageChange(() => changeLocale(value));
            }}>
            {Object.entries(languageNames).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
          </select>
          <button className={s.menu} aria-label={t("main.menu.title")} onClick={() => setPanel("menu")}><Icon name="menu"/></button>
        </div>
      </header>
      {batch && batch.photos.length > 0 ? <Gallery key={batch.id} batch={batch} reset={reset}
        refresh={refresh} unitAmount={unitAmount} payment={jobId === initialJobId ? payment : undefined}/> : history ?
        <History data={data} error={jobsError} refresh={refresh}/> : hero ?
        <main className={s.hero}>
          <Comparison hero before="/relvo/before.jpg" after="/relvo/after.jpg"/>
          <div className={s.intro}>
            <h1><AccentText text={t("main.banner.title")}/></h1>
            <h2>{t("main.banner.subtitle")}</h2>
            <p>{t("main.banner.description")}</p>
          </div>
          {signInFailed && <p role="alert" className={s.signInError}>{t("auth.signIn.error")}</p>}
          <button className={s.proof} onClick={() => setPanel("trueview")}>
            <Icon name="shield"/><span>{t("main.trueView.title")}<small>{t("main.trueView.badge")}</small></span>
          </button>
          <div className={s.dock}>
            <Icon name="photos"/>
            <div className={s.offer}>
              <h2>{canOfferFree ? t("main.offer.freeTitle") : t("main.offer.paidTitle")}</h2>
              <p>{price
                ? t(canOfferFree ? "main.offer.freeDescription" : "main.offer.paidDescription", { price })
                : t(canOfferFree ? "main.offer.freeDescriptionUnavailable" : "main.pricing.unavailable")}</p>
            </div>
            <button className={s.action} onClick={() => files.length ? setPanel("upload") : input.current?.click()}>
              <Icon name="plus"/>{files.length ? t("photos.selection.selected", { photos: photoCount(files.length, locale) }) : t("photos.actions.choose")}
            </button>
          </div>
        </main> : <main className={s.results}>
          <div className={s.resultsTitle}><h1><AccentText text={t("jobs.details.title")}/></h1></div>
          <section className={s.jobProgress}>
            <p role="status">{!job ? jobsError || t("jobs.details.notFound") : finished ? t("jobs.details.failed") : t("jobs.details.incompleteUpload")}</p>
            {openHistory}
          </section>
        </main>}
      <footer className={s.footer}>
        <span title={buildLabel}>{t("common.footer.copyright")}</span>
        {(["terms", "privacy", "cookies", "contact"] as const).map((id) =>
          <button key={id} onClick={() => setPanel(id)}>{t(panelTitles[id])}</button>)}
      </footer>
      {drag && <div className={s.dropZone}>{t("upload.dropZone.label", { count: MAX_PHOTOS_PER_JOB })}</div>}
      {visiblePanel && <Modal key={visiblePanel} title={t(panelTitles[visiblePanel])} close={closePanel} dismissible={!submitting}>
        {panel === "menu" && <nav className={s.menuList}>{nav}{!history && !jobId && !data?.jobs.length && <Link href="/moje-zdjecia">{t("history.navigation.label")}</Link>}</nav>}
        {panel === "how" && <>
          <ol>
            <li>{t("main.how.upload", { count: MAX_PHOTOS_PER_JOB })}</li>
            <li>{t("main.how.compare")}</li>
            <li>{t("main.how.select")}</li>
          </ol>
          <button className={s.textButton} onClick={() => setPanel("trueview")}><Icon name="shield"/> {t("main.how.trueView")}</button>
          {hero && <button className={s.action} onClick={() => { setSample(true); setPanel(null); }}>
            {t("main.how.example")} <Icon name="right"/>
          </button>}
        </>}
        {panel === "pricing" && <>
          <h3>{t("main.offer.freeTitle")}</h3>
          <p>{price ? t("main.pricing.description", { price }) : t("main.pricing.descriptionUnavailable")}</p>
          {unitAmount === null ? <p>{t("main.pricing.unavailable")}</p>
            : <p>{t("main.pricing.exampleTitle")}<br/>{t("main.pricing.example", { price: formatPrice(unitAmount, locale), total: formatPrice(2 * unitAmount, locale) })}</p>}
          <button className={s.action} onClick={() => setPanel(null)}>{t("main.pricing.dismiss")}</button>
        </>}
        {panel === "trueview" && <>
          <p>{t("main.trueView.changes")}</p>
          <p>{t("main.trueView.promise")}</p>
          <button className={s.action} onClick={() => setPanel(null)}>{t("photos.actions.back")}</button>
        </>}
        {panel === "upload" && <>
          <div className={s.uploadGrid}>
            {files.map(({ file, url }) => <div key={url}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={file.name}/>
              <button aria-label={t("upload.actions.removePhoto", { name: file.name })} onClick={() => {
                URL.revokeObjectURL(url); urls.current.delete(url);
                setFiles(files.filter((file) => file.url !== url)); setError("");
              }}><Icon name="close"/></button>
            </div>)}
          </div>
          <div className={s.row}>
            <b>{t("common.progress.fraction", { current: files.length, total: MAX_PHOTOS_PER_JOB })}</b>
            {files.length < MAX_PHOTOS_PER_JOB && <button className={s.textButton} onClick={() => input.current?.click()}><Icon name="plus"/> {t("upload.dialog.title")}</button>}
          </div>
          {error && <p role="alert">{error}</p>}
          <details className={s.options}>
            <summary>{t("upload.options.title")}</summary>
            <label><input type="checkbox" checked={removeDebris} onChange={(event) => setRemoveDebris(event.target.checked)}/> {t("upload.options.removeDebris")}</label>
            <label><input type="checkbox" disabled/> {t("upload.options.adjustColors")}</label>
            <label><input type="checkbox" disabled/> {t("upload.options.fixPerspective")}</label>
            <textarea maxLength={1000} rows={3} aria-label={t("upload.options.instructionsLabel")} placeholder={t("upload.options.instructionsPlaceholder")}
              value={instructions} onChange={(event) => setInstructions(event.target.value)}/>
          </details>
          <p className={s.hint}>{t("upload.options.hint")}</p>
          <button className={s.action} disabled={!files.length} onClick={() => void processPhotos()}>{t("upload.actions.process")} <Icon name="right"/></button>
        </>}
        {visiblePanel === "wait" && (submitting ? <>
          <div className={s.processingProgress}>
            <progress aria-label={t("processing.progress.uploadLabel")} max={files.length || 1} value={uploaded}/>
          </div>
          <p role="status">{t("processing.progress.uploaded", { uploaded, total: files.length })}</p>
        </> : <>
          <div className={s.processingProgress}>
            <progress aria-label={t("processing.progress.editLabel")} max={job?.totalPhotos || 1} value={(job?.completedPhotos ?? 0) + (job?.failedPhotos ?? 0)}/>
          </div>
          <p role="status">{job ? t("processing.progress.completed", { completed: job.completedPhotos, total: job.totalPhotos }) : t("processing.status.loading")}</p>
          {jobsError && <p role="alert">{jobsError}</p>}
          <Link className={s.secondary} href="/moje-zdjecia">{t("processing.actions.viewLater")}</Link>
        </>)}
        {panel === "login" && <>
          {data?.auth.enabled ? <a className={s.action} href="/api/auth/login">{t("auth.signIn.google")}</a>
            : <p>{t("auth.signIn.unavailable")}</p>}
          {openHistory}
        </>}
        {panel === "contact" && <p>{t("legal.contact.description")}</p>}
        {panel === "terms" && <p>{t("legal.terms.description")}</p>}
        {panel === "privacy" && <p>{t("legal.privacy.description")}</p>}
        {panel === "cookies" && <p>{t("legal.cookies.description")}</p>}
      </Modal>}
    </div>
  );
}
