import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadPhotos, photoUrl } from "../data/load";
import type { Level, Photo, PhotosFile } from "../data/schema";
import { FLOOR, fmtFloor } from "../data/floors";
import { horizontalDistanceM } from "../routing/router";

/** Foto Commons caricate una volta sola (elenco leggero, ~60 kB). */
export function usePhotos(): PhotosFile | null {
  const [p, setP] = useState<PhotosFile | null>(null);
  useEffect(() => {
    let on = true;
    loadPhotos()
      .then((x) => on && setP(x))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return p;
}

/** Foto vicine a un punto sullo stesso piano (solo quelle con posizione), dalla più vicina. */
export function nearbyPhotos(all: Photo[], at: [number, number], level: Level, maxM: number): Photo[] {
  return all
    .filter((p) => p.coord && p.level === level)
    .map((p) => ({ p, d: horizontalDistanceM(at, p.coord!) }))
    .filter((x) => x.d <= maxM)
    .sort((a, b) => a.d - b.d)
    .map((x) => x.p);
}

const OPEN = "bcn-open-photos";
export function openPhotos(list: Photo[], index = 0) {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: { list, index } }));
}

export function PhotoStrip({ photos, label }: { photos: Photo[]; label: string }) {
  if (!photos.length) return null;
  return (
    <div className="mt-3" data-testid="photo-strip">
      <p className="text-[13px] font-semibold text-ink-2">{label}</p>
      <ul className="-mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {photos.map((p, i) => (
          <li key={p.id} className="shrink-0">
            <button type="button" className="photo-thumb" aria-label={`Apri la foto: ${p.title}`} onClick={() => openPhotos(photos, i)}>
              <img src={photoUrl(p.thumb)} alt="" loading="lazy" width={110} height={74} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PhotoViewer() {
  const [st, setSt] = useState<{ list: Photo[]; index: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const on = (e: Event) => setSt((e as CustomEvent<{ list: Photo[]; index: number }>).detail);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
  useEffect(() => {
    if (!st) return;
    closeRef.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSt(null);
      if (e.key === "ArrowRight") setSt((s) => (s ? { ...s, index: Math.min(s.list.length - 1, s.index + 1) } : s));
      if (e.key === "ArrowLeft") setSt((s) => (s ? { ...s, index: Math.max(0, s.index - 1) } : s));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [st]);
  if (!st) return null;
  const p = st.list[st.index]!;
  const n = st.list.length;
  const where = p.coord
    ? `Posizione approssimativa: ${p.positionSource ?? "coordinate Commons"}.`
    : p.level
      ? `Posizione non nota. Piano ${fmtFloor(FLOOR[p.level])} (${p.levelHow ?? "da Commons"}).`
      : "Posizione non nota.";
  return createPortal(
    <div className="photo-viewer" role="dialog" aria-modal="true" aria-label={`Foto: ${p.title}`}>
      <div className="flex items-center justify-between gap-2 px-3 pt-safe">
        <p className="py-3 text-[14px] font-semibold text-white/80">{n > 1 ? `${st.index + 1} di ${n}` : "Foto"}</p>
        <button ref={closeRef} type="button" className="photo-close" onClick={() => setSt(null)}>
          Chiudi
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <img
          key={p.id}
          src={photoUrl(p.file)}
          alt={p.description || p.title}
          className="absolute inset-0 h-full w-full object-contain"
          style={{ backgroundImage: `url(${photoUrl(p.thumb)})`, backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center" }}
        />
        {st.index > 0 && (
          <button type="button" className="photo-nav left-2" aria-label="Foto precedente" onClick={() => setSt({ ...st, index: st.index - 1 })}>
            ‹
          </button>
        )}
        {st.index < n - 1 && (
          <button type="button" className="photo-nav right-2" aria-label="Foto successiva" onClick={() => setSt({ ...st, index: st.index + 1 })}>
            ›
          </button>
        )}
      </div>
      <div className="photo-caption pb-safe">
        <p className="text-[15px] font-bold leading-snug">{p.title}</p>
        {p.description && p.description !== p.title && <p className="mt-1 line-clamp-2 text-[13px] text-white/80">{p.description}</p>}
        <p className="mt-2 text-[13px]">
          {p.author} ·{" "}
          {p.licenseUrl ? (
            <a href={p.licenseUrl} target="_blank" rel="noreferrer" className="underline">
              {p.license}
            </a>
          ) : (
            p.license
          )}
          {p.year ? ` · ${p.year}` : ""}
          {p.sourceUrl && (
            <>
              {" · "}
              <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                Wikimedia Commons
              </a>
            </>
          )}
        </p>
        <p className="mt-1 text-[12px] text-white/70">{where} Foto pubblicata da terzi: può non mostrare lo stato attuale.</p>
      </div>
    </div>,
    document.body,
  );
}

/** Salva tutte le foto grandi nella cache "foto" per l'uso offline. */
export async function cacheAllPhotos(list: Photo[], onProgress: (done: number) => void) {
  const cache = await caches.open("foto");
  let done = 0;
  for (const p of list) {
    const u = photoUrl(p.file);
    if (!(await cache.match(u))) {
      const r = await fetch(u);
      if (r.ok) await cache.put(u, r);
    }
    onProgress(++done);
  }
}
