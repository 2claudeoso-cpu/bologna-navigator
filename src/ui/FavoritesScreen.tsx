import { useRef } from "react";
import { useApp } from "../app/state";
import { showToast, useUser } from "../app/user";
import { OverrideExport, mergeOverrides } from "../data/overrides";
import { catInfo } from "./categories";
import { OfflineCard } from "./OfflineCard";

function ItemRow({ id, onPick }: { id: string; onPick: (id: string) => void }) {
  const { searchIndex, data } = useApp();
  const it = searchIndex.find((x) => x.id === id);
  if (!it) return null;
  const c = catInfo(it.category);
  const plat = it.category === "platform";
  return (
    <button type="button" onClick={() => onPick(id)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
      <span className={`grid h-10 w-10 shrink-0 place-items-center text-[15px] font-bold text-white ${plat ? "rounded-md" : "rounded-full"}`} style={{ background: c.color }} aria-hidden>
        {plat ? it.name.replace(/^Binario /, "").split(" ")[0] : c.glyph}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold">{it.name}</span>
        <span className="block text-[13px] text-ink-2">
          {c.label} · {data.levels[it.level].name}
        </span>
      </span>
    </button>
  );
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-bold">{title}</h2>
        {action}
      </div>
      <div className="mt-1 divide-y divide-line">{children}</div>
    </section>
  );
}

export function FavoritesScreen() {
  const { dispatch, searchIndex, data } = useApp();
  const u = useUser();
  const fileRef = useRef<HTMLInputElement>(null);
  const open = (id: string) => {
    const it = searchIndex.find((x) => x.id === id);
    if (it) dispatch({ type: "select", id, level: it.level });
  };
  const assets = new Map(data.assets.assets.map((a) => [a.id, a]));

  const exportJson = () => {
    const payload: OverrideExport = { format: "bcn-overrides", version: 1, exportedAt: new Date().toISOString(), app: "bologna-central-navigator", overrides: u.overrides, reports: u.reports };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `bcn-correzioni-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importJson = async (f: File) => {
    try {
      const parsed = OverrideExport.safeParse(JSON.parse(await f.text()));
      if (!parsed.success) throw new Error("formato non valido");
      const known = new Set(data.pois.pois.map((p) => p.id));
      const ok = parsed.data.overrides.filter((o) => known.has(o.poiId));
      await u.replaceAll(mergeOverrides(u.overrides, ok), parsed.data.reports.filter((r) => assets.has(r.assetId)));
      showToast(`Importate ${ok.length} correzioni e ${parsed.data.reports.length} segnalazioni.`);
    } catch (e) {
      showToast(`Importazione non riuscita: ${(e as Error).message}`);
    }
  };

  return (
    <section className="absolute inset-0 z-20 overflow-y-auto bg-bg pt-safe" style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 8px) + 72px)" }} aria-label="Preferiti">
      <div className="px-4 pt-2">
        <h1 className="text-[28px] font-bold">Preferiti</h1>

        <Section title="Il tuo binario">
          {u.favoritePlatform ? (
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <ItemRow id={u.favoritePlatform} onPick={open} />
              </div>
              <button type="button" onClick={() => u.setFavoritePlatform(null)} className="h-11 px-2 text-[15px] font-semibold text-ink-2">
                Rimuovi
              </button>
            </div>
          ) : (
            <p className="py-2 text-[15px] text-ink-2">Apri un binario e tocca «Il mio binario» per averlo sempre qui.</p>
          )}
        </Section>

        <Section title="Luoghi preferiti">
          {u.favorites.length ? u.favorites.map((id) => <ItemRow key={id} id={id} onPick={open} />) : <p className="py-2 text-[15px] text-ink-2">Tocca la stella nella scheda di un luogo.</p>}
        </Section>

        <Section title="Percorsi recenti">
          {u.recentRoutes.length ? (
            u.recentRoutes.map((r) => (
              <button
                key={r.at}
                type="button"
                onClick={() => {
                  dispatch({ type: "endpoint", which: "from", ep: r.from });
                  dispatch({ type: "endpoint", which: "to", ep: r.to });
                  dispatch({ type: "avoidStairs", value: r.avoidStairs });
                  dispatch({ type: "tab", tab: "routes" });
                }}
                className="flex min-h-14 w-full flex-col justify-center py-2 text-left"
              >
                <span className="truncate text-[16px] font-semibold">
                  {r.from.label} → {r.to.label}
                </span>
                <span className="text-[13px] text-ink-2">
                  {new Date(r.at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                  {r.avoidStairs ? " · senza scale" : ""}
                </span>
              </button>
            ))
          ) : (
            <p className="py-2 text-[15px] text-ink-2">I percorsi avviati compaiono qui.</p>
          )}
        </Section>

        <Section
          title="Cronologia"
          action={
            u.history.length ? (
              <button type="button" onClick={u.clearHistory} className="h-11 px-2 text-[15px] font-semibold text-fs">
                Cancella
              </button>
            ) : undefined
          }
        >
          {u.history.length ? u.history.slice(0, 10).map((id) => <ItemRow key={id} id={id} onPick={open} />) : <p className="py-2 text-[15px] text-ink-2">Nessun luogo visto di recente.</p>}
        </Section>

        <Section title="Correzioni e segnalazioni">
          <p className="py-2 text-[14px] text-ink-2">
            Le posizioni che correggi e gli impianti che segnali guasti restano su questo telefono. Esportali in JSON per condividerli: il progetto li fonde nei dati come «rilevati sul posto».
          </p>
          {u.overrides.map((o) => (
            <div key={o.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 text-[15px]">
                <strong>{o.poiName}</strong>
                <span className="block text-[13px] text-ink-2">
                  {data.levels[o.level].name} · {o.createdAt.slice(0, 10)}
                </span>
              </span>
              <button type="button" onClick={() => void u.removeOverride(o.id)} className="h-11 px-2 text-[15px] font-semibold text-ink-2">
                Elimina
              </button>
            </div>
          ))}
          {u.reports.map((r) => (
            <div key={r.assetId} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 text-[15px]">
                <strong>{assets.get(r.assetId)?.name ?? r.assetId}</strong>
                <span className="block text-[13px] text-warn">Segnalato fuori servizio · {r.createdAt.slice(0, 10)}</span>
              </span>
              <button type="button" onClick={() => void u.clearReport(r.assetId)} className="h-11 px-2 text-[15px] font-semibold text-ink-2">
                Funziona
              </button>
            </div>
          ))}
          <div className="flex gap-2 pt-3">
            <button type="button" onClick={exportJson} disabled={!u.overrides.length && !u.reports.length} className="h-12 flex-1 rounded-xl bg-fs text-[16px] font-semibold text-white disabled:opacity-40">
              Esporta JSON
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="h-12 flex-1 rounded-xl bg-black/5 text-[16px] font-semibold dark:bg-white/10">
              Importa JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importJson(f);
                e.target.value = "";
              }}
            />
          </div>
        </Section>

        <OfflineCard />

        <button type="button" onClick={() => dispatch({ type: "tab", tab: "data" })} className="mt-6 flex h-14 w-full items-center justify-between rounded-2xl bg-surface-solid px-4 text-[17px] font-semibold shadow-sm">
          Dati e fonti <span aria-hidden>›</span>
        </button>
      </div>
    </section>
  );
}
