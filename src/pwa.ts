import { Workbox } from "workbox-window";

/**
 * Service worker (generato da vite-plugin-pwa/Workbox) e stato offline.
 * Il precache contiene app, worker MapLibre, font e dati: dopo la prima visita l'app funziona senza rete.
 */
export type SwState = "unsupported" | "dev" | "installing" | "ready" | "error";

let state: SwState = "unsupported";
const listeners = new Set<(s: SwState) => void>();
const set = (s: SwState) => {
  state = s;
  listeners.forEach((l) => l(s));
};
export const getSwState = () => state;
export function onSwState(fn: (s: SwState) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function registerSw() {
  if (!("serviceWorker" in navigator)) return set("unsupported");
  if (import.meta.env.DEV) return set("dev");
  const wb = new Workbox(new URL("sw.js", document.baseURI).toString(), { scope: "./" });
  set("installing");
  wb.addEventListener("activated", () => set("ready"));
  wb.addEventListener("controlling", () => set("ready"));
  wb.register()
    .then((reg) => {
      if (reg?.active && navigator.serviceWorker.controller) set("ready");
    })
    .catch(() => set("error"));
}

/** URL dei dati essenziali per l'uso offline (oltre all'app). */
export const OFFLINE_DATA = ["data/pois.json", "data/assets.json", "data/landmarks.json", "data/stairs3d.json", "data/photos.json", "data/graph.json", ...["L0", "S", "K", "H", "AV"].map((l) => `data/levels/${l}.geojson`)];

export interface OfflineReport {
  cachedFiles: number;
  totalFiles: number;
  cachedBytes: number;
  missing: string[];
  usageBytes?: number;
  quotaBytes?: number;
  persisted?: boolean;
}

/** Controlla quali file essenziali sono già nella cache (precache Workbox o runtime). */
export async function checkOffline(): Promise<OfflineReport> {
  const urls = ["index.html", ...OFFLINE_DATA].map((u) => new URL(u, document.baseURI).toString());
  let cachedFiles = 0;
  let cachedBytes = 0;
  const missing: string[] = [];
  if ("caches" in window) {
    for (const u of urls) {
      const r = await caches.match(u, { ignoreSearch: true });
      if (r) {
        cachedFiles++;
        cachedBytes += (await r.clone().blob()).size;
      } else missing.push(u.split("/").slice(-2).join("/"));
    }
  } else missing.push(...urls);
  const est = navigator.storage?.estimate ? await navigator.storage.estimate() : undefined;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : undefined;
  return { cachedFiles, totalFiles: urls.length, cachedBytes, missing, usageBytes: est?.usage, quotaBytes: est?.quota, persisted };
}

/**
 * "Scarica per l'offline": chiede l'archiviazione persistente (Safari può rifiutarla: in quel caso
 * iOS può cancellare i dati dopo settimane di inutilizzo) e porta in cache i file mancanti.
 */
export async function downloadForOffline(onProgress?: (done: number, total: number) => void): Promise<OfflineReport> {
  if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
  const before = await checkOffline();
  if ("caches" in window && before.missing.length) {
    const cache = await caches.open("bcn-offline-manual");
    const urls = ["index.html", ...OFFLINE_DATA];
    let done = 0;
    for (const u of urls) {
      const abs = new URL(u, document.baseURI).toString();
      if (!(await caches.match(abs, { ignoreSearch: true }))) {
        const r = await fetch(abs, { cache: "reload" });
        if (r.ok) await cache.put(abs, r);
      }
      onProgress?.(++done, urls.length);
    }
  }
  return checkOffline();
}
