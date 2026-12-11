import { useApp } from "../app/state";
import type { Existence, Position } from "../data/schema";
import { EXISTENCE_LABEL, POSITION_LABEL, ExistenceBadge, PositionBadge } from "./Badges";

/** Schermata "Dati e fonti": legenda degli stati, fonti con link, limiti noti, attribuzione OSM. */
export function DataScreen() {
  const { data, dispatch } = useApp();
  const pois = data.pois.pois;
  const count = (f: (p: (typeof pois)[number]) => boolean) => pois.filter(f).length;
  const noGeom = pois.filter((p) => p.geometry === null);
  const elevators = data.assets.assets.filter((a) => a.type === "elevator");
  return (
    <section className="absolute inset-0 z-20 overflow-y-auto bg-bg pt-safe" style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 8px) + 72px)" }} aria-label="Dati e fonti">
      <div className="px-4 pt-2">
        <button type="button" onClick={() => dispatch({ type: "tab", tab: "favorites" })} className="h-11 text-[16px] font-semibold text-fs">
          ‹ Preferiti
        </button>
        <h1 className="text-[28px] font-bold">Dati e fonti</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          Nessuna posizione è inventata. Ogni elemento dichiara due stati separati: <strong>chi conferma che esiste</strong> e <strong>da dove viene la sua posizione</strong>.
        </p>

        <h2 className="mt-5 text-[17px] font-bold">Esistenza</h2>
        <ul className="mt-2 space-y-2">
          {(Object.keys(EXISTENCE_LABEL) as Existence[]).map((k) => (
            <li key={k} className="flex flex-wrap items-center gap-2 text-[14px]">
              <ExistenceBadge v={k} /> <span className="text-ink-2">{EXISTENCE_LABEL[k].hint}</span>
              <span className="ml-auto font-semibold">{count((p) => p.existence === k)}</span>
            </li>
          ))}
        </ul>
        <h2 className="mt-5 text-[17px] font-bold">Posizione</h2>
        <ul className="mt-2 space-y-2">
          {(Object.keys(POSITION_LABEL) as Position[]).map((k) => (
            <li key={k} className="flex flex-wrap items-center gap-2 text-[14px]">
              <PositionBadge v={k} /> <span className="text-ink-2">{POSITION_LABEL[k].hint}</span>
              <span className="ml-auto font-semibold">{count((p) => p.position === k)}</span>
            </li>
          ))}
        </ul>

        <h2 className="mt-6 text-[17px] font-bold">Fonti</h2>
        <ul className="mt-2 divide-y divide-line">
          {data.pois.sources.map((s) => (
            <li key={s.id} className="py-2 text-[15px]">
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener" className="font-semibold text-fs underline">
                  {s.label}
                </a>
              ) : (
                <span className="font-semibold">{s.label}</span>
              )}
              <span className="block text-[13px] text-ink-2">Consultata il {s.accessed}</span>
            </li>
          ))}
        </ul>

        <h2 className="mt-6 text-[17px] font-bold">Limiti noti</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14px] text-ink-2">
          <li>La planimetria di Grandi Stazioni è schematica (non in scala): conferma cosa esiste, non dove. La geometria viene da OpenStreetMap{data.pois.osmBase ? ` (dati OSM aggiornati al ${data.pois.osmBase.slice(0, 10)})` : ""}.</li>
          <li>Il tratto centrale della hall AV (−15 m) e gli sbarchi del Kiss&Ride non sono mappati: i percorsi li attraversano con tratti approssimati, mostrati in arancione.</li>
          <li>La quota dei sottopassaggi (≈ −5 m) non è dichiarata da nessuna fonte.</li>
          <li>Senza posizione mappata ({noGeom.length}): {noGeom.map((p) => p.name).join(", ")}.</li>
          <li>Stato di ascensori e scale mobili: nessuna fonte live affidabile. RFI pubblica solo le variazioni oltre 24 ore per ascensori e rampe. Puoi segnalare un impianto guasto: il percorso lo evita (piano B).</li>
          <li>Ascensori: {elevators.filter((a) => a.existence === "official").length} confermati dalla planimetria GS su {elevators.length} mappati.</li>
          <li>Tempi di percorrenza stimati (passo 1,25 m/s, attesa ascensore 30 s): non misurati sul posto.</li>
        </ul>

        <h2 className="mt-6 text-[17px] font-bold">Posizione del telefono</h2>
        <p className="mt-2 text-[14px] text-ink-2">
          Safari su iPhone non permette di leggere il Wi-Fi e non ha Web Bluetooth: la posizione è manuale, eventualmente aggiornata contando i passi con bussola e accelerometro. Il GPS è usato solo come indizio in superficie e non indica mai il piano.
        </p>

        <p className="mt-6 rounded-2xl bg-black/5 p-3 text-[13px] dark:bg-white/5">
          Mappa: © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, dati disponibili con licenza{" "}
          <a className="underline" href="https://opendatacommons.org/licenses/odbl/" target="_blank" rel="noopener">ODbL 1.0</a>. Planimetria: Grandi Stazioni Rail (delibera ART 106/2018). Informazioni: RFI, FS Italiane. Font: Titillium Web (SIL OFL). Dati generati il {data.pois.generated}.
        </p>
      </div>
    </section>
  );
}
