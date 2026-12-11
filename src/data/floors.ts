import type { Level } from "./schema";

/**
 * Numero del piano mostrato all'utente al posto della quota in metri.
 * Fonte: tag `level` di OpenStreetMap (data/sources/notes.md, § livelli OSM): 0 binari, −1 sottopassaggi,
 * −2 Kiss&Ride, −3 hall AV, −4 binari AV. È la numerazione OSM, non una numerazione ufficiale RFI/GS.
 */
export const FLOOR: Record<Level, number> = { L0: 0, S: -1, K: -2, H: -3, AV: -4 };

/** "0", "−1", "−2"… con il segno meno tipografico. */
export const fmtFloor = (n: number) => (n < 0 ? `−${-n}` : String(n));

/** "piano 0", "piano −1"… */
export const floorLabel = (l: Level) => `piano ${fmtFloor(FLOOR[l])}`;
