"""Build the compact data bundle for the Metro Atlas site from a Metroportal public-data checkout.

Usage: python tools/build_data.py <path-to-metroportal-public-checkout> <site-dir>
"""
import csv, json, os, shutil, sys
from pathlib import Path

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
DATA = OUT / "data"
DATA.mkdir(parents=True, exist_ok=True)


def load(rel):
    with open(SRC / rel, encoding="utf-8") as f:
        return json.load(f)


def r(x, n=2):
    return None if x is None else round(x, n)


rankings = load("index/rankings.json")
metros = {m["id"]: m for m in load("index/metros.json")["data"]}
cats = load("index/category-scores.json")["data"]
skyline = {s["metroId"]: s for s in load("index/skyline.json")["data"]}
stats = load("index/stats.json")["data"]
comps = load("index/component-scores.json")["data"]
hotels_idx = load("index/hotels.json")["data"]
brands = load("index/brands.json")["data"]

cat_labels = {k: v["label"] for k, v in cats[0]["categories"].items()}

credits = list(csv.DictReader(open(SRC / "images/credits.csv", encoding="utf-8")))
img_by_subject = {}
for c in credits:
    img_by_subject.setdefault(c["subject"], []).append({
        "f": c["file"], "a": c["author"], "l": c["licence"], "lu": c["licenceUrl"], "s": c["source"],
    })

comp_by_metro = {}
for c in comps:
    comp_by_metro.setdefault(c["metroId"], []).append({
        "c": c["category"], "id": c["component"], "label": c["componentLabel"], "w": c["componentWeight"],
        "p": r(c["points"], 1), "obs": c["observed"], "rule": c["rule"], "ns": c["notScoredReason"],
    })

metro_out = []
for row in rankings["rankings"]:
    mid = row["id"]
    m = metros[mid]
    prof = load(f"index/profiles/{mid}.json")
    mm = prof.get("metropolitanMetrics", {})

    def metric(k):
        o = (mm.get(k) or {}).get("observation") or {}
        if o.get("value") is None:
            return None
        return {"v": o["value"], "u": o.get("unit"), "y": o.get("year"), "pub": o.get("publisher"), "url": o.get("url")}

    sk = skyline.get(mid, {})
    metro_out.append({
        "id": mid, "name": row["name"], "country": row["country"], "cc": m.get("countryCode"),
        "rank": row["rank"], "score": row["scoreTwoDecimals"], "popRank": row["populationRank"],
        "pop": m["population2025"], "pop2015": m["population2015"], "area": m["areaKm2"], "density": m["density"],
        "lat": m["latitude"], "lng": m["longitude"], "selection": row["selection"],
        "cityPop": m.get("cityProperPopulation"), "cityPopSrc": m.get("cityProperPopulationSource"),
        "cats": {k: v["score"] for k, v in row["categories"].items()},
        "sky": {"150": sk.get("completed150m"), "200": sk.get("completed200m"), "300": sk.get("completed300m")},
        "metrics": {k: metric(k) for k in ["metroGdp", "metroGdpPerCapita", "gawc", "airDestinations", "portTeu", "pm25", "visitorArrivals", "iccaMeetings"]},
        "airports": [{"n": a["name"], "iata": a.get("iata")} for a in prof["metro"].get("airports", [])],
        "heritage": [{"n": h["name"], "y": h.get("year"), "s": h.get("source")} for h in prof["metro"].get("heritage", [])],
        "unis": [{"n": u["name"], "rank": u["rank"], "s": u.get("source")} for u in (prof.get("universities") or {}).get("rows", [])],
        "components": comp_by_metro.get(mid, []),
        "links": m.get("links", {}),
        "img": (img_by_subject.get(mid) or [None])[0],
    })

hotels_out = [{
    "n": h["name"], "b": h["brandName"], "t": h["tier"], "st": h.get("status"), "m": h["metroId"],
    "loc": h.get("locality"), "lat": h.get("latitude"), "lng": h.get("longitude"), "url": h.get("url"),
} for h in hotels_idx]

brands_out = [{"key": b["key"], "n": b["name"], "t": b["tier"], "metros": b["metros"], "hotels": b["trackedHotels"]} for b in brands]

index_bundle = {
    "model": rankings["modelVersion"], "updated": rankings["dataUpdated"], "weights": rankings["weights"],
    "catLabels": cat_labels, "stats": stats, "metros": metro_out, "hotels": hotels_out, "brands": brands_out,
}

# Community
cat_all = load("community/catalogue.json")
entries = []
for e in cat_all["data"]:
    imgs = img_by_subject.get(e["id"].replace("tower-", "")) or img_by_subject.get(e["id"])
    entries.append({
        "id": e["id"], "k": e["kind"][0], "n": e["name"], "c": e["city"], "co": e["country"], "m": e["metro"],
        "h": e["height"], "y": e["year"], "f": e["fact"] if e["kind"] != "skyscrapers" else None,
        "s": e["source"], "v": e["votes"], "r": e["rank"], "sp": e["support"], "add": e["communityAddition"],
    })

# votes tables carry their own slug ids; map them to images
votes = {}
for scope in ["skyscrapers", "hotels", "investments", "2026-12"]:
    p = SRC / f"community/votes/{scope}.json"
    if not p.exists():
        continue
    v = load(f"community/votes/{scope}.json")
    votes[scope] = {
        "title": v["title"], "ballots": v["ballots"], "countedAt": v["countedAt"],
        "rows": [{"r": x["rank"], "id": x["id"], "n": x["name"], "c": x["city"], "co": x["country"], "v": x["votes"],
                  "sp": x["support"], "h": x.get("height"), "y": x.get("year"), "s": x.get("source"),
                  "img": (img_by_subject.get(x["id"]) or [None])[0]} for x in v["data"]],
    }

community_bundle = {
    "asOf": cat_all["asOf"], "edition": cat_all["catalogueEdition"], "entries": entries, "votes": votes,
    "rankings": load("community/rankings.json")["data"], "stats": load("community/stats.json")["data"],
    "methodology": load("community/methodology.json")["data"],
}

gallery = [{"subject": c["subject"], "name": c["subjectName"], "kind": c["kind"], "f": c["file"], "a": c["author"],
            "l": c["licence"], "lu": c["licenceUrl"], "s": c["source"]} for c in credits]

for name, obj in [("index.json", index_bundle), ("community.json", community_bundle), ("gallery.json", gallery)]:
    with open(DATA / name, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(name, os.path.getsize(DATA / name) // 1024, "KB")

# Copy images and the raw downloadable files (skip the multi-MB evidence registers; link to upstream instead)
shutil.copytree(SRC / "images", OUT / "images", dirs_exist_ok=True)
raw = OUT / "raw"
for rel in ["index/rankings.csv", "index/rankings.json", "index/metros.csv", "index/metros.json",
            "index/category-scores.csv", "index/component-scores.csv", "index/hotels.csv", "index/brands.csv",
            "index/skyline.csv", "index/methodology.md", "community/catalogue.csv", "community/skyscrapers.csv",
            "community/hotels.csv", "community/cities.csv", "community/rankings.csv", "images/credits.csv"]:
    dst = raw / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SRC / rel, dst)
print("done")
