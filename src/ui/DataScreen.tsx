import { useApp } from "../app/state";
import type { Existence, Position } from "../data/schema";
import { EXISTENCE_LABEL, POSITION_LABEL, ExistenceBadge, PositionBadge } from "./Badges";
import { useState } from "react";
import { cacheAllPhotos, openPhotos, usePhotos } from "../photos/photos";

/** Foto Commons: quante, con che licenze, galleria e salvataggio per l'uso offline. */
function PhotosSection() {
  const photos = usePhotos();
  const [saved, setSaved] = useState<number | null>(null);
  const [err, setErr] = useState(false);
  if (!photos) return null;
  const items = photos.items;
  const lic = new Map<string, number>();
  for (const p of items) lic.set(p.license, (lic.get(p.license) ?? 0) + 1);
  const withPos = items.filter((p) => p.coord).length;
  return (
    <>
      <h2 className="mt-6 text-[17px] font-bold">Foto</h2>
      <p className="mt-2 text-[14px] text-ink-2">
        {items.length} foto da Wikimedia Commons, tutte con licenza libera e autore citato. {withPos} hanno una posizione approssimativa (coordinate della fotocamera su Commons); le altre
        sono collegate solo al piano o ai binari citati nella descrizione. {photos.skipped.length} file della categoria sono stati scartati (deposito locomotive, cabine, immagini storiche, dettagli
        tecnici). Sono foto di terzi: possono non mostrare lo stato attuale.
      </p>
      <p className="mt-1 text-[13px] text-ink-2">
        Licenze: {[...lic].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`).join(", ")}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="h-11 rounded-xl bg-fs px-4 text-[15px] font-semibold text-white" onClick={() => openPhotos(items)}>
          Guarda tutte le foto
        </button>
        <button
          type="button"
          className="h-11 rounded-xl border border-line bg-white px-4 text-[15px] font-semibold"
          disabled={saved !== null && saved < items.length}
          onClick={() => {
            setErr(false);
            setSaved(0);
            cacheAllPhotos(items, setSaved).catch(() => setErr(true));
          }}
        >
          {saved === null ? "Salva le foto per l'uso offline (~21 MB)" : saved < items.length ? `Salvo… ${saved}/${items.length}` : "Foto salvate sul telefono"}
        </button>
      </div>
      {err && <p className="mt-2 text-[14px] font-semibold text-warn">Non riesco a salvare le foto: controlla la connessione e lo spazio libero, poi riprova.</p>}
    </>
  );
}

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

        <PhotosSection />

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

        <p className="mt-6 rounded-2xl bg-black/5 p-3 text-[13px]">
          Mappa: © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, dati disponibili con licenza{" "}
          <a className="underline" href="https://opendatacommons.org/licenses/odbl/" target="_blank" rel="noopener">ODbL 1.0</a>. Planimetria: Grandi Stazioni Rail (delibera ART 106/2018). Informazioni: RFI, FS Italiane. Font: Titillium Web (SIL OFL). Dati generati il {data.pois.generated}.
        </p>
      </div>
    </section>
  );
}
