# Metro Atlas

An interactive explorer for the open data behind the [Metropolitan Prestige Index](https://mp.vstxx.com/) and Metroportal Community, built from [vstxx/metroportal-public](https://github.com/vstxx/metroportal-public).

The original repository publishes the data as CSV and JSON files. This site makes the data browsable:

- **Re-weight the index.** Eight sliders control the category weights. A skyline chart with one tower per metro and the ranking table reorder live, and the weights are saved in the URL so you can share them.
- **Metro profiles** for all 51 metros: score breakdown down to each component and its rule, population, GDP, air links, skyline counts, hotels, universities and World Heritage sites.
- **Compare** any two metros on a radar chart and in a table of differences.
- **Skyscraper database** of 5,158 towers with search, filters, sorting, a completions histogram, photos and sources.
- **Hotels**: 638 hotels and 57 brands, filterable by metro, tier and brand.
- **Community votes** with support bars and photos.
- **Downloads** of the main CSV files, plus licences and credits.
- **Photos everywhere:** every metro and a few hundred towers have a photo, credited with author and licence.
- **Appearance:** OLED, Graphite and Light themes with six accent colours, matching the Metroportal research site, plus a reduce-motion switch.

The site is plain HTML, CSS and JavaScript with no build step and no tracking. Page changes use smooth view transitions, images fade in as they load, and it works on mobile.

## Updating the data

```sh
git clone --depth 1 https://github.com/vstxx/metroportal-public /tmp/mp
python tools/build_data.py /tmp/mp .
```

This regenerates `data/*.json`, `images/` and `raw/`.

`data/wiki-images.json` lists extra photos: the lead images of the matching Wikipedia articles, kept only when the Commons file is under a CC or public-domain licence. `tools/fetch_images.py` rebuilds it. Wikimedia throttles anonymous scripts, so run it slowly or from a browser session.

## Run locally

```sh
python -m http.server 8000
```

Then open http://localhost:8000.

## Licences

Metro Atlas is an independent project. It is not affiliated with Metroportal.

- Index data © Metroportal, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit: Metroportal, Metropolitan Prestige Index, https://mp.vstxx.com/.
- Community catalogue data (towers, hotels, cities) is under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), mostly adapted from Wikipedia. The reshaped copies in `data/` are shared under the same licence.
- Photos come from Wikimedia Commons, each under its own licence: mirror copies are listed in `images/credits.csv`, the rest in `data/wiki-images.json` and are shown from Wikimedia's servers. Every photo is credited where it appears.
- The colour themes follow the Metroportal research site; Metro Atlas uses its own name and logo.
- The data was reshaped into compact bundles for this site. Custom rankings are recomputed from the published category scores.
- Site code (HTML, CSS, JS, `tools/`) is under the MIT licence.
