"""Analizza la planimetria Grandi Stazioni con PyMuPDF.

Uso: python -I scripts/py/extract_pdf.py <pdf> <outdir>

Produce in <outdir>:
  page-N.png            render a 200 dpi (per controllo visivo)
  page-N.svg            export vettoriale della pagina
  page-N.text.json      span di testo con bbox (coordinate PDF, punti, origine in alto a sinistra)
  page-N.drawings.json  tracciati vettoriali (get_drawings) serializzati
  summary.json          conteggi, tipo pagina (vettoriale/raster), colori e larghezze più frequenti
"""
import json
import sys
from collections import Counter
from pathlib import Path

import pymupdf


def ser_item(it):
    op = it[0]
    pts = []
    for p in it[1:]:
        if isinstance(p, pymupdf.Point):
            pts.append([round(p.x, 2), round(p.y, 2)])
        elif isinstance(p, pymupdf.Rect):
            pts.append([round(p.x0, 2), round(p.y0, 2), round(p.x1, 2), round(p.y1, 2)])
        elif isinstance(p, pymupdf.Quad):
            pts.append([[round(q.x, 2), round(q.y, 2)] for q in (p.ul, p.ur, p.lr, p.ll)])
    return [op, pts]


def color_key(c):
    return None if c is None else "#%02x%02x%02x" % tuple(int(round(v * 255)) for v in c[:3])


def main(pdf_path: str, outdir: str):
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(pdf_path)
    summary = {"file": Path(pdf_path).name, "pages": doc.page_count, "metadata": doc.metadata, "pageInfo": []}
    for i, page in enumerate(doc, start=1):
        drawings = page.get_drawings()
        images = page.get_images(full=True)
        tdict = page.get_text("dict")
        spans = []
        for b in tdict["blocks"]:
            for line in b.get("lines", []):
                for s in line["spans"]:
                    if s["text"].strip():
                        spans.append({
                            "text": s["text"],
                            "bbox": [round(v, 2) for v in s["bbox"]],
                            "size": round(s["size"], 2),
                            "font": s["font"],
                            "color": "#%06x" % s["color"],
                            "dir": [round(v, 3) for v in line["dir"]],
                        })
        ser = []
        fills, strokes, widths = Counter(), Counter(), Counter()
        for d in drawings:
            fills[color_key(d.get("fill"))] += 1
            strokes[color_key(d.get("color"))] += 1
            widths[round(d.get("width") or 0, 2)] += 1
            ser.append({
                "type": d.get("type"),
                "fill": color_key(d.get("fill")),
                "stroke": color_key(d.get("color")),
                "width": d.get("width"),
                "closePath": d.get("closePath"),
                "layer": d.get("layer"),
                "rect": [round(v, 2) for v in d["rect"]],
                "items": [ser_item(it) for it in d["items"]],
            })
        img_cover = 0.0
        for img in images:
            for r in page.get_image_rects(img[0]):
                img_cover += r.get_area()
        page_area = page.rect.get_area()
        info = {
            "page": i,
            "size_pt": [round(page.rect.width, 2), round(page.rect.height, 2)],
            "rotation": page.rotation,
            "drawings": len(drawings),
            "drawing_items": sum(len(d["items"]) for d in drawings),
            "text_spans": len(spans),
            "images": len(images),
            "image_coverage": round(img_cover / page_area, 3) if page_area else 0,
            "kind": "vector" if len(drawings) > 50 and img_cover / page_area < 0.5 else "raster-or-mixed",
            "top_fills": fills.most_common(15),
            "top_strokes": strokes.most_common(15),
            "top_widths": widths.most_common(10),
            "ocg_layers": doc.layer_ui_configs() if i == 1 else None,
        }
        summary["pageInfo"].append(info)
        page.get_pixmap(dpi=200).save(out / f"page-{i}.png")
        (out / f"page-{i}.svg").write_text(page.get_svg_image(text_as_path=False), encoding="utf-8")
        (out / f"page-{i}.text.json").write_text(json.dumps(spans, ensure_ascii=False, indent=1), encoding="utf-8")
        (out / f"page-{i}.drawings.json").write_text(json.dumps(ser), encoding="utf-8")
    (out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=1, default=str))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
