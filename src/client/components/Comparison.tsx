import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocale } from "./LocaleProvider";
import s from "./Relvo.module.css";
import { Icon } from "./Icon";

type Props = {
  before: string;
  after: string;
  hero?: boolean;
  title?: string;
};

export default function Comparison({ before, after, hero = false, title }: Props) {
  const { t } = useLocale();
  const imageTitle = title ?? t("comparison.image.defaultTitle");
  const initialSplit = hero ? 53 : 45;
  const [split, setSplit] = useState(initialSplit);
  const [failed, setFailed] = useState(false);
  const currentSplit = useRef(initialSplit);
  const frame = useRef(0);
  const cursorFrame = useRef<number | null>(null);
  const manual = useRef(false);
  const original = useRef<HTMLImageElement>(null);
  const edited = useRef<HTMLImageElement>(null);
  const range = useRef<HTMLInputElement>(null);

  function updateSplit(value: number) {
    currentSplit.current = value;
    setSplit(value);
  }

  function stopFollowing() {
    if (cursorFrame.current === null) return;
    cancelAnimationFrame(cursorFrame.current);
    cursorFrame.current = null;
  }

  function stopIntro() {
    manual.current = true;
    cancelAnimationFrame(frame.current);
  }

  function takeControl() {
    stopIntro();
    stopFollowing();
  }

  useEffect(() => {
    const input = range.current;
    if (failed || !input) return;
    const motion = hero ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    let target = currentSplit.current;
    let previousTime = 0;

    function followCursor(now: number) {
      const elapsed = Math.max(0, now - previousTime);
      const ease = 1 - Math.exp(-elapsed / 100);
      const next = currentSplit.current + (target - currentSplit.current) * ease;
      if (motion?.matches || Math.abs(target - next) < 0.08) {
        updateSplit(target);
        cursorFrame.current = null;
        return;
      }
      updateSplit(next);
      previousTime = now;
      cursorFrame.current = requestAnimationFrame(followCursor);
    }

    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.buttons !== 0) return;
      if (hero && !manual.current) stopIntro();
      const { left, width } = input.getBoundingClientRect();
      target = Math.max(0, Math.min(100, (100 * (event.clientX - left)) / width));
      if (!motion || motion.matches) {
        updateSplit(target);
      } else if (cursorFrame.current === null) {
        previousTime = performance.now();
        cursorFrame.current = requestAnimationFrame(followCursor);
      }
    };

    if (hero) {
      const options = { capture: true };
      window.addEventListener("pointermove", move, options);
      return () => {
        window.removeEventListener("pointermove", move, options);
        stopFollowing();
      };
    }
    input.addEventListener("pointermove", move);
    return () => input.removeEventListener("pointermove", move);
  }, [hero, failed]);

  useEffect(() => {
    if (!hero || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let active = true;
    const steps = [53, 78, 20, 53];
    async function start() {
      try {
        await Promise.all([original.current?.decode(), edited.current?.decode()]);
      } catch {
        return;
      }
      if (!active || manual.current) return;
      const startTime = performance.now() + 450;
      function animate(now: number) {
        if (!active || manual.current) return;
        const t = Math.max(0, (now - startTime) / 1150);
        const i = Math.floor(t);
        if (i >= steps.length - 1) {
          updateSplit(53);
          return;
        }
        const ease = (1 - Math.cos((t - i) * Math.PI)) / 2;
        updateSplit(steps[i] + (steps[i + 1] - steps[i]) * ease);
        frame.current = requestAnimationFrame(animate);
      }
      frame.current = requestAnimationFrame(animate);
    }
    void start();
    return () => {
      active = false;
      cancelAnimationFrame(frame.current);
    };
  }, [hero, before, after]);

  const position = { "--split": split + "%" } as CSSProperties;
  return (
    <div className={hero ? s.scene : s.compare} style={position}>
      {/* Blob URLs and signed image URLs should bypass the Next.js image proxy. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={original} src={before} alt={t("comparison.image.before", { title: imageTitle })} onError={() => setFailed(true)} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={edited} src={after} alt={t("comparison.image.after", { title: imageTitle })} onError={() => setFailed(true)} />
      {failed ? <span className={s.mediaError}>{t("comparison.image.error")}</span> : <>
        <div className={s.line} aria-hidden="true">
          <div className={s.handle}>
            <span className={s.after} data-hidden={split <= 22}>{t("comparison.slider.after")}</span>
            <Icon name="slide" />
            <span className={s.before} data-hidden={split >= 78}>{t("comparison.slider.before")}</span>
          </div>
        </div>
        <input ref={range} type="range" min="0" max="100" step="1" value={Math.round(split)}
          aria-label={t("comparison.slider.label")}
          aria-valuetext={t("comparison.slider.value", { percent: 100 - Math.round(split) })}
          onPointerDown={takeControl} onFocus={takeControl}
          onChange={event => { takeControl(); updateSplit(Number(event.target.value)); }} />
      </>}
    </div>
  );
}
