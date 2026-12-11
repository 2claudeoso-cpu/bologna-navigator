/** Etichette e colori delle categorie di POI. */
export const CATEGORY: Record<string, { label: string; color: string; glyph: string }> = {
  platform: { label: "Binario", color: "var(--fs-blue)", glyph: "B" },
  entrance: { label: "Ingresso", color: "#2f855a", glyph: "↥" },
  toilets: { label: "Servizi igienici", color: "#0b4ea2", glyph: "WC" },
  tickets: { label: "Biglietteria", color: "#7a3fb8", glyph: "€" },
  ticket_machine: { label: "Biglietteria self", color: "#7a3fb8", glyph: "€" },
  cafe: { label: "Bar / caffè", color: "#a0522d", glyph: "☕" },
  food: { label: "Ristorazione", color: "#c0392b", glyph: "🍴" },
  pharmacy: { label: "Farmacia", color: "#1f8a4c", glyph: "+" },
  luggage: { label: "Deposito bagagli", color: "#55606e", glyph: "🧳" },
  taxi: { label: "Taxi", color: "#d4a000", glyph: "T" },
  parking: { label: "Parcheggio", color: "#2b6cb0", glyph: "P" },
  atm: { label: "Bancomat", color: "#4a5568", glyph: "€" },
  money: { label: "Cambio valuta", color: "#4a5568", glyph: "¤" },
  newsstand: { label: "Edicola", color: "#6b46c1", glyph: "N" },
  market: { label: "Minimarket", color: "#2f855a", glyph: "M" },
  tobacco: { label: "Tabacchi", color: "#4a5568", glyph: "T" },
  lounge: { label: "Lounge", color: "#9b2c2c", glyph: "F" },
  shop: { label: "Negozio", color: "#718096", glyph: "•" },
  assistance: { label: "Assistenza", color: "#0b4ea2", glyph: "♿" },
  waiting: { label: "Sala d'attesa", color: "#0b4ea2", glyph: "◫" },
  police: { label: "Polizia", color: "#1a365d", glyph: "P" },
  info: { label: "Informazioni", color: "#0b4ea2", glyph: "i" },
  elevator: { label: "Ascensore", color: "#0b4ea2", glyph: "⇅" },
  escalator: { label: "Scala mobile", color: "#2a7de1", glyph: "⤢" },
};

export const catInfo = (c: string) => CATEGORY[c] ?? { label: c, color: "#718096", glyph: "•" };
