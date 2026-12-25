"""Build the browser's media index from verified local files and their source manifests."""

import argparse
from collections import Counter
import importlib
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

from refresh import GEAR, check, load, save, valid_text

SCRIPTS = Path(__file__).resolve().parent
SITE = SCRIPTS.parent / "site"
ASSETS = SITE / "assets"
INDEX = SITE / "media.js"
PHOTO_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,145}\.webp")
GEAR_LISTS = ("catalog", "cs_gear", "arena_gear")


def key(kind, name):
    name = unicodedata.normalize("NFKC", name).strip().lower()
    name = re.sub(r"(\d)\s*[×x*]\s*(?=\d)", r"\1x", name)
    return kind, re.sub(r"(\d)\s+hz\b", r"\1hz", name)


def read_manifest(stem, default):
    path = SCRIPTS / (stem + ".json")
    return json.loads(path.read_text(encoding="utf8")) if path.is_file() else default


def validate_link(url):
    endpoint = urlsplit(url)
    check(endpoint.scheme == "https" and endpoint.hostname and not endpoint.username
          and not endpoint.password and valid_text(url, 850), "Bad photo credit")


def valid_asset(path):
    if not PHOTO_NAME.fullmatch(path.name) or path.is_symlink() or not path.is_file():
        return False
    if not 256 < path.stat().st_size <= 1_200_000:
        return False
    with path.open("rb") as f:
        head = f.read(16)
    return head.startswith(b"RIFF") and head[8:15] == b"WEBPVP8"


def compile_index(players):
    portraits = {}
    credits = read_manifest("portraits", {})
    wanted = {}
    for p in players:
        slug = p["id"]
        if valid_asset(ASSETS / "players" / (slug + ".webp")):
            if slug in credits:
                validate_link(credits[slug])
            portraits[slug] = credits.get(slug, "")
        p["avatar"] = slug in portraits
        for kind, name in p["gear"].items():
            wanted.setdefault(key(kind, name), name)

    photos = {}
    for stem in GEAR_LISTS:
        for item in read_manifest(stem, []):
            kind, name = item["kind"], item["name"]
            match = key(kind, name)
            if match not in wanted:
                continue
            check(kind in GEAR and valid_text(name), "Unknown product")
            check(PHOTO_NAME.fullmatch(item["file"]), "Unsafe image path")
            validate_link(item["url"])
            check(valid_asset(ASSETS / "gear" / item["file"]), "Missing or corrupt " + item["file"])
            series = item.get("series", False)
            check(type(series) is bool, "Invalid product variant marker")
            if match in photos and (series or not photos[match].get("series")):
                continue
            row = dict(kind=kind, name=wanted[match], file=item["file"], url=item["url"])
            if series:
                row["series"] = True
            photos[match] = row

    rows = [photos[k] for k in sorted(photos)]
    print(f"Photos: {len(portraits)}/{len(players)} portraits, {len(rows)}/{len(wanted)} gear, "
          f"{sum(bool(r.get('series')) for r in rows)} series references")
    print("Products by category:", dict(Counter(p["kind"] for p in rows)))
    return {"portraits": portraits, "gear": rows}


def sync(players, source):
    # Every provider writes only validated images. A missing source keeps the previous files.
    modules = ["portraits"]
    if source in ("all", "cs2"):
        modules.append("cs_gear")
    if source in ("all", "arena"):
        modules.append("arena_gear")
    for name in modules:
        try:
            count = importlib.import_module(name).sync(players, limit=20)
            print(f"{name}: +{count}")
        except Exception as error:
            print(f"::warning::{name}: {type(error).__name__}. Keeping cached images.")


def main():
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--sync", choices=["all", "cs2", "arena"])
    args = parser.parse_args()
    players = load()
    if args.sync:
        sync(players, args.sync)
    flags = [p.get("avatar", True) for p in players]
    manifest = compile_index(players)
    encoded = "window.PLAYBOOK_MEDIA = " + json.dumps(manifest, ensure_ascii=False, indent=2) + ";\n"
    if args.check:
        check(flags == [p["avatar"] for p in players], "Stale portrait flags")
        check(INDEX.read_text(encoding="utf8") == encoded, "Stale image index")
    else:
        save(players)
        INDEX.write_text(encoded, encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
