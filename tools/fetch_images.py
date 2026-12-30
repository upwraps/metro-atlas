"""Find freely licensed lead photos on Wikipedia / Wikimedia Commons for metros and towers.

Writes data/wiki-images.json: { subjectId: {u: thumbUrl, a: author, l: licence, lu: licenceUrl, s: filePage} }.
Images are hotlinked from upload.wikimedia.org; only Commons files with a CC or public-domain licence are kept.

Usage: python tools/fetch_images.py <site-dir> [max_towers]
"""
import html, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

SITE = Path(sys.argv[1])
MAX_TOWERS = int(sys.argv[2]) if len(sys.argv) > 2 else 200
UA = {"User-Agent": "MetroAtlas/1.0 (static open-data site build script)"}
OUT = SITE / "data" / "wiki-images.json"


def get(url, params):
    q = url + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(q, headers=UA), timeout=30) as r:
                return json.load(r)
        except Exception as e:  # retry politely on throttling
            print("  retry after error:", e, file=sys.stderr)
            time.sleep(5 + attempt * 10)
    print("  gave up on a batch", file=sys.stderr)
    return {}


def strip(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


FREE = re.compile(r"^(CC|Public domain|PD|CC0)", re.I)


def lead_files(titles):
    """Map requested title -> lead image file name (skip disambiguation pages)."""
    out = {}
    for i in range(0, len(titles), 20):
        chunk = titles[i:i + 20]
        d = get("https://en.wikipedia.org/w/api.php", {"action": "query", "titles": "|".join(chunk), "redirects": 1,
                                                       "prop": "pageimages|pageprops", "piprop": "name", "ppprop": "disambiguation"})
        q = d.get("query", {})
        back = {t: t for t in chunk}
        for n in q.get("normalized", []):
            back[n["to"]] = back.get(n["from"], n["from"])
        for r in q.get("redirects", []):
            back[r["to"]] = back.get(r["from"], r["from"])
        for p in q.get("pages", []):
            if p.get("missing") or "disambiguation" in (p.get("pageprops") or {}):
                continue
            if p.get("pageimage"):
                out[back.get(p["title"], p["title"])] = p["pageimage"]
        time.sleep(1.5)
    return out


def file_info(files):
    out = {}
    files = list(set(files))
    for i in range(0, len(files), 20):
        chunk = files[i:i + 20]
        d = get("https://commons.wikimedia.org/w/api.php", {"action": "query", "titles": "|".join("File:" + f for f in chunk),
                                                            "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": 1600})
        for p in d.get("query", {}).get("pages", []):
            ii = (p.get("imageinfo") or [None])[0]
            if not ii:
                continue  # not on Commons (e.g. local non-free file)
            md = ii.get("extmetadata", {})
            lic = strip(md.get("LicenseShortName", {}).get("value"))
            if not FREE.match(lic):
                continue
            out[p["title"].removeprefix("File:")] = {
                "u": ii.get("thumburl") or ii["url"], "a": strip(md.get("Artist", {}).get("value"))[:120] or "Unknown",
                "l": lic, "lu": md.get("LicenseUrl", {}).get("value") or "", "s": ii.get("descriptionurl"),
            }
        time.sleep(1.5)
    return out


idx = json.load(open(SITE / "data/index.json", encoding="utf-8"))
com = json.load(open(SITE / "data/community.json", encoding="utf-8"))
gal = json.load(open(SITE / "data/gallery.json", encoding="utf-8"))
have = {g["subject"] for g in gal}

wanted = {}  # subject id -> candidate titles
CITY_TITLE = {"new-york": "New York City", "paris": "Paris", "london": "London", "los-angeles": "Los Angeles", "sao-paulo": "São Paulo",
              "mexico-city": "Mexico City", "rio-de-janeiro": "Rio de Janeiro", "ho-chi-minh-city": "Ho Chi Minh City", "kuala-lumpur": "Kuala Lumpur"}
for m in idx["metros"]:
    if m["id"] in have:
        continue
    wanted[m["id"]] = [CITY_TITLE.get(m["id"], m["name"]), f"{m['name']}, {m['country']}"]

towers = sorted([e for e in com["entries"] if e["k"] == "s" and e["h"] and e["id"] not in have], key=lambda e: -e["h"])[:MAX_TOWERS]
voted = [e for e in com["entries"] if e["v"] and e["id"] not in have]
for e in towers + voted:
    wanted.setdefault(e["id"], [e["n"], f"{e['n']} ({e['c']})"])

print("subjects without photos:", len(wanted))
primary = lead_files([t[0] for t in wanted.values()])
fallback = lead_files([t[1] for k, t in wanted.items() if t[0] not in primary])
files = {}
for k, t in wanted.items():
    f = primary.get(t[0]) or fallback.get(t[1])
    if f and not re.search(r"\.(svg|gif)$", f, re.I) and not re.search(r"(flag|logo|coat_of_arms|seal|map|locator)", f, re.I):
        files[k] = f
info = file_info(files.values())
result = {k: info[f] for k, f in files.items() if f in info}
OUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print("found", len(result), "free images; metros:", sum(1 for k in result if k in {m['id'] for m in idx['metros']}))
