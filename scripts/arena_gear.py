"""Cache missing product photos from the five public EsportSettings directories.

Only full model names in the same category can auto-match. The JSON index also
contains manually checked color variants, labelled family photos and a few
manufacturer images. Never replace these with an approximate automatic match.
"""
from io import BytesIO
import json
from pathlib import Path
import re
import time
from urllib.robotparser import RobotFileParser
import warnings

from bs4 import BeautifulSoup, SoupStrainer
import httpx
from PIL import Image


AGENT = "EsportsPlaybook/1.0"
BASE = "https://esportsettings.com"
KINDS = ("mouse", "keyboard", "headset", "monitor", "mousepad")
PHOTO = re.compile(r"/assets/img/products/([a-z0-9][a-z0-9_-]{0,88})\.(?:png|webp|jpe?g)")
INDEX = Path(__file__).with_suffix(".json")
DEST = INDEX.parents[1] / "site" / "assets" / "gear"


def _models(body):
    page = BeautifulSoup(body, "html.parser", parse_only=SoupStrainer("div", id="dbGrid"))
    for card in page.select(".pcard"):
        brand = card.select_one(".pcard-brand")
        title = card.select_one('h3 a[href^="/product/"]')
        img = card.select_one('.p-media > img[src^="/assets/img/products/"]')
        if not (brand and title and img and PHOTO.fullmatch(img["src"])):
            continue
        name = " ".join((*brand.stripped_strings, *title.stripped_strings))
        # The catalog currently shows the red mat for both the red and black entries.
        if name.casefold() == "pulsar es saturn pro black":
            continue
        if name.lower().startswith("custom ") or img.get("alt", "").casefold() != name.casefold():
            continue
        yield name.casefold(), img["src"]


def _encode(data):
    with Image.open(BytesIO(data), formats=("PNG", "WEBP", "JPEG")) as image:
        if min(image.size) < 64 or max(image.size) > 4096 or getattr(image, "n_frames", 1) != 1:
            raise ValueError("Unexpected product image dimensions")
        image.thumbnail((420, 420), Image.Resampling.LANCZOS)
        thumb = image.convert("RGBA")
        if not thumb.getbbox() or len(set(thumb.convert("L").tobytes())) < 16:
            raise ValueError("Empty product image")
        output = BytesIO()
        thumb.save(output, "WEBP", quality=84, method=5)
        return output.getvalue()


def _collect(players, limit, read):
    saved = json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else []
    entries = {(row["kind"], row["name"].casefold()): row for row in saved}
    covered = {key for key, row in entries.items() if (DEST / row["file"]).is_file()}
    cs = INDEX.with_name("cs_gear.json")
    if cs.exists():
        covered.update((r["kind"], r["name"].casefold()) for r in json.loads(cs.read_text(encoding="utf-8"))
                       if not r.get("series") and (DEST / r["file"]).is_file())
    models = {(k, v.casefold()): v for p in players for k, v in p["gear"].items() if k in KINDS}
    missing = models.keys() - covered
    if not missing or limit <= 0:
        return 0

    DEST.mkdir(parents=True, exist_ok=True)
    tried = set()
    added = 0
    try:
        for kind in KINDS:
            if not any(k == kind for k, _ in missing) or len(tried) >= limit:
                continue
            listing = read(f"/database/{kind}/", 1_000_000)
            if not listing:
                continue
            for model, src in _models(listing):
                key = (kind, model)
                if key not in missing or src in tried:
                    continue
                if len(tried) >= limit:
                    break
                tried.add(src)
                body = read(src, 4_000_000)
                if not body:
                    continue
                try:
                    output = _encode(body)
                except (OSError, ValueError, Image.DecompressionBombError):
                    continue
                name = "arena-" + PHOTO.fullmatch(src)[1].replace("_", "-") + ".webp"
                path = DEST / name
                if not path.is_file():
                    path.write_bytes(output)
                entries[key] = dict(kind=kind, name=models[key], file=name, url=BASE + src)
                added += 1
    finally:
        if added:
            rows = [entries[key] for key in sorted(entries)]
            INDEX.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n",
                             encoding="utf-8", newline="\n")
    return added


def sync(players, limit=20):
    """Bounded, serial catalog update. Retain all earlier successful matches."""
    if limit <= 0:
        return 0
    with httpx.Client(http2=True, headers={"User-Agent": AGENT},
                      timeout=httpx.Timeout(12, connect=6), follow_redirects=False) as session:
        robots = RobotFileParser()

        def read(path, maximum):
            if path != "/robots.txt":
                if not robots.can_fetch(AGENT, BASE + path):
                    return None
                time.sleep(max(1.25, robots.crawl_delay(AGENT) or 0))
            with session.stream("GET", BASE + path) as response:
                if response.status_code in (401, 403, 429, 451):
                    raise PermissionError(f"EsportSettings HTTP {response.status_code}")
                if response.status_code != 200:
                    return None
                data = bytearray()
                for chunk in response.iter_bytes(32768):
                    data.extend(chunk)
                    if len(data) > maximum:
                        return None
                return bytes(data)

        try:
            rules = read("/robots.txt", 250_000)
            if rules:
                robots.parse(rules.decode("utf-8").splitlines())
                if (robots.crawl_delay(AGENT) or 0) <= 5:
                    return _collect(players, limit, read)
        except (httpx.HTTPError, PermissionError, UnicodeDecodeError) as exc:
            warnings.warn(f"EsportSettings photo sync stopped ({type(exc).__name__})")
    return 0
