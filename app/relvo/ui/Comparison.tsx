import { useEffect, useRef, useState, type CSSProperties } from "react";
import s from "./Relvo.module.css";
import { Icon } from "./Icon";

type Props = {
  before: string;
  after: string;
  hero?: boolean;
  title?: string;
};

export default function Comparison({ before, after, hero = false, title = "Wnętrze" }: Props) {
  const [split, setSplit] = useState(hero ? 53 : 45);
  const [failed, setFailed] = useState(false);
  const frame = useRef(0);
  const manual = useRef(false);
  const original = useRef<HTMLImageElement>(null);
  const edited = useRef<HTMLImageElement>(null);

  function stop() {
    manual.current = true;
    cancelAnimationFrame(frame.current);
  }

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
          setSplit(53);
          return;
        }
        const ease = (1 - Math.cos((t - i) * Math.PI)) / 2;
        setSplit(steps[i] + (steps[i + 1] - steps[i]) * ease);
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
      <img ref={edited} src={after} alt={title + " po obróbce"} onError={() => setFailed(true)} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={original} src={before} alt={title + " przed obróbką"} onError={() => setFailed(true)} />
      {failed ? <span className={s.mediaError}>Nie udało się wczytać podglądu.</span> : <>
        <div className={s.line} aria-hidden="true">
          <div className={s.handle}>
            {split > 22 && <span className={s.before}>Przed</span>}
            <Icon name="slide" />
            {split < 78 && <span className={s.after}>Po</span>}
          </div>
        </div>
        <input type="range" min="0" max="100" step="1" value={Math.round(split)}
          aria-label="Porównaj zdjęcia przed i po"
          aria-valuetext={Math.round(split) + "% oryginału"}
          onPointerDown={stop} onFocus={stop}
          onPointerMove={(event) => {
            if (event.pointerType !== "mouse" || event.buttons !== 0) return;
            if (hero && !manual.current) stop();
            const { left, width } = event.currentTarget.getBoundingClientRect();
            setSplit(Math.max(0, Math.min(100, (100 * (event.clientX - left)) / width)));
          }}
          onChange={event => { stop(); setSplit(Number(event.target.value)); }} />
      </>}
    </div>
  );
}
