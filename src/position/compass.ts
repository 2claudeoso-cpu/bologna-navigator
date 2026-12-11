/**
 * Bussola. iOS richiede DeviceOrientationEvent.requestPermission() su un gesto dell'utente e fornisce
 * webkitCompassHeading (gradi dal nord magnetico). Altrove si usa deviceorientationabsolute (alpha).
 * Declinazione magnetica a Bologna ≈ +4° (trascurata). Ferro e treni disturbano la lettura.
 */
type OrientationEventIOS = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type PermissionFn = () => Promise<"granted" | "denied">;

export function compassSupported(): boolean {
  return typeof window !== "undefined" && "DeviceOrientationEvent" in window;
}

/** Da chiamare dentro un gestore di tocco. */
export async function requestCompassPermission(): Promise<"granted" | "denied" | "unsupported"> {
  if (!compassSupported()) return "unsupported";
  const req = (DeviceOrientationEvent as unknown as { requestPermission?: PermissionFn }).requestPermission;
  if (typeof req === "function") {
    try {
      return await req();
    } catch {
      return "denied";
    }
  }
  return "granted";
}

/** Permesso per l'accelerometro (conteggio passi), anch'esso su gesto in iOS. */
export async function requestMotionPermission(): Promise<"granted" | "denied" | "unsupported"> {
  if (typeof window === "undefined" || !("DeviceMotionEvent" in window)) return "unsupported";
  const req = (DeviceMotionEvent as unknown as { requestPermission?: PermissionFn }).requestPermission;
  if (typeof req === "function") {
    try {
      return await req();
    } catch {
      return "denied";
    }
  }
  return "granted";
}

/** Sottoscrive la direzione (gradi da nord, senso orario). Restituisce la funzione per annullare. */
export function watchHeading(cb: (deg: number, accuracy?: number) => void): () => void {
  const onIOS = (e: Event) => {
    const ev = e as OrientationEventIOS;
    if (typeof ev.webkitCompassHeading === "number") cb(ev.webkitCompassHeading, ev.webkitCompassAccuracy);
  };
  const onAbs = (e: Event) => {
    const ev = e as DeviceOrientationEvent;
    if (ev.absolute && typeof ev.alpha === "number") cb((360 - ev.alpha) % 360);
  };
  window.addEventListener("deviceorientation", onIOS);
  window.addEventListener("deviceorientationabsolute", onAbs);
  return () => {
    window.removeEventListener("deviceorientation", onIOS);
    window.removeEventListener("deviceorientationabsolute", onAbs);
  };
}
