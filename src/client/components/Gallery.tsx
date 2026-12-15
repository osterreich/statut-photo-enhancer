import { useEffect, useRef, useState } from "react";
import type { Batch } from "@/client/types/gallery";
import { calculate, formatPrice, photoCount, toggle } from "@/client/helpers/gallery";
import { Icon } from "./Icon";
import Comparison from "./Comparison";
import Modal from "./Modal";
import { checkoutPhotos } from "@/client/services/jobs-api";
import { downloadExamplePhotos, downloadOrder } from "@/client/services/photo-downloads";
import s from "./Relvo.module.css";

export default function Gallery({ batch, reset, refresh, payment, unitAmount }: {
  batch: Batch;
  reset: () => void;
  refresh: () => Promise<void>;
  payment?: "success" | "cancelled";
  unitAmount: number | null;
}) {
  const { photos, checkout } = batch;
  const example = batch.id === "examples";
  const single = photos.length === 1;
  const [selection, setSelection] = useState(() => single ? [photos[0].id] : []);
  const [focusedId, setFocusedId] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);

  const ids = checkout ? photos.map(({ id }) => id) : selection;
  const { total: selectionTotal, charged, freeId } = calculate(checkout ? [] : ids, batch, unitAmount);
  const total = checkout ? Math.round(checkout.total * 100) : selectionTotal;
  const price = unitAmount === null ? null : formatPrice(unitAmount);
  const formattedTotal = total === null ? "Cena niedostępna" : formatPrice(total);
  const index = photos.findIndex((photo) => photo.id === focusedId);
  const focused = photos[index];
  const paid = checkout?.status === "paid";
  const pending = checkout?.status === "pending";
  const needsPayment = checkout && !paid;
  const waitingForPayment = pending && payment === "success";

  async function submit() {
    if (task.current || !ids.length || total === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    task.current = controller;
    setBusy(true);
    setConfirm(false);
    setMessage("");
    try {
      if (example) {
        await downloadExamplePhotos(photos.filter((photo) => ids.includes(photo.id)), signal);
        setMessage("Pobieranie wersji demonstracyjnej. Nie pobrano opłaty.");
      } else {
        const url = paid ? null : await checkoutPhotos(batch.id, signal, checkout ? undefined : { photoIds: ids, total });
        if (url) {
          window.location.assign(url);
          return;
        }
        await downloadOrder(batch.id, signal);
        setMessage("Rozpoczęto pobieranie.");
      }
    } catch (error) {
      if (!signal.aborted) setMessage(error instanceof Error ? error.message : "Nie udało się dokończyć zamówienia.");
    } finally {
      if (!signal.aborted && !example) await refresh();
      task.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const orderButton = <button className={s.action} disabled={!ids.length || busy || waitingForPayment || total === null}
    onClick={() => !checkout && (!example || total) ? setConfirm(true) : void submit()}>
    {busy ? "Proszę czekać…" : !ids.length ? "Wybierz zdjęcia" : needsPayment
      ? <>{waitingForPayment ? "Potwierdzamy płatność…" : pending ? "Dokończ płatność" : "Ponów płatność"} <Icon name="right"/></>
      : total === null ? "Cena niedostępna" : !paid && total ? <>Przejdź do płatności <Icon name="right"/></>
      : <><Icon name="download"/> {!paid && freeId ? "Pobierz za darmo" : "Pobierz ZIP"}</>}
  </button>;

  function select(id: string) {
    setMessage("");
    setSelection((current) => toggle(current, id));
  }

  return (
    <main className={s.results}>
      <div className={s.resultsTitle}>
        <div>
          <h1>{single ? <>Zdjęcie gotowe<em>!</em></> : paid ? <>Zdjęcia są gotowe<em>!</em></> : needsPayment ? <>Wybrane zdjęcia<em>.</em></> : <>Które zdjęcia chcesz pobrać<em>?</em></>}</h1>
          <p>{single ? "Przesuń suwak, aby porównać efekt." : paid ? "Zdjęcia z zamówienia możesz pobrać ponownie." : needsPayment ? "Wybór jest potwierdzony. Dokończ płatność za ten zestaw." :
            "Kliknij zdjęcie, żeby zobaczyć porównanie. Zaznacz wybrane kadry."}</p>
        </div>
        {!single && <button className={s.secondary} disabled={busy} onClick={reset}><Icon name="plus"/> Nowe zdjęcia</button>}
      </div>
      {example && <p className={s.hint}>Przykładowa galeria · Bez opłat</p>}
      {single ? (
        <div className={s.single}>
          <Comparison {...photos[0]} title={photos[0].name} />
          <div className={s.singleOrder}>
            <div className={s.row}><strong>{paid ? "Gotowe do pobrania" : freeId ? "Pierwsze zdjęcie" : "Jedno zdjęcie"}</strong>
              {!paid && <b>{formattedTotal}</b>}
            </div>
            {orderButton}
            <button className={s.more} onClick={reset} disabled={busy}><Icon name="plus"/> Dodaj kolejne zdjęcia</button>
          </div>
        </div>
      ) : <>
        <div className={s.grid}>
          {photos.map((photo) => {
            const checked = ids.includes(photo.id);
            const label = freeId === photo.id ? "Gratis" : !ids.length && batch.freeAvailable ? "Do wyboru" : price;
            return (
              <article key={photo.id} className={s.tile} data-checked={!checkout && checked}>
                <button className={s.photoBtn} onClick={() => setFocusedId(photo.id)} aria-label={"Porównaj " + photo.name}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.after} alt={photo.name}/>
                  {!checkout && label && <span className={s.price}>{label}</span>}
                  <span className={s.expand}><Icon name="expand"/></span>
                </button>
                {!checkout && <button className={s.tick} role="checkbox" aria-checked={checked}
                  aria-label={"Wybierz " + photo.name} disabled={busy} onClick={() => select(photo.id)}>
                  {checked && <Icon name="check"/>}
                </button>}
              </article>
            );
          })}
        </div>
        <div className={s.summary}>
          <div aria-live="polite">
            <h2>{paid ? photoCount(ids.length) + " do pobrania" : ids.length ? "Wybrano " + photoCount(ids.length) : batch.freeAvailable ? "Wybierz jedno zdjęcie gratis" : "Wybierz zdjęcia"}</h2>
            {!checkout && total !== null && <p>{!ids.length ? "Płacisz tylko za wybrane zdjęcia." :
              (freeId ? "1 gratis" : "") + (freeId && charged ? " + " : "") + (charged ? charged + " × " + price : "")}</p>}
          </div>
          {!paid && <strong>{total === null ? formattedTotal : `Razem ${formattedTotal}`}</strong>}
          {orderButton}
        </div>
      </>}
      {message && <p role="status" className={s.hint}>{message}</p>}
      {focused && <Modal large title={focused.name} close={() => setFocusedId(undefined)}>
        <Comparison key={focused.id} {...focused} title={focused.name}/>
        <div className={s.controls}>
          <button className={s.round} aria-label="Poprzednie" onClick={() => setFocusedId(photos[(index + photos.length - 1) % photos.length].id)}><Icon name="prev"/></button>
          <button disabled={busy} className={s.action} onClick={() => {
            if (!checkout) select(focused.id);
            setFocusedId(undefined);
          }}>
            {checkout ? "Wróć do zdjęć" : ids.includes(focused.id) ? "Odznacz zdjęcie" : "Wybierz zdjęcie"}
          </button>
          <button className={s.round} aria-label="Następne" onClick={() => setFocusedId(photos[(index + 1) % photos.length].id)}><Icon name="next"/></button>
        </div>
      </Modal>}
      {confirm && !checkout && total !== null && <Modal title={example ? "Podgląd zamówienia" : "Potwierdź wybór"} close={() => setConfirm(false)}>
        <p>{photoCount(ids.length)}{freeId && " · 1 gratis"}{charged > 0 && ` · ${charged} × ${price}`}</p>
        <h2>Razem {formattedTotal}</h2>
        <p>{example ? "To demonstracja. Możesz pobrać przykład bez płacenia." : "Po potwierdzeniu usuniemy pozostałe zdjęcia. Wybór będzie ostateczny."}</p>
        <button className={s.action} onClick={() => void submit()}>{example ? "Pobierz przykład" : total ? "Potwierdź i przejdź do płatności" : "Potwierdź i pobierz"}</button>
      </Modal>}
    </main>
  );
}
