"use client";

import { useRef, useState } from "react";

export type JobPhoto = {
  photoId: string;
  previewUrl: string;
  originalUrl?: string;
};

export function JobPhotoGallery({ photos }: { photos: JobPhoto[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const completedPhotos = photos.filter((photo) => photo.originalUrl);
  const selectedIndex = completedPhotos.findIndex((photo) => photo.photoId === selectedId);
  const selectedPhoto = completedPhotos[selectedIndex];

  function movePhoto(offset: number) {
    const photo = completedPhotos[selectedIndex + offset];
    if (photo) setSelectedId(photo.photoId);
  }

  return (
    <>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {photos.map((photo, index) => {
          const thumbnail = (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt=""
              className="aspect-square w-full rounded-lg object-cover transition hover:opacity-80"
              src={photo.previewUrl}
            />
          );

          return photo.originalUrl ? (
            <button
              aria-label={`Compare photo ${index + 1}`}
              className="cursor-pointer rounded-lg"
              key={photo.photoId}
              onClick={() => {
                setSelectedId(photo.photoId);
                dialogRef.current?.showModal();
              }}
              type="button"
            >
              {thumbnail}
            </button>
          ) : (
            <a
              aria-label="Open photo preview"
              href={photo.previewUrl}
              key={photo.photoId}
              rel="noreferrer"
              target="_blank"
            >
              {thumbnail}
            </a>
          );
        })}
      </div>
      <dialog
        aria-label="Photo comparison"
        className="m-auto max-h-[calc(100dvh-2rem)] w-11/12 max-w-3xl overflow-y-auto rounded-2xl bg-white p-4 text-zinc-900 shadow-xl backdrop:bg-black/70 sm:p-6"
        onClose={(event) => {
          if (!event.currentTarget.open) setSelectedId(null);
        }}
        onKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            movePhoto(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
        ref={dialogRef}
      >
        <div className="mb-3 flex items-center justify-between gap-4">
          {selectedPhoto && completedPhotos.length > 1 && (
            <p aria-live="polite" className="text-sm text-zinc-600">
              Photo {selectedIndex + 1} of {completedPhotos.length}
            </p>
          )}
          <button
            className="ml-auto cursor-pointer rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50"
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            Close
          </button>
        </div>
        {selectedPhoto && (
          <PhotoComparison key={selectedPhoto.photoId} photo={selectedPhoto} />
        )}
        {selectedPhoto && completedPhotos.length > 1 && (
          <div className="mt-3 flex justify-between gap-2">
            <button
              className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium enabled:hover:bg-zinc-50 disabled:cursor-default disabled:opacity-40"
              disabled={selectedIndex === 0}
              onClick={() => movePhoto(-1)}
              type="button"
            >
              Previous photo
            </button>
            <button
              className="cursor-pointer rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium enabled:hover:bg-zinc-50 disabled:cursor-default disabled:opacity-40"
              disabled={selectedIndex === completedPhotos.length - 1}
              onClick={() => movePhoto(1)}
              type="button"
            >
              Next photo
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}

type ImageStatus = "loading" | "ready" | "error";

function PhotoComparison({ photo }: { photo: JobPhoto }) {
  const [split, setSplit] = useState(50);
  const [previewStatus, setPreviewStatus] = useState<ImageStatus>("loading");
  const [originalStatus, setOriginalStatus] = useState<ImageStatus>("loading");
  const ready = previewStatus === "ready" && originalStatus === "ready";
  const failed = previewStatus === "error" || originalStatus === "error";

  return (
    <div className="relative min-h-24">
      <div className="relative mx-auto w-fit max-w-full rounded-xl outline-offset-2 outline-zinc-700 has-focus-visible:outline-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt="Enhanced photo preview"
          className={`max-h-[65dvh] rounded-xl ${previewStatus === "ready" ? "" : "invisible"}`}
          onError={() => setPreviewStatus("error")}
          onLoad={() => setPreviewStatus("ready")}
          src={photo.previewUrl}
        />
        <div
          className={`absolute inset-0 motion-safe:transition-opacity ${ready ? "opacity-100" : "invisible opacity-0"}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt="Original photo"
            className="absolute inset-0 size-full rounded-xl object-cover motion-safe:transition-[clip-path] motion-safe:duration-100 motion-safe:ease-out"
            onError={() => setOriginalStatus("error")}
            onLoad={() => setOriginalStatus("ready")}
            src={photo.originalUrl}
            style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          />
          <span className="pointer-events-none absolute top-3 left-3 rounded bg-black/70 px-2 py-1 text-xs font-medium text-white">
            Before
          </span>
          <span className="pointer-events-none absolute top-3 right-3 rounded bg-black/70 px-2 py-1 text-xs font-medium text-white">
            After
          </span>
          <input
            aria-label="Before and after comparison"
            className="absolute inset-0 size-full cursor-ew-resize touch-none appearance-none opacity-0 [&::-moz-range-thumb]:w-0 [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:w-0 [&::-webkit-slider-thumb]:appearance-none"
            onChange={(event) => setSplit(event.currentTarget.valueAsNumber)}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse" || event.buttons !== 0) return;

              const { left, width } = event.currentTarget.getBoundingClientRect();
              const position = ((event.clientX - left) / width) * 100;
              setSplit(Math.round(Math.min(100, Math.max(0, position))));
            }}
            type="range"
            value={split}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white motion-safe:transition-[left] motion-safe:duration-100 motion-safe:ease-out"
            style={{ left: `${split}%` }}
          >
            <span className="absolute top-1/2 left-1/2 grid size-8 -translate-1/2 place-items-center rounded-full bg-white text-zinc-900 shadow-sm">
              <svg
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.75"
                viewBox="0 0 24 24"
              >
                <path d="m8 7-5 5 5 5m8-10 5 5-5 5" />
              </svg>
            </span>
          </div>
        </div>
      </div>
      {!ready && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <p
            className="flex items-center gap-2 rounded-lg bg-zinc-950/80 px-3 py-2 text-sm text-white"
            role={failed ? "alert" : "status"}
          >
            {!failed && (
              <span
                aria-hidden="true"
                className="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"
              />
            )}
            {failed
              ? "Could not load photo comparison."
              : previewStatus === "ready"
                ? "Loading original…"
                : "Loading photo preview…"}
          </p>
        </div>
      )}
    </div>
  );
}
