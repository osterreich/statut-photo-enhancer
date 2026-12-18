import { useEffect, useRef, useState } from "react";
import { useLocale } from "./LocaleProvider";
import type { Batch } from "@/client/types/gallery";
import { calculate, formatPrice, photoCount, toggle } from "@/client/helpers/gallery";
import AccentText from "./AccentText";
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
  const { locale, t } = useLocale();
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
  const price = unitAmount === null ? null : formatPrice(unitAmount, locale);
  const freePrice = freeId ? t("gallery.summary.free") : "";
  const chargedPrice = price && charged ? t("gallery.summary.charged", { count: charged, price }) : "";
  const breakdown = freePrice && chargedPrice
    ? t("gallery.summary.mixed", { freePrice, chargedPrice })
    : freePrice || chargedPrice;
  const formattedTotal = total === null ? t("gallery.price.unavailable") : formatPrice(total, locale);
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
        setMessage(t("gallery.download.exampleStarted"));
      } else {
        const url = paid ? null : await checkoutPhotos(batch.id, signal, checkout ? undefined : { photoIds: ids, total });
        if (url) {
          window.location.assign(url);
          return;
        }
        await downloadOrder(batch.id, signal);
        setMessage(t("gallery.download.started"));
      }
    } catch (error) {
      if (!signal.aborted) setMessage(error instanceof Error ? error.message : t("gallery.order.error"));
    } finally {
      if (!signal.aborted && !example) await refresh();
      task.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const orderButton = <button className={s.action} disabled={!ids.length || busy || waitingForPayment || total === null}
    onClick={() => !checkout && (!example || total) ? setConfirm(true) : void submit()}>
    {busy ? t("gallery.order.busy") : !ids.length ? t("photos.actions.choose") : needsPayment
      ? <>{waitingForPayment ? t("gallery.payment.confirming") : pending ? t("gallery.payment.resume") : t("gallery.payment.retry")} <Icon name="right"/></>
      : total === null ? t("gallery.price.unavailable") : !paid && total ? <>{t("gallery.payment.open")} <Icon name="right"/></>
      : <><Icon name="download"/> {!paid && freeId ? t("gallery.download.free") : t("gallery.download.zip")}</>}
  </button>;

  function select(id: string) {
    setMessage("");
    setSelection((current) => toggle(current, id));
  }

  return (
    <main className={s.results}>
      <div className={s.resultsTitle}>
        <div>
          <h1><AccentText text={t(single ? "gallery.title.single" : paid ? "gallery.title.paid" : needsPayment ? "gallery.title.pending" : "gallery.title.select")}/></h1>
          <p>{single ? t("gallery.description.single") : paid ? t("gallery.description.paid") : needsPayment ? t("gallery.description.pending") :
            t("gallery.description.select")}</p>
        </div>
        {!single && <button className={s.secondary} disabled={busy} onClick={reset}><Icon name="plus"/> {t("photos.actions.new")}</button>}
      </div>
      {example && <p className={s.hint}>{t("gallery.example.hint")}</p>}
      {single ? (
        <div className={s.single}>
          <Comparison {...photos[0]} title={photos[0].name} />
          <div className={s.singleOrder}>
            <div className={s.row}><strong>{paid ? t("gallery.single.ready") : freeId ? t("gallery.single.firstPhoto") : t("gallery.single.onePhoto")}</strong>
              {!paid && <b>{formattedTotal}</b>}
            </div>
            {orderButton}
            <button className={s.more} onClick={reset} disabled={busy}><Icon name="plus"/> {t("gallery.actions.addMore")}</button>
          </div>
        </div>
      ) : <>
        <div className={s.grid}>
          {photos.map((photo) => {
            const checked = ids.includes(photo.id);
            const label = freeId === photo.id ? t("gallery.tile.free") : !ids.length && batch.freeAvailable ? t("gallery.tile.available") : price;
            return (
              <article key={photo.id} className={s.tile} data-checked={!checkout && checked}>
                <button className={s.photoBtn} onClick={() => setFocusedId(photo.id)} aria-label={t("gallery.tile.compare", { name: photo.name })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.after} alt={photo.name}/>
                  {!checkout && label && <span className={s.price}>{label}</span>}
                  <span className={s.expand}><Icon name="expand"/></span>
                </button>
                {!checkout && <button className={s.tick} role="checkbox" aria-checked={checked}
                  aria-label={t("gallery.tile.select", { name: photo.name })} disabled={busy} onClick={() => select(photo.id)}>
                  {checked && <Icon name="check"/>}
                </button>}
              </article>
            );
          })}
        </div>
        <div className={s.summary}>
          <div aria-live="polite">
            <h2>{paid ? t("gallery.summary.downloadable", { photos: photoCount(ids.length, locale) }) : ids.length ? t("photos.selection.selected", { photos: photoCount(ids.length, locale) }) : batch.freeAvailable ? t("gallery.summary.selectFree") : t("photos.actions.choose")}</h2>
            {!checkout && total !== null && <p>{ids.length ? breakdown : t("gallery.summary.selectedOnly")}</p>}
          </div>
          {!paid && <strong>{total === null ? formattedTotal : t("gallery.summary.total", { total: formattedTotal })}</strong>}
          {orderButton}
        </div>
      </>}
      {message && <p role="status" className={s.hint}>{message}</p>}
      {focused && <Modal large title={focused.name} close={() => setFocusedId(undefined)}>
        <Comparison key={focused.id} {...focused} title={focused.name}/>
        <div className={s.controls}>
          <button className={s.round} aria-label={t("gallery.preview.previous")} onClick={() => setFocusedId(photos[(index + photos.length - 1) % photos.length].id)}><Icon name="prev"/></button>
          <button disabled={busy} className={s.action} onClick={() => {
            if (!checkout) select(focused.id);
            setFocusedId(undefined);
          }}>
            {checkout ? t("photos.actions.back") : ids.includes(focused.id) ? t("gallery.preview.deselect") : t("gallery.preview.select")}
          </button>
          <button className={s.round} aria-label={t("gallery.preview.next")} onClick={() => setFocusedId(photos[(index + 1) % photos.length].id)}><Icon name="next"/></button>
        </div>
      </Modal>}
      {confirm && !checkout && total !== null && <Modal title={example ? t("gallery.confirm.exampleTitle") : t("gallery.confirm.title")} close={() => setConfirm(false)}>
        <p>
          {photoCount(ids.length, locale)}
          {freePrice && t("gallery.confirm.breakdownItem", { item: freePrice })}
          {chargedPrice && t("gallery.confirm.breakdownItem", { item: chargedPrice })}
        </p>
        <h2>{t("gallery.summary.total", { total: formattedTotal })}</h2>
        {example ? <p>{t("gallery.confirm.exampleDescription")}</p> :
          ids.length < photos.length && <p>{t("gallery.confirm.description")}</p>}
        <button className={s.action} onClick={() => void submit()}>{example ? t("gallery.confirm.downloadExample") : total ? t("gallery.confirm.pay") : t("gallery.confirm.download")}</button>
      </Modal>}
    </main>
  );
}
