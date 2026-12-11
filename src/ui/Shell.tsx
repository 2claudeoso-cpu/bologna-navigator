import { useState } from "react";
import { createPortal } from "react-dom";
import { useApp, type Tab } from "../app/state";
import { LocateButton, PositionBadge, PositionSheet } from "./PositionUi";
import { IconHome, IconMap, IconRoute, IconSearch, IconStar } from "./icons";
import { LevelPicker, LevelTitle } from "./LevelPicker";
import { SectionView } from "./SectionView";

export function SearchBar() {
  const { dispatch } = useApp();
  return (
    <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-10 px-3">
      <button
        type="button"
        onClick={() => dispatch({ type: "tab", tab: "search" })}
        className="glass pointer-events-auto flex h-12 w-full items-center gap-2 rounded-2xl px-4 text-left text-[17px] text-ink-2"
      >
        <IconSearch />
        <span>Cerca binario, bagni, bar…</span>
      </button>
      <div className="mt-2 flex flex-col items-center gap-1">
        <LevelTitle />
        <div className="pointer-events-auto">
          <PositionBadge />
        </div>
      </div>
    </div>
  );
}

export function MapControls() {
  const { state, dispatch } = useApp();
  const [posOpen, setPosOpen] = useState(false);
  const [secOpen, setSecOpen] = useState(false);
  return (
    <div className="absolute right-3 z-10 flex flex-col items-end gap-2" style={{ top: "calc(max(env(safe-area-inset-top), 12px) + 132px)" }}>
      {posOpen && createPortal(<PositionSheet onClose={() => setPosOpen(false)} />, document.querySelector("main")!)}
      {secOpen && createPortal(<SectionView onClose={() => setSecOpen(false)} />, document.querySelector("main")!)}
      <LevelPicker />
      <LocateButton onOpen={() => setPosOpen((x) => !x)} />
      <div className="glass flex flex-col overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={() => dispatch({ type: "toggle3d" })}
          aria-pressed={state.mode3d}
          aria-label={state.mode3d ? "Passa alla vista 2D" : "Passa alla vista 3D"}
          className="h-11 w-11 border-b border-line text-[14px] font-bold"
        >
          {state.mode3d ? "2D" : "3D"}
        </button>
        <button
          type="button"
          onClick={() => setSecOpen((x) => !x)}
          aria-pressed={secOpen}
          aria-label="Sezione della stazione: tutti i piani in profondità"
          className={`grid h-11 w-11 place-items-center border-b border-line ${secOpen ? "bg-fs text-white" : ""}`}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M3 5h18M5 10h14M7 15h10M9 20h6" />
            <path d="M12 5v15" strokeDasharray="2 2" />
          </svg>
        </button>
        <button type="button" onClick={() => dispatch({ type: "resetView" })} aria-label="Torna alla vista iniziale" className="grid h-11 w-11 place-items-center">
          <IconHome />
        </button>
      </div>
    </div>
  );
}

const TABS: Array<{ id: Tab; label: string; Icon: typeof IconMap }> = [
  { id: "map", label: "Mappa", Icon: IconMap },
  { id: "search", label: "Cerca", Icon: IconSearch },
  { id: "routes", label: "Percorsi", Icon: IconRoute },
  { id: "favorites", label: "Preferiti", Icon: IconStar },
];

export function TabBar() {
  const { state, dispatch } = useApp();
  return (
    <nav aria-label="Sezioni" className="glass pb-safe absolute inset-x-0 bottom-0 z-30 rounded-t-3xl">
      <ul className="flex">
        {TABS.map(({ id, label, Icon }) => {
          const active = state.tab === id || (id === "favorites" && state.tab === "data");
          return (
            <li key={id} className="flex-1">
              <button
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => dispatch({ type: "tab", tab: id })}
                className={`flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? "text-fs" : "text-ink-2"}`}
              >
                <Icon width={24} height={24} />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Schermate non ancora implementate: lo dicono chiaramente, senza simulare funzioni. */
export function PendingScreen({ title, phase, children }: { title: string; phase: string; children?: React.ReactNode }) {
  return (
    <section className="absolute inset-0 z-20 overflow-y-auto bg-bg pt-safe" style={{ paddingBottom: "calc(max(env(safe-area-inset-bottom), 8px) + 72px)" }}>
      <div className="px-5 pt-4">
        <h1 className="text-[28px] font-bold">{title}</h1>
        <p className="mt-2 text-[15px] text-ink-2">In costruzione: arriva nella {phase}.</p>
        {children}
      </div>
    </section>
  );
}
