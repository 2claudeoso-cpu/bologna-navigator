import { useEffect, useState } from "react";
import { checkOffline, downloadForOffline, getSwState, onSwState, type OfflineReport, type SwState } from "../pwa";

const mb = (b?: number) => (b === undefined ? "?" : `${(b / 1024 / 1024).toFixed(1)} MB`);

const SW_LABEL: Record<SwState, string> = {
  unsupported: "Questo browser non supporta l'uso offline.",
  dev: "Modalità sviluppo: l'offline si attiva solo nella versione pubblicata.",
  installing: "Preparazione dell'offline in corso…",
  ready: "App pronta per l'uso offline.",
  error: "Service worker non registrato (serve HTTPS).",
};

/** Stato offline, dimensione e pulsante "Scarica per l'offline". */
export function OfflineCard() {
  const [sw, setSw] = useState<SwState>(getSwState());
  const [rep, setRep] = useState<OfflineReport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [online, setOnline] = useState(navigator.onLine);

  useEffect(() => onSwState(setSw), []);
  useEffect(() => {
    void checkOffline().then(setRep);
  }, [sw]);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);

  const complete = rep && rep.missing.length === 0;
  return (
    <section className="mt-6 rounded-2xl bg-surface-solid p-4 shadow-sm" aria-label="Uso offline" data-testid="offline-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold">Uso offline</h2>
        <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${online ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn"}`}>{online ? "In linea" : "Senza rete"}</span>
      </div>
      <p className="mt-1 text-[14px] text-ink-2">{SW_LABEL[sw]}</p>
      {rep && (
        <ul className="mt-2 space-y-0.5 text-[14px]">
          <li>
            Dati della stazione sul telefono: <strong>{rep.cachedFiles}/{rep.totalFiles} file</strong> ({mb(rep.cachedBytes)})
          </li>
          <li>
            Spazio usato dall'app: <strong>{mb(rep.usageBytes)}</strong>
            {rep.quotaBytes ? ` su ${mb(rep.quotaBytes)} disponibili` : ""}
          </li>
          <li>
            Archiviazione persistente: <strong>{rep.persisted === undefined ? "non supportata" : rep.persisted ? "concessa" : "non concessa"}</strong>
          </li>
        </ul>
      )}
      {rep?.persisted === false && (
        <p className="mt-2 text-[13px] text-ink-2">Senza archiviazione persistente iOS può cancellare i dati dopo settimane di inutilizzo. Aggiungere l'app alla schermata Home aiuta.</p>
      )}
      <button
        type="button"
        disabled={!!busy || sw === "unsupported"}
        onClick={async () => {
          setBusy("Download…");
          try {
            setRep(await downloadForOffline((d, t) => setBusy(`Download ${d}/${t}…`)));
          } finally {
            setBusy(null);
          }
        }}
        className="mt-3 h-12 w-full rounded-xl bg-fs text-[16px] font-semibold text-white disabled:opacity-50"
      >
        {busy ?? (complete ? "Scaricato · verifica di nuovo" : "Scarica per l'offline")}
      </button>
    </section>
  );
}
