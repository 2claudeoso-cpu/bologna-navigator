import type { Asset, Level, Poi } from "../data/schema";
import { NON_EXISTENT_TRACKS } from "../data/schema";

/** Ricerca istantanea su POI e impianti, con sinonimi e regole sui numeri dei binari. */

export interface SearchItem {
  kind: "poi" | "asset";
  id: string; // per gli impianti: "asset:<id>"
  name: string;
  category: string;
  level: Level;
  hasPosition: boolean;
  poi?: Poi;
  asset?: Asset;
}

export interface SearchResult {
  items: SearchItem[];
  notices: Array<{ tone: "info" | "warn"; text: string }>;
}

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Sinonimo (normalizzato) → categorie. */
const SYNONYMS: Array<[string[], string[]]> = [
  [["bagno", "bagni", "wc", "toilette", "toilet", "toilets", "servizi igienici", "gabinetto", "restroom"], ["toilets"]],
  [["bar", "caffe", "caffetteria", "cafe", "coffee", "colazione"], ["cafe"]],
  [["mangiare", "ristorante", "ristorazione", "cibo", "food", "fast food", "pranzo", "cena", "pasticceria", "panino"], ["food", "cafe"]],
  [["biglietti", "biglietto", "biglietteria", "ticket", "tickets", "self service", "emettitrice"], ["tickets", "ticket_machine"]],
  [["farmacia", "parafarmacia", "medicine", "pharmacy"], ["pharmacy"]],
  [["deposito", "bagagli", "valigie", "valigia", "luggage", "deposito bagagli", "armadietti"], ["luggage"]],
  [["taxi", "tassi", "cab"], ["taxi"]],
  [["parcheggio", "parking", "kiss", "kiss and ride", "kiss ride"], ["parking"]],
  [["ingresso", "ingressi", "entrata", "uscita", "uscite", "entrance", "exit"], ["entrance"]],
  [["edicola", "giornali", "giornalaio", "libreria", "libri", "newsstand"], ["newsstand"]],
  [["supermercato", "minimarket", "market", "spesa", "alimentari"], ["market"]],
  [["tabacchi", "tabaccheria", "sigarette"], ["tobacco"]],
  [["bancomat", "atm", "prelievo", "contanti"], ["atm"]],
  [["cambio", "cambio valuta", "exchange"], ["money"]],
  [["sala blu", "assistenza", "disabili", "prm", "sedia a rotelle", "accessibilita"], ["assistance"]],
  [["attesa", "sala d attesa", "sala attesa", "waiting"], ["waiting"]],
  [["polizia", "polfer", "carabinieri", "police"], ["police"]],
  [["info", "informazioni", "totem", "desk", "information"], ["info"]],
  [["lounge", "freccia", "frecciaclub", "freccia club", "freccialounge"], ["lounge"]],
  [["ascensore", "ascensori", "lift", "elevator"], ["elevator"]],
  [["scala mobile", "scale mobili", "escalator"], ["escalator"]],
  [["negozio", "negozi", "shop", "shopping"], ["shop"]],
];

const TRACK_RE = /^(?:bin(?:ario)?\s*)?(\d{1,2})\s*(ovest|o|w|west|est|e|east)?$/;

function suffixOf(raw?: string): "Ovest" | "Est" | null {
  if (!raw) return null;
  return ["ovest", "o", "w", "west"].includes(raw) ? "Ovest" : "Est";
}

export function buildIndex(pois: Poi[], assets: Asset[]): SearchItem[] {
  const items: SearchItem[] = pois.map((p) => ({ kind: "poi", id: p.id, name: p.name, category: p.category, level: p.level, hasPosition: p.geometry !== null, poi: p }));
  for (const a of assets.filter((x) => x.type === "elevator")) {
    items.push({ kind: "asset", id: `asset:${a.id}`, name: a.name, category: "elevator", level: a.levels[0]!, hasPosition: true, asset: a });
  }
  return items;
}

const platformNum = (name: string) => name.match(/^Binario (\d+)( (Ovest|Est))?$/);

export function search(index: SearchItem[], query: string, limit = 30): SearchResult {
  const q = normalize(query);
  const notices: SearchResult["notices"] = [];
  if (!q) return { items: [], notices };

  // 1) numeri di binario
  const m = q.match(TRACK_RE);
  if (m) {
    const n = m[1]!;
    const suf = suffixOf(m[2]);
    if ((NON_EXISTENT_TRACKS as readonly string[]).includes(n)) {
      const why = Number(n) <= 15
        ? "I binari 12–15 non esistono più: sono stati rimossi per costruire la stazione Alta Velocità sotterranea."
        : "A Bologna Centrale non esistono binari dal 20 al 27. I binari AV sono 16, 17, 18 e 19.";
      notices.push({ tone: "warn", text: `Il binario ${n} non esiste. ${why}` });
      return { items: [], notices };
    }
    const rank = (x: SearchItem) => (x.name.endsWith("Ovest") ? 1 : x.name.endsWith("Est") ? 2 : 0);
    const plats = index.filter((x) => x.category === "platform" && platformNum(x.name)?.[1] === n).sort((a, b) => rank(a) - rank(b));
    const exact = suf ? plats.filter((x) => x.name.endsWith(suf)) : plats;
    if (!suf && n === "5") {
      notices.push({ tone: "warn", text: "Il binario 5 della stazione principale non risulta: RFI elenca solo il 5 Ovest. Ti mostro quello." });
    } else if (!suf && plats.length > 1) {
      notices.push({ tone: "warn", text: `Esistono ${plats.length} binari "${n}": ${plats.map((p) => p.name.replace("Binario ", "")).join(", ")}. Sono binari diversi: controlla il tabellone.` });
    }
    if (exact.length === 0 && plats.length === 0) {
      notices.push({ tone: "warn", text: `Nessun binario ${n}${suf ? " " + suf : ""} trovato a Bologna Centrale.` });
    }
    const items = [...exact];
    if (items.some((x) => !x.hasPosition)) notices.push({ tone: "info", text: "Alcuni binari esistono secondo RFI ma la loro posizione non è ancora mappata." });
    return { items, notices };
  }

  // 2) sinonimi → categorie
  const cats = new Set<string>();
  for (const [words, c] of SYNONYMS) {
    if (words.some((w) => q === w || q.startsWith(w + " ") || (w.length >= 4 && w.startsWith(q) && q.length >= 3))) c.forEach((x) => cats.add(x));
  }

  // 3) testo libero sul nome
  const tokens = q.split(" ");
  const scored: Array<[number, SearchItem]> = [];
  for (const it of index) {
    const name = normalize(it.name);
    let score = 0;
    if (cats.has(it.category)) score += 50;
    if (name === q) score += 100;
    else if (name.startsWith(q)) score += 60;
    else if (tokens.every((t) => name.includes(t))) score += 40;
    if (!score) continue;
    if (it.hasPosition) score += 5;
    if (it.poi?.existence === "official") score += 3;
    if (it.category === "shop") score -= 10;
    scored.push([score, it]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name, "it"));
  const items = scored.slice(0, limit).map(([, it]) => it);
  if (!items.length) notices.push({ tone: "info", text: `Nessun risultato per "${query.trim()}".` });
  return { items, notices };
}
