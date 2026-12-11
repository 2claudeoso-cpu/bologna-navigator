import type { Existence, Position } from "../data/schema";

export const EXISTENCE_LABEL: Record<Existence, { label: string; hint: string; cls: string; icon: string }> = {
  official: { label: "Ufficiale", hint: "Confermato da RFI, FS, Grandi Stazioni o Comune", cls: "text-ok border-ok", icon: "✓" },
  secondary: { label: "Fonte secondaria", hint: "Da OpenStreetMap, guide o articoli", cls: "text-warn border-warn", icon: "◐" },
  unverified: { label: "Non verificato", hint: "Nessuna fonte affidabile", cls: "text-muted border-muted", icon: "?" },
};

export const POSITION_LABEL: Record<Position, { label: string; hint: string; cls: string; icon: string }> = {
  surveyed: { label: "Posizione rilevata", hint: "Misurata sul posto", cls: "text-ok border-ok", icon: "◎" },
  derived: { label: "Da mappa", hint: "Geometria reale da OSM o planimetria", cls: "text-fs border-fs", icon: "◇" },
  approximate: { label: "Approssimata", hint: "Posizione stimata o non disponibile", cls: "text-approx border-approx border-dashed", icon: "≈" },
};

export function ExistenceBadge({ v }: { v: Existence }) {
  const x = EXISTENCE_LABEL[v];
  return (
    <span title={x.hint} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-semibold ${x.cls}`}>
      <span aria-hidden>{x.icon}</span>
      {x.label}
    </span>
  );
}

export function PositionBadge({ v, missing }: { v: Position; missing?: boolean }) {
  const x = POSITION_LABEL[v];
  return (
    <span title={x.hint} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-semibold ${x.cls}`}>
      <span aria-hidden>{x.icon}</span>
      {missing ? "Posizione non disponibile" : x.label}
    </span>
  );
}
