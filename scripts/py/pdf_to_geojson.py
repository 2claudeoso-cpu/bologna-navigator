"""Converte i tracciati vettoriali della planimetria GS in GeoJSON (coordinate locali PDF).

Uso: python -I scripts/py/pdf_to_geojson.py <drawings.json> <text.json> <out.geojson>

Sistema di coordinate: CRS locale "gs-pdf-pt": x = punti PDF verso destra, y = -punti PDF
(asse invertito per avere il nord grafico in alto). NON è georeferenziato: la planimetria è
schematica (vedi docs/fonti.md, sezione scala). Proporzioni del disegno mantenute 1:1.

Ogni feature ha: style (fill/stroke/width), class (euristica per stile, da verificare a vista),
source="GS ART106_BOC_PT.pdf".
"""
import json
import sys

# Classi euristiche per stile, ricavate dal confronto PNG/legenda. Da rivedere manualmente.
CLASSES = [
    (lambda d: d["fill"] == "#c4c5c2", "locale"),             # blocchi grigi: locali/edifici
    (lambda d: d["fill"] == "#ff0000", "evidenza-rossa"),     # tratteggi rossi attorno a icone
    (lambda d: d["fill"] in ("#3263b7", "#0060f0", "#ffffff") and d["rect"][2] - d["rect"][0] < 30, "icona"),
    (lambda d: d["stroke"] == "#000000" and (d["width"] or 0) >= 1.4, "sottopassaggio-tratteggio"),
    (lambda d: d["stroke"] == "#0c1f3e" and (d["width"] or 0) >= 3, "perimetro-stazione"),
    (lambda d: d["stroke"] == "#bdd3dc", "binario"),
    (lambda d: d["stroke"] == "#0c1f3e", "linea-struttura"),
]


def classify(d):
    for pred, name in CLASSES:
        try:
            if pred(d):
                return name
        except Exception:  # noqa: BLE001
            pass
    return "altro"


def pt(p):
    return [p[0], -p[1]]


def items_to_geoms(d):
    lines, polys = [], []
    cur = []
    for op, pts in d["items"]:
        if op == "l":
            a, b = pts
            if cur and cur[-1] == pt(a):
                cur.append(pt(b))
            else:
                if len(cur) > 1:
                    lines.append(cur)
                cur = [pt(a), pt(b)]
        elif op == "c":  # bezier: approssimo con estremi (curve brevi: angoli arrotondati)
            a, _c1, _c2, b = pts
            if cur and cur[-1] == pt(a):
                cur.append(pt(b))
            else:
                if len(cur) > 1:
                    lines.append(cur)
                cur = [pt(a), pt(b)]
        elif op == "re":
            x0, y0, x1, y1 = pts[0]
            polys.append([[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1], [x0, -y0]])
        elif op == "qu":
            q = [pt(p) for p in pts[0]]
            polys.append(q + [q[0]])
    if len(cur) > 1:
        lines.append(cur)
    if d.get("fill") and not polys:
        for ln in lines:
            if len(ln) >= 3:
                polys.append(ln + ([ln[0]] if ln[0] != ln[-1] else []))
        lines = [] if polys else lines
    return lines, polys


def main(drawings_path, text_path, out_path):
    drawings = json.load(open(drawings_path, encoding="utf-8"))
    texts = json.load(open(text_path, encoding="utf-8"))
    feats = []
    for i, d in enumerate(drawings):
        cls = classify(d)
        props = {"id": f"gs-d{i}", "class": cls, "fill": d["fill"], "stroke": d["stroke"], "width": d["width"],
                 "source": "GS ART106_BOC_PT.pdf"}
        lines, polys = items_to_geoms(d)
        if polys:
            feats.append({"type": "Feature", "properties": props, "geometry": {"type": "MultiPolygon", "coordinates": [[p] for p in polys]}})
        if lines:
            feats.append({"type": "Feature", "properties": props, "geometry": {"type": "MultiLineString", "coordinates": lines}})
    seen = set()
    for t in texts:
        key = (t["text"], tuple(t["bbox"]))
        if key in seen:
            continue
        seen.add(key)
        x0, y0, x1, y1 = t["bbox"]
        feats.append({"type": "Feature", "properties": {"class": "etichetta", "text": t["text"], "size": t["size"], "color": t["color"],
                                                         "source": "GS ART106_BOC_PT.pdf"},
                      "geometry": {"type": "Point", "coordinates": [(x0 + x1) / 2, -(y0 + y1) / 2]}})
    fc = {"type": "FeatureCollection", "crs_note": "locale gs-pdf-pt (x=pt, y=-pt), non georeferenziato", "features": feats}
    json.dump(fc, open(out_path, "w", encoding="utf-8"), ensure_ascii=False)
    from collections import Counter
    print(len(feats), "feature;", Counter(f["properties"]["class"] for f in feats).most_common())


if __name__ == "__main__":
    main(*sys.argv[1:])
