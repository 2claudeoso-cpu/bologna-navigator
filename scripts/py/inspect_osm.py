"""Riepilogo dei dati OSM rilevanti per la stazione (solo lettura, per docs/fonti.md).

Uso: python -I scripts/py/inspect_osm.py data/sources/osm/overpass.json > data/sources/osm/inspect.txt
"""
import json
import sys
from collections import Counter, defaultdict


def center(e):
    if "lat" in e:
        return e["lat"], e["lon"]
    if "geometry" in e:
        g = [p for p in e["geometry"] if p]
        return sum(p["lat"] for p in g) / len(g), sum(p["lon"] for p in g) / len(g)
    if "bounds" in e:
        b = e["bounds"]
        return (b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2
    return None, None


def fmt(e):
    t = e.get("tags", {})
    lat, lon = center(e)
    keys = ["name", "ref", "local_ref", "level", "layer", "indoor", "railway", "highway", "public_transport",
            "amenity", "shop", "conveying", "incline", "wheelchair", "entrance", "door", "repeat_on", "description", "note"]
    tag = " ".join(f"{k}={t[k]}" for k in keys if k in t)
    loc = f"{lat:.6f},{lon:.6f}" if lat else "?"
    return f"{e['type'][0]}{e['id']} @{loc} {tag}"


def main(path):
    d = json.load(open(path, encoding="utf-8"))
    els = d["elements"]
    print("fetched:", json.dumps({k: v for k, v in d["_fetched"].items() if k != "query"}))
    print("osm3s timestamp:", d.get("osm3s", {}).get("timestamp_osm_base"))

    def sect(title, pred):
        sel = [e for e in els if pred(e.get("tags", {}))]
        print(f"\n## {title} ({len(sel)})")
        for e in sorted(sel, key=lambda e: (e.get("tags", {}).get("level", ""), e.get("tags", {}).get("ref", ""))):
            print("  " + fmt(e))

    sect("railway=station / public_transport=station", lambda t: t.get("railway") == "station" or t.get("public_transport") == "station")
    sect("platform treni (railway=platform o public_transport=platform+train)",
         lambda t: t.get("railway") == "platform" or (t.get("public_transport") == "platform" and (t.get("train") == "yes" or t.get("railway") == "platform")))
    sect("railway=stop", lambda t: t.get("railway") == "stop")
    sect("elevator", lambda t: t.get("highway") == "elevator")
    sect("conveying (scale mobili / tappeti)", lambda t: "conveying" in t)
    sect("entrance / subway_entrance / train_station_entrance",
         lambda t: "entrance" in t or t.get("railway") in ("subway_entrance", "train_station_entrance"))
    sect("indoor=room/area con nome", lambda t: t.get("indoor") in ("room", "area") and "name" in t)
    sect("amenity/shop con livello",
         lambda t: ("amenity" in t or "shop" in t) and "level" in t)
    sect("toilets/ticket/taxi/police/left_luggage/waiting",
         lambda t: t.get("amenity") in ("toilets", "ticket_office", "taxi", "police", "left_luggage", "luggage_locker", "waiting_room")
         or t.get("shop") == "ticket" or t.get("railway") == "ticket_office" or t.get("vending") == "public_transport_tickets")

    print("\n## Conteggio per livello e tipo indoor/highway")
    byl = defaultdict(Counter)
    for e in els:
        t = e.get("tags", {})
        if "level" in t:
            k = t.get("indoor") and f"indoor={t['indoor']}" or t.get("highway") and f"highway={t['highway']}" or \
                t.get("amenity") and f"amenity={t['amenity']}" or t.get("shop") and "shop=*" or \
                t.get("railway") and f"railway={t['railway']}" or "other"
            byl[t["level"]][k] += 1
    for lvl in sorted(byl):
        print(f"  level={lvl}: " + ", ".join(f"{k}:{v}" for k, v in byl[lvl].most_common()))


if __name__ == "__main__":
    main(sys.argv[1])
