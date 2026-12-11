"""Costruisce data/processed/photos.json e data/processed/photos/ dalle foto Commons scaricate.

Uso: python -I scripts/py/build_photos.py [--download]

- legge data/sources/photos/commons/commons-api.json (scripts/py/fetch_commons.py);
- applica le scelte di scripts/py/photos_curation.py (licenza, pertinenza, piano, luoghi);
- con --download scarica da Commons le immagini mancanti (1280 px e miniatura 330 px, misura standard di Commons) in
  data/sources/photos/commons/img/ (fonte immutabile), poi le copia in data/processed/photos/.
"""
import html
import json
import math
import re
import shutil
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import photos_curation as C  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "sources" / "photos" / "commons"
OUT = ROOT / "data" / "processed" / "photos.json"
OUT_IMG = ROOT / "data" / "processed" / "photos"
UA = "BolognaStationNavigator-build/0.1 (offline station map; data build script)"
FREE = re.compile(r"^(cc0|public domain|attribution|cc by(-sa)?( [0-9.]+)?( [a-z]+)?)$", re.I)
LICENSE_URL = {
    "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
}


def text(v):
    s = html.unescape(re.sub(r"<[^>]+>", " ", v or ""))
    return re.sub(r"\s+", " ", s).strip()


def dist_m(a, b):
    dx = (b[0] - a[0]) * 111_320 * math.cos(math.radians(a[1]))
    dy = (b[1] - a[1]) * 110_574
    return math.hypot(dx, dy)


def year_of(s):
    m = re.search(r"\b(1[89]\d\d|20\d\d)\b", s or "")
    return int(m.group(1)) if m else None


def download(url, dest):
    if dest.exists():
        return
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                dest.write_bytes(r.read())
            time.sleep(0.4)
            return
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            print(f"  riprovo {dest.name} ({e})")
            time.sleep(4 * (attempt + 1))


def main():
    raw = json.loads((SRC / "commons-api.json").read_text(encoding="utf-8"))
    pois = {p["id"] for p in json.loads((ROOT / "data" / "processed" / "pois.json").read_text(encoding="utf-8"))["pois"]}
    items, skipped = [], []
    for p in raw["pages"]:
        pid = p["pageid"]
        ii = (p.get("imageinfo") or [{}])[0]
        em = ii.get("extmetadata", {})
        g = lambda k: (em.get(k) or {}).get("value") or ""  # noqa: E731
        lic = text(g("LicenseShortName"))
        title = re.sub(r"\.(jpe?g|png)$", "", p["title"][5:], flags=re.I)
        desc = text(g("ImageDescription"))
        cat = p.get("_fromCategory") or ""
        date = text(g("DateTimeOriginal"))
        yr = year_of(date) or year_of(title)
        why = None
        if not FREE.match(lic):
            why = f"licenza non ammessa: {lic or 'assente'}"
        elif ii.get("mime") not in ("image/jpeg", "image/png"):
            why = f"formato {ii.get('mime')}"
        elif cat in C.EXCLUDE_CATEGORY:
            why = C.EXCLUDE_CATEGORY[cat]
        elif pid in C.EXCLUDE:
            why = C.EXCLUDE[pid]
        elif yr is not None and yr < C.MIN_YEAR:
            why = f"immagine storica ({yr})"
        if why:
            skipped.append({"pageid": pid, "title": title, "reason": why})
            continue

        # posizione: solo coordinate della fotocamera Commons vicine alla stazione
        coord, pos_src = None, None
        for c in p.get("coordinates") or []:
            cc = [round(c["lon"], 6), round(c["lat"], 6)]
            if dist_m(C.STATION_CENTER, cc) <= C.MAX_DIST_M:
                coord, pos_src = cc, "coordinate della fotocamera su Commons (spesso messe a mano)"
                break

        blob = " ".join([title, desc, cat])
        level = next((lv for rx, lv in C.LEVEL_RULES if rx.search(blob)), None)
        if level is None and (coord or re.search(r"Station building|stazione|station|bahnhof", blob, re.I)):
            level = "L0"  # foto di superficie: tutte le categorie non sotterranee sono al piano binari o all'esterno
        related = []
        for rx, kind in C.PLATFORM_RULES:
            for m in rx.finditer(blob):
                nums = range(int(m.group(1)), int(m.group(2)) + 1) if kind == "range" else [int(m.group(1))]
                for n in nums:
                    pid_poi = f"plat-{n}"
                    if pid_poi in pois and pid_poi not in related:
                        related.append(pid_poi)
        tags = {t for rx, t in C.TAG_RULES if rx.search(title + " " + desc)}  # la categoria è troppo generica per i tag
        if cat.endswith("Interior"):
            tags.add("atrio")
        tags = sorted(tags)

        big = ii.get("thumburl") or ii["url"]
        small = re.sub(r"/(\d+)px-", "/330px-", big) if "thumburl" in ii else big
        items.append({
            "id": f"ph-{pid}",
            "file": f"photos/{pid}.jpg",
            "thumb": f"photos/{pid}-t.jpg",
            "width": ii.get("thumbwidth") or ii.get("width"),
            "height": ii.get("thumbheight") or ii.get("height"),
            "title": title,
            "description": desc[:280],
            "author": text(g("Artist")) or "autore non indicato",
            "license": lic,
            "licenseUrl": g("LicenseUrl") or LICENSE_URL.get(lic),
            "sourceUrl": ii.get("descriptionurl"),
            "date": date[:40] or None,
            "year": yr,
            "level": level,
            "levelHow": "testo o categoria Commons" if level and level != "L0" else ("superficie (categoria Commons)" if level else None),
            "coord": coord,
            "position": "approximate" if coord else None,
            "positionSource": pos_src,
            "pois": related,
            "tags": tags,
            "existence": "secondary",
            "sources": ["commons"],
            "_big": big,
            "_small": small,
        })

    if "--download" in sys.argv:
        (SRC / "img").mkdir(exist_ok=True)
        for it in items:
            pid = it["id"][3:]
            download(it["_big"], SRC / "img" / f"{pid}.jpg")
            download(it["_small"], SRC / "img" / f"{pid}-t.jpg")
    OUT_IMG.mkdir(parents=True, exist_ok=True)
    missing = 0
    for it in items:
        pid = it["id"][3:]
        for suf in ("", "-t"):
            s = SRC / "img" / f"{pid}{suf}.jpg"
            if s.exists():
                shutil.copyfile(s, OUT_IMG / s.name)
            else:
                missing += 1
        del it["_big"], it["_small"]
    items.sort(key=lambda x: (x["coord"] is None, -(x["year"] or 0)))
    OUT.write_text(json.dumps({
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "Wikimedia Commons, " + ", ".join(raw["rootCategories"]) + f" (letto il {raw['fetched'][:10]})",
        "rules": "scripts/py/photos_curation.py",
        "items": items,
        "skipped": skipped,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    size = sum(f.stat().st_size for f in OUT_IMG.glob("*.jpg")) / 1e6
    print(f"{len(items)} foto ({sum(1 for i in items if i['coord'])} con posizione) -> {OUT.relative_to(ROOT)}; scartate {len(skipped)}; immagini {size:.1f} MB; mancanti {missing}")


if __name__ == "__main__":
    main()
