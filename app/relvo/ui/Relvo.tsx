"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { ALLOWED_IMAGE_TYPES, MAX_UPLOAD_SIZE_BYTES, MAX_UPLOAD_SIZE_MB } from "@/lib/upload-constants";
import Comparison from "./Comparison";
import Gallery from "./Gallery";
import History from "./History";
import { Icon } from "./Icon";
import Modal from "./Modal";
import { exampleGallery } from "../example-gallery";
import { fetchJobs, isFinished, submitPhotos, type JobsResponse } from "../jobs";
import { formatPrice, MAX_FILES, photoCount, type Batch } from "../model";
import s from "./Relvo.module.css";

const titles = {
  how: "Jak to działa?", pricing: "Cennik", menu: "Menu", login: "Zaloguj się",
  terms: "Regulamin", privacy: "Polityka prywatności", cookies: "Ustawienia cookies",
  contact: "Kontakt", upload: "Dodaj zdjęcia", trueview: "TrueView", wait: "Przygotowujemy zdjęcia",
};

type Panel = keyof typeof titles;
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
  const [panel, setPanel] = useState<Panel | null>(null);
  const [jobId, setJobId] = useState(initialJobId);
  const [sample, setSample] = useState<Batch | null>(null);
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
      if (id === requestId.current) setJobsError(error instanceof Error ? error.message : "Nie udało się wczytać zdjęć.");
    }
  }, []);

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

  const batch: Batch | null = sample ?? (finished && job.completedPhotos > 0 ? {
    id: job.jobId,
    photos: job.photos.flatMap(({ photoId, originalUrl, previewUrl }, index) => originalUrl
      ? [{ id: photoId, before: originalUrl, after: previewUrl, name: `Zdjęcie ${index + 1}` }] : []),
    freeBeta: data?.freeBeta,
    freeAvailable: data?.freeAvailable ?? false,
    checkout: job.checkout,
  } : null);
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
    setSample(null);
    setJobId(undefined);
    setPanel(null);
    setError("");
    window.scrollTo(0, 0);
  }

  function add(incoming: File[]) {
    if (!incoming.length || submitting || !hero || jobId) return;
    const messages: string[] = [];
    const valid = incoming.filter((file) => file.size > 0 && ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase()));
    if (valid.length !== incoming.length) messages.push("Obsługujemy pliki JPG, PNG i WebP.");
    const sized = valid.filter((file) => file.size <= MAX_UPLOAD_SIZE_BYTES);
    if (sized.length !== valid.length) messages.push(`Maksymalny rozmiar zdjęcia to ${MAX_UPLOAD_SIZE_MB} MB.`);
    const unique = sized.filter((file, index) => ![...files.map((entry) => entry.file), ...sized.slice(0, index)]
      .some((other) => other.name === file.name && other.size === file.size && other.lastModified === file.lastModified));
    if (unique.length !== sized.length) messages.push("Pominięto duplikaty.");
    const accepted = unique.slice(0, MAX_FILES - files.length);
    if (accepted.length < unique.length) messages.push(`Możesz dodać do ${MAX_FILES} zdjęć naraz.`);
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
      setError(error instanceof Error ? error.message : "Nie udało się przygotować zdjęć.");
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
    <button onClick={() => setPanel("how")}>{titles.how}</button>
    <button onClick={() => setPanel("pricing")}>{titles.pricing}</button>
    {(history || jobId || data?.jobs.length) ? <Link href="/moje-zdjecia">Moje zdjęcia</Link> : null}
    <div className={s.login}>
      {data?.auth.signedIn ? <form method="post" action="/api/auth/logout"><button type="submit">Wyloguj się</button></form>
        : <button onClick={() => setPanel("login")}>{titles.login}</button>}
    </div>
  </>;
  const canOfferFree = data?.freeBeta || (data?.freeAvailable ?? true);
  const price = unitAmount === null ? null : formatPrice(unitAmount);
  const openHistory = <Link className={s.secondary} href="/moje-zdjecia">Moje zdjęcia <Icon name="right"/></Link>;

  return (
    <div className={s.app} data-home={hero}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        if (hero && !visiblePanel) setDrag(true);
      }}
      onDragLeave={event => { if (!event.relatedTarget) setDrag(false); }} onDrop={drop}>
      <input ref={input} hidden type="file" multiple accept={ALLOWED_IMAGE_TYPES.join(",")}
        aria-label="Pliki zdjęć" onChange={event => {
          add(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}/>
      <header className={s.header}>
        <button className={s.logo} aria-label="Relvo — strona główna" onClick={reset}>relvo<em>.</em></button>
        <nav className={s.nav}>{nav}</nav>
        <button className={s.menu} aria-label="Menu" onClick={() => setPanel("menu")}><Icon name="menu"/></button>
      </header>
      {batch && batch.photos.length > 0 ? <Gallery key={batch.id} batch={batch} reset={reset}
        refresh={refresh} unitAmount={unitAmount} payment={jobId === initialJobId ? payment : undefined}/> : history ?
        <History data={data} error={jobsError} refresh={refresh}/> : hero ?
        <main className={s.hero}>
          <Comparison hero before="/relvo/before.jpg" after="/relvo/after.jpg"/>
          <div className={s.intro}>
            <h1>Lepsze zdjęcia.<br/>Ta sama<br/>nieruchomość<em>.</em></h1>
            <h2>Masz już zdjęcia? To wystarczy.</h2>
            <p>Usuniemy bałagan, poprawimy światło,<br/> kolory i perspektywę.</p>
          </div>
          {signInFailed && <p role="alert" className={s.signInError}>Nie udało się zalogować przez Google. Spróbuj ponownie.</p>}
          <button className={s.proof} onClick={() => setPanel("trueview")}>
            <Icon name="shield"/><span>TrueView<small>Stan wykończenia bez zmian</small></span>
          </button>
          <div className={s.dock}>
            <Icon name="photos"/>
            <div className={s.offer}>
              <h2>{canOfferFree ? "Pierwsze zdjęcie gratis" : "Wybierz najlepsze kadry"}</h2>
              <p>{canOfferFree ? "Bez rejestracji. " : ""}{price
                ? <>{price} za każde {canOfferFree && "kolejne "}wybrane zdjęcie.</>
                : "Cena jest chwilowo niedostępna."}</p>
            </div>
            <button className={s.action} onClick={() => files.length ? setPanel("upload") : input.current?.click()}>
              <Icon name="plus"/>{files.length ? "Wybrano " + photoCount(files.length) : "Wybierz zdjęcia"}
            </button>
          </div>
        </main> : <main className={s.results}>
          <div className={s.resultsTitle}><h1>Zdjęcia<em>.</em></h1></div>
          <section className={s.jobProgress}>
            <p role="status">{!job ? jobsError || "Nie znaleziono zadania." : finished ? "Nie udało się przygotować zdjęć z tego zadania." : "Przesyłanie zdjęć do tego zadania nie zostało zakończone."}</p>
            {openHistory}
          </section>
        </main>}
      <footer className={s.footer}>
        <span title={buildLabel}>© 2026 Relvo</span>
        {(["terms", "privacy", "cookies", "contact"] as const).map((id) =>
          <button key={id} onClick={() => setPanel(id)}>{titles[id]}</button>)}
      </footer>
      {drag && <div className={s.dropZone}>Upuść do {MAX_FILES} zdjęć</div>}
      {visiblePanel && <Modal key={visiblePanel} title={titles[visiblePanel]} close={closePanel} dismissible={!submitting}>
        {panel === "menu" && <nav className={s.menuList}>{nav}{!history && !jobId && !data?.jobs.length && <Link href="/moje-zdjecia">Moje zdjęcia</Link>}</nav>}
        {panel === "how" && <>
          <ol>
            <li>Wybierz od 1 do 10 zdjęć z telefonu lub komputera.</li>
            <li>Przesuń suwak, żeby porównać efekt z oryginałem.</li>
            <li>Zaznacz tylko te zdjęcia, które chcesz pobrać.</li>
          </ol>
          <button className={s.textButton} onClick={() => setPanel("trueview")}><Icon name="shield"/> Jak działa TrueView?</button>
          {hero && <button className={s.action} onClick={() => { setSample(exampleGallery()); setPanel(null); }}>
            Zobacz przykładową galerię <Icon name="right"/>
          </button>}
        </>}
        {panel === "pricing" && <>
          <h3>Pierwsze zdjęcie gratis</h3>
          <p>Przy pierwszym zamówieniu sam wybierasz bezpłatne zdjęcie. {price && <>Każde kolejne kosztuje {price}. </>}Bez abonamentu.</p>
          {unitAmount === null ? <p>Cena jest chwilowo niedostępna.</p>
            : <p>Przykład dla nowego użytkownika<br/>3 wybrane zdjęcia = 1 gratis + 2 × {price} = {formatPrice(2 * unitAmount)}.</p>}
          <button className={s.action} onClick={() => setPanel(null)}>Rozumiem</button>
        </>}
        {panel === "trueview" && <>
          <p>Poprawiamy światło, kolor i perspektywę. Usuwamy luźne przedmioty i odpady po remoncie.</p>
          <p>Naszą zasadą jest zachowanie układu pomieszczeń, materiałów, widocznych usterek i etapu prac. Przed publikacją porównaj efekt z oryginałem.</p>
          <button className={s.action} onClick={() => setPanel(null)}>Wróć do zdjęć</button>
        </>}
        {panel === "upload" && <>
          <div className={s.uploadGrid}>
            {files.map(({ file, url }) => <div key={url}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={file.name}/>
              <button aria-label={"Usuń " + file.name} onClick={() => {
                URL.revokeObjectURL(url); urls.current.delete(url);
                setFiles(files.filter((file) => file.url !== url)); setError("");
              }}><Icon name="close"/></button>
            </div>)}
          </div>
          <div className={s.row}>
            <b>{files.length} / {MAX_FILES}</b>
            {files.length < MAX_FILES && <button className={s.textButton} onClick={() => input.current?.click()}><Icon name="plus"/> Dodaj zdjęcia</button>}
          </div>
          {error && <p role="alert">{error}</p>}
          <details className={s.options}>
            <summary>Opcje i dodatkowe wskazówki</summary>
            <label><input type="checkbox" checked={removeDebris} onChange={(event) => setRemoveDebris(event.target.checked)}/> Usuń bałagan i odpady</label>
            <label><input type="checkbox" disabled/> Popraw światło i kolory (wkrótce)</label>
            <label><input type="checkbox" disabled/> Wyprostuj perspektywę (wkrótce)</label>
            <textarea maxLength={1000} rows={3} aria-label="Dodatkowe wskazówki" placeholder="Np. zostaw meble na tarasie"
              value={instructions} onChange={(event) => setInstructions(event.target.value)}/>
          </details>
          <p className={s.hint}>Oryginały pozostaną bez zmian. Wybierzesz zdjęcia po obejrzeniu podglądów.</p>
          {data?.quota && <p className={s.hint}>Pozostało dziś {data.quota.remaining} z {data.quota.limit} zdjęć.</p>}
          <button className={s.action} disabled={!files.length} onClick={() => void processPhotos()}>Przygotuj zdjęcia <Icon name="right"/></button>
        </>}
        {visiblePanel === "wait" && (submitting ? <>
          <progress aria-label="Postęp przesyłania" max={files.length || 1} value={uploaded}/>
          <p role="status">Przesłane zdjęcia: {uploaded} z {files.length}</p>
        </> : <>
          <progress aria-label="Postęp obróbki" max={job?.totalPhotos || 1} value={(job?.completedPhotos ?? 0) + (job?.failedPhotos ?? 0)}/>
          <p role="status">{job ? `Gotowe zdjęcia: ${job.completedPhotos} z ${job.totalPhotos}` : "Wczytujemy zadanie…"}</p>
          {jobsError && <p role="alert">{jobsError}</p>}
          <Link className={s.secondary} href="/moje-zdjecia">Zobacz później</Link>
        </>)}
        {panel === "login" && <>
          {data?.auth.enabled ? <a className={s.action} href="/api/auth/login">Kontynuuj z Google</a>
            : <p>Logowanie jest niedostępne w tej wersji. Możesz wypróbować Relvo bez konta.</p>}
          {openHistory}
        </>}
        {panel === "contact" && <p>W tej wersji demonstracyjnej kontakt z obsługą jest wyłączony.</p>}
        {panel === "terms" && <p>Podgląd interfejsu. Przed uruchomieniem sprzedaży pojawi się tu regulamin usługi.</p>}
        {panel === "privacy" && <p>Polityka prywatności jest niedostępna.</p>}
        {panel === "cookies" && <p>Ustawienia są niedostępne.</p>}
      </Modal>}
    </div>
  );
}
