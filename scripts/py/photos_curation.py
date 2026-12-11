"""Scelte sulle foto di Commons: quali servono a orientarsi e a cosa si riferiscono.

Regole (documentate anche in docs/piano-3d-interni.md):
- si scartano le foto fuori dalla stazione viaggiatori (deposito locomotive, cabine di segnalamento),
  le immagini storiche (prima del 1990), i dettagli tecnici senza valore di orientamento;
- la posizione viene SOLO dalle coordinate della fotocamera su Commons, se cadono entro MAX_DIST_M
  dal centro della stazione; resta `approximate` (le coordinate su Commons sono spesso messe a mano);
- piano e luoghi collegati (binari, atrio...) vengono SOLO da quello che dicono titolo, descrizione
  o categoria Commons; altrimenti restano vuoti. Nessuna posizione indovinata dal contenuto della foto.
"""
import re

STATION_CENTER = (11.3428, 44.5063)
MAX_DIST_M = 450

EXCLUDE_CATEGORY = {
    "Category:Bologna Centrale railway depot": "deposito locomotive, fuori dalla stazione viaggiatori",
    "Category:Bologna Centrale train station - Signal tower": "cabina di segnalamento, non accessibile ai viaggiatori",
}

# pageid -> motivo
EXCLUDE = {
    57388328: "coordinate a ~70 km e soggetto non pertinente (veicolo di servizio)",
    17818256: "soggetto: una carrozza, non la stazione",
    639049: "scrivania del dirigente, ambiente non accessibile",
    138089277: "dettaglio della linea aerea",
    138089278: "dettaglio della linea aerea",
    22350244: "dettaglio di un segnale",
    22808043: "dettaglio di un segnale",
    102455377: "dettaglio di un segnale",
    110025941: "cantiere del 2006, prima dell'apertura della stazione AV",
    21796214: "ripresa da un ponte a ~1,4 km",
    53079756: "soggetto incerto (scultura), non collegato alla stazione nella descrizione",
    175052443: "disegno storico (1875)",
    13295309: "immagine storica senza data",
    14611766: "cartolina storica (1871)",
    58025269: "dettaglio (estintori), non aiuta a orientarsi",
}
MIN_YEAR = 1990

# riconoscimento di piano e luoghi dal testo (titolo + descrizione + categoria)
LEVEL_RULES = [
    (re.compile(r"\b(AV|alta velocit|underground|sotterrane|Hochgeschwindigkeit|Tunnelbahnsteig)", re.I), "AV"),
]
PLATFORM_RULES = [
    # "binari 16 bis 19", "gleisen 16 bis 19", "binario 17"
    (re.compile(r"(?:binari|gleisen|gleise)\s+(1[6-9])\s+(?:bis|a|-)\s+(1[6-9])", re.I), "range"),
    (re.compile(r"\b(?:binario|bahnsteig|perron|platform)\s*(\d{1,2})\b", re.I), "single"),
]
TAG_RULES = [
    (re.compile(r"tabellon|display board|departure board|arrival", re.I), "tabellone"),
    (re.compile(r"scale mobili|escalator|rolltreppe", re.I), "scale mobili"),
    (re.compile(r"ingresso|entrance|eingang", re.I), "ingresso"),
    (re.compile(r"lobby|concourse|atrio|sala principale|hall|interior|dentro", re.I), "atrio"),
    (re.compile(r"perron|platform|binari|tracks|bahnsteig|gleis", re.I), "binari"),
    (re.compile(r"facciata|fabbricato|façade|facade|ingresso principale", re.I), "facciata"),
    (re.compile(r"piazzale|piazza", re.I), "piazzale"),
    (re.compile(r"lapide|gedenktafel|memorial|attentat|strage", re.I), "lapide 2 agosto"),
    (re.compile(r"caff|coffee|café|lavazza", re.I), "bar"),
]
