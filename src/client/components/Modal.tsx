import { useEffect, useRef, type ReactNode } from "react";
import { useLocale } from "./LocaleProvider";
import s from "./Relvo.module.css";
import { Icon } from "./Icon";

export default function Modal({ title, children, close, large = false, dismissible = true }: {
  title: string; children: ReactNode; close: () => void; large?: boolean; dismissible?: boolean;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => { element.close(); document.body.style.overflow = old; };
  }, []);
  return (
    <dialog className={s.modal} data-large={large} ref={dialog} aria-label={title}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === dialog.current) close(); }}>
      <div className={s.inside}>
        <div className={s.modalTitle}>
          <h2>{title}</h2>
          {dismissible && <button type="button" className={s.round} onClick={close} aria-label={t("common.dialog.close")}><Icon name="close"/></button>}
        </div>
        {children}
      </div>
    </dialog>
  );
}
