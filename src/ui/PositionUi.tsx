import { useCallback, useState } from "react";
import { useApp } from "../app/state";
import { usePosition } from "../app/position";
import { useToastListener } from "../app/user";
import { badgeFor } from "../position/types";
import { BeaconProvider, QrProvider } from "../position/providers";
import { IconLocate } from "./icons";

const TONE_CLS = {
  manual: "bg-fs text-white",
  detected: "bg-ok text-white",
  estimated: "bg-approx text-white",
  none: "bg-black/10 text-ink-2 dark:bg-white/15",
} as const;

/** Badge sempre visibile: "Manuale", "Rilevata ±x m", "Stimata (passi)" o "non impostata". */
export function PositionBadge() {
  const { position, pdrOn, steps } = usePosition();
  const { data } = useApp();
  const b = badgeFor(position);
  return (
    <div className="glass inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[13px] font-semibold" role="status" aria-label={`Posizione: ${b.label}`} data-testid="position-badge">
      <span className={`rounded-full px-2 py-0.5 ${TONE_CLS[b.tone]}`}>{b.label}</span>
      {position && (
        <span className="text-ink-2">
          {data.levels[position.level].name}
          {position.levelAssumed ? " (piano scelto da te)" : ""}
          {pdrOn ? ` · ${steps} passi` : ""}
        </span>
      )}
    </div>
  );
}

export function LocateButton({ onOpen }: { onOpen: () => void }) {
  const { position } = usePosition();
  return (
    <button type="button" onClick={onOpen} aria-label="Imposta la mia posizione" className={`glass grid h-11 w-11 place-items-center rounded-2xl ${position ? "text-fs" : ""}`}>
      <IconLocate />
    </button>
  );
}

function Row({ title, sub, on, onClick, disabled }: { title: string; sub: string; on?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold">{title}</span>
        <span className="block text-[13px] text-ink-2">{sub}</span>
      </span>
      {on !== undefined && (
        <span className={`h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors ${on ? "bg-ok" : "bg-black/15 dark:bg-white/20"}`} aria-hidden>
          <span className={`block h-6 w-6 rounded-full bg-white shadow ${on ? "translate-x-5" : ""}`} />
        </span>
      )}
    </button>
  );
}

export function PositionSheet({ onClose }: { onClose: () => void }) {
  const { dispatch } = useApp();
  const p = usePosition();
  const qr = new QrProvider().available();
  const beacon = new BeaconProvider().available();
  return (
    <section aria-label="La mia posizione" className="glass absolute inset-x-2 z-30 max-h-[75%] overflow-y-auto rounded-3xl p-4" style={{ bottom: "calc(max(env(safe-area-inset-bottom), 8px) + 66px)" }}>
      <div className="flex items-center justify-between">
        <h2 className="text-[20px] font-bold">La mia posizione</h2>
        <button type="button" onClick={onClose} className="h-11 px-2 text-[16px] font-semibold text-fs">
          Chiudi
        </button>
      </div>
      <p className="mt-1 text-[13px] text-ink-2">In stazione il telefono non può sapere da solo dove sei (niente Wi-Fi o Bluetooth da Safari). Imposta la posizione tu: le altre opzioni la aggiornano mentre cammini.</p>
      <div className="mt-2 divide-y divide-line">
        <Row
          title="Tocca la mappa"
          sub="Scegli il piano con il selettore, poi tocca dove sei"
          onClick={() => {
            dispatch({ type: "pick", which: "me" });
            onClose();
          }}
        />
        <Row title="Bussola" sub="Mostra in che direzione sei rivolto (chiede il permesso)" on={p.compassOn} onClick={() => void p.toggleCompass()} />
        <Row
          title="Navigazione a passi"
          sub={p.position ? "Conta i passi e segue la bussola dalla posizione attuale. Precisione ~5–10 % della distanza." : "Imposta prima la posizione"}
          on={p.pdrOn}
          onClick={() => void p.togglePdr()}
        />
        <Row title="GPS (solo in superficie)" sub="Indizio approssimato (10–50 m) all'aperto; non conosce il piano, sottoterra non funziona" on={p.gpsOn} onClick={p.toggleGps} />
        <Row title="QR code di stazione" sub={qr.ok ? "" : qr.reason} disabled onClick={() => {}} />
        <Row title="Beacon Bluetooth" sub={beacon.ok ? "" : beacon.reason} disabled onClick={() => {}} />
        {p.position && <Row title="Cancella posizione" sub="Torna a «non impostata»" onClick={p.clear} />}
      </div>
    </section>
  );
}

export function Toasts() {
  const [msgs, setMsgs] = useState<Array<{ id: number; text: string }>>([]);
  const add = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setMsgs((m) => [...m.slice(-2), { id, text }]);
    setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), 4500);
  }, []);
  useToastListener(add);
  if (!msgs.length) return null;
  return (
    <div className="pointer-events-none absolute inset-x-3 z-50 flex flex-col items-center gap-2" style={{ top: "calc(max(env(safe-area-inset-top), 12px) + 60px)" }} aria-live="polite">
      {msgs.map((m) => (
        <div key={m.id} className="rounded-2xl bg-ink px-4 py-2.5 text-center text-[15px] font-semibold text-bg shadow-lg">
          {m.text}
        </div>
      ))}
    </div>
  );
}
