"""Scarica da Wikimedia Commons l'elenco delle foto della stazione, con licenze e attribuzioni.

Uso: python -I scripts/py/fetch_commons.py   (poi: python -I scripts/py/build_photos.py --download)

- Legge `Category:Bologna Centrale train station` (e sottocategorie fino a MAX_DEPTH) con l'API
  MediaWiki e salva la risposta grezza in data/sources/photos/commons/commons-api.json
  (immutabile come le altre fonti: per aggiornare si rilancia e si annota la data in notes.md).
- Le immagini (solo quelle scelte, con licenza libera) le scarica build_photos.py --download.

Licenze ammesse: CC0, pubblico dominio, CC BY e CC BY-SA (qualsiasi versione). Sempre con autore,
licenza e link alla pagina del file, come chiedono le licenze.
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "data" / "sources" / "photos" / "commons"
API = "https://commons.wikimedia.org/w/api.php"
UA = "BolognaStationNavigator-build/0.1 (offline station map; data build script)"
ROOT_CATS = ["Category:Bologna Centrale train station"]
MAX_DEPTH = 2
# sottocategorie fuori tema (treni in sé, eventi): non mostrano la stazione per orientarsi
SKIP_CAT = re.compile(r"(locomotive|rolling stock|trains? (at|in)|ETR|Frecciarossa|Italo|massacre|strage|memorial|bombing)", re.I)
FREE = re.compile(r"^(cc0|public domain|pd|cc by(-sa)? [0-9.]+( [a-z]+)?|cc by(-sa)?)$", re.I)


def get(params):
    params = {**params, "format": "json", "formatversion": "2"}
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001 - rete: si riprova
            if attempt == 3:
                raise
            print(f"  riprovo ({e})")
            time.sleep(3 * (attempt + 1))


def members(cat):
    out, cont = [], {}
    while True:
        d = get({"action": "query", "list": "categorymembers", "cmtitle": cat, "cmlimit": "500", "cmtype": "file|subcat", **cont})
        out += d["query"]["categorymembers"]
        if "continue" not in d:
            return out
        cont = d["continue"]
        time.sleep(0.5)


def collect():
    files, cats, seen = {}, [], set()
    queue = [(c, 0) for c in ROOT_CATS]
    while queue:
        cat, depth = queue.pop(0)
        if cat in seen:
            continue
        seen.add(cat)
        cats.append(cat)
        for m in members(cat):
            if m["ns"] == 14:
                if depth + 1 <= MAX_DEPTH and not SKIP_CAT.search(m["title"]):
                    queue.append((m["title"], depth + 1))
            elif m["ns"] == 6:
                files.setdefault(m["title"], cat)
        time.sleep(0.3)
    return files, cats


def info(titles):
    pages = []
    for i in range(0, len(titles), 40):
        chunk = titles[i : i + 40]
        d = get({
            "action": "query", "titles": "|".join(chunk),
            "prop": "imageinfo|coordinates|categories",
            "iiprop": "url|size|mime|extmetadata|timestamp", "iiurlwidth": "1280",
            "iiextmetadatafilter": "LicenseShortName|License|Artist|Credit|DateTimeOriginal|ImageDescription|GPSLatitude|GPSLongitude|UsageTerms|AttributionRequired|Copyrighted",
            "iiextmetadatalanguage": "it",
            "coprop": "type|dim", "coprimary": "all", "colimit": "max",
            "cllimit": "max",
        })
        pages += d["query"]["pages"]
        time.sleep(0.5)
    return pages


def license_of(p):
    em = (p.get("imageinfo") or [{}])[0].get("extmetadata", {})
    return (em.get("LicenseShortName", {}).get("value") or "").strip()


def download(url, dest):
    if dest.exists():
        return dest.stat().st_size
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=90) as r:
        data = r.read()
    dest.write_bytes(data)
    time.sleep(0.4)
    return len(data)


def thumb(url_1280, width):
    # le miniature di Commons hanno la forma .../thumb/a/ab/Nome.jpg/1280px-Nome.jpg
    return re.sub(r"/(\d+)px-", f"/{width}px-", url_1280)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    raw = OUT_DIR / "commons-api.json"
    if "--images" not in sys.argv or not raw.exists():
        files, cats = collect()
        print(f"{len(files)} file in {len(cats)} categorie")
        pages = info(sorted(files))
        for p in pages:
            p["_fromCategory"] = files.get(p["title"])
        raw.write_text(json.dumps({
            "fetched": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "api": API, "rootCategories": ROOT_CATS, "maxDepth": MAX_DEPTH, "categories": cats, "pages": pages,
        }, ensure_ascii=False, indent=1), encoding="utf-8")
    d = json.loads(raw.read_text(encoding="utf-8"))
    pages = d["pages"]
    free = [p for p in pages if FREE.match(license_of(p)) and (p.get("imageinfo") or [{}])[0].get("mime") in ("image/jpeg", "image/png")]
    print(f"licenza libera ammessa: {len(free)} su {len(pages)}")
    if "--images" in sys.argv:
        img = OUT_DIR / "img"
        img.mkdir(exist_ok=True)
        tot = 0
        for p in free:
            ii = p["imageinfo"][0]
            big = ii.get("thumburl") or ii["url"]
            tot += download(big, img / f"{p['pageid']}.jpg")
            tot += download(thumb(big, 320) if "thumburl" in ii else big, img / f"{p['pageid']}-t.jpg")
        print(f"immagini: {tot / 1e6:.1f} MB in {img.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
