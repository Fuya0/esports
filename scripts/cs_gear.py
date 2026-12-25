"""Fetch missing product thumbnails from the labelled gear on CS2Settings profiles."""

from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import time
from urllib.robotparser import RobotFileParser
import warnings

from bs4 import BeautifulSoup, SoupStrainer
from PIL import Image
import requests


BASE = "https://cs2settings.com"
AGENT = "EsportsPlaybook/1.0"
PROFILE = re.compile(r"/players/[a-z0-9][a-z0-9-]{0,47}")
THUMBNAIL = re.compile(r"/api/uploads/products/[a-zA-Z0-9_-]{1,120}\.webp")
INDEX = Path(__file__).with_suffix(".json")
DEST = INDEX.parents[1] / "site" / "assets" / "gear"
KINDS = {"mouse", "mousepad", "monitor", "keyboard", "headset"}
# Some listings use a generic product shot, including a different color or revision.
SERIES = {
    ("keyboard", "Logitech G PRO X TKL"),
    ("headset", "HyperX Cloud Alpha S"),
    ("monitor", "ZOWIE XL2586X"),
    ("mousepad", "VAXEE PA INSANE"),
    ("mousepad", "Zowie Mousepad (Unreleased)"),
    ("mousepad", "Pulsar eS Saturn Pro Black"),
    ("mousepad", "Artisan Ninja FX Zero XSoft Black"),
    ("mousepad", "Unusual Way Sports GDX"),
    ("mouse", "ZOWIE EC2-DW Grey"),
}


def _products(html):
    # Each labelled product row links to a shop. Read its thumbnail only.
    page = BeautifulSoup(html, "html.parser", parse_only=SoupStrainer("a"))
    for image in page.select('img[src^="/api/uploads/products/"]'):
        path = image["src"]
        if not THUMBNAIL.fullmatch(path):
            continue
        labels = list(image.find_parent("a").stripped_strings)
        if len(labels) >= 2 and labels[0].lower() in KINDS:
            key = labels[0].lower(), labels[1]
            # The upstream "G Pro X" keyboard row links a headset. Use the
            # separately verified "G Pro X Keyboard" photo for that exact entry.
            if key == ("keyboard", "Logitech G Pro X") and "2dbb5ea5-370c-45d5-bb9a-eafabc3f581d" in path:
                path = "/api/uploads/products/e605ec4c-a1ef-401c-b388-0150254c0ed6-1775071525215.webp"
            yield key, path


def _check_image(data):
    if not data or len(data) > 320_000:
        return False
    try:
        with Image.open(BytesIO(data), formats=("WEBP",)) as img:
            if not (70 <= min(img.size) and max(img.size) <= 1024 and img.n_frames == 1):
                return False
            img.load()
            return bool(img.getbbox()) and sum(n > 0 for n in img.convert("L").histogram()) > 12
    except (OSError, ValueError, Image.DecompressionBombError):
        return False


def _profiles(players, missing):
    # Prefer a single profile containing several missing products.
    candidates = {}
    for player in players:
        url = player.get("source", "")
        path = url.removeprefix(BASE)
        if player["game"] == "cs2" and url.startswith(BASE) and PROFILE.fullmatch(path):
            candidates[path] = set(player.get("gear", {}).items())
    while candidates and missing:
        best = max(candidates, key=lambda key: len(candidates[key] & missing))
        selected = candidates.pop(best)
        if not selected & missing:
            break
        yield best
        missing -= selected


def _collect(players, limit, read):
    rows = json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else []
    stored = {(row["kind"], row["name"]): row for row in rows}
    missing = {(k, v) for p in players if p["game"] == "cs2"
               for k, v in p.get("gear", {}).items() if k in KINDS}
    missing -= {key for key, row in stored.items() if (DEST / row["file"]).is_file()}
    if not missing or limit <= 0:
        return 0

    DEST.mkdir(parents=True, exist_ok=True)
    added = 0
    tried = set()
    try:
        for i, path in enumerate(_profiles(players, missing.copy())):
            if i >= limit or len(tried) >= limit:
                break
            html = read(path, 1_500_000)
            if not html:
                continue
            for key, product in _products(html):
                if key not in missing or product in tried or len(tried) >= limit:
                    continue
                tried.add(product)
                data = read(product, 320_000)
                if not _check_image(data):
                    continue
                # Preserve the original WebP and use a content-stable local cache key.
                name = "cs-" + sha256(data).hexdigest()[:20] + ".webp"
                target = DEST / name
                if not target.is_file():
                    target.write_bytes(data)
                stored[key] = dict(kind=key[0], name=key[1], file=name, url=BASE + product)
                if key in SERIES:
                    stored[key]["series"] = True
                missing.remove(key)
                added += 1
    except (PermissionError, requests.RequestException) as exc:
        warnings.warn(f"Stopped CS2 thumbnail sync ({type(exc).__name__})")
    if added:
        encoded = json.dumps([stored[key] for key in sorted(stored)], ensure_ascii=False, indent=2)
        INDEX.write_text(encoded + "\n", encoding="utf-8", newline="\n")
    return added


def sync(players, limit=20):
    """Fill up to limit missing CS2 gear photos. Existing files work without a network."""
    with requests.Session() as session:
        session.headers["User-Agent"] = AGENT
        rules = None

        def get(path, cap):
            with session.get(BASE + path, timeout=(5, 10), allow_redirects=False, stream=True) as r:
                if r.status_code == 404:
                    return None
                r.raise_for_status()
                if r.status_code != 200:
                    return None
                data = bytearray()
                for block in r.iter_content(32768):
                    data.extend(block)
                    if len(data) > cap:
                        return None
                return bytes(data)

        def read(path, cap):
            nonlocal rules
            if rules is None:
                robots = get("/robots.txt", 200_000)
                if not robots:
                    raise PermissionError("Access rules unavailable")
                rules = RobotFileParser()
                rules.parse(robots.decode("utf-8", "replace").splitlines())
            delay = max(1, rules.crawl_delay(AGENT) or 0)
            if delay > 5 or not rules.can_fetch(AGENT, BASE + path):
                raise PermissionError("Respect site access rules")
            time.sleep(delay)
            return get(path, cap)

        return _collect(players, limit, read)
