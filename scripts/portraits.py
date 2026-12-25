"""Synchronize locally hosted portraits from the two public roster providers."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
from pathlib import Path
import re
import time
from urllib.robotparser import RobotFileParser
import warnings

import httpx
from PIL import Image, ImageStat


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site" / "assets" / "players"
MANIFEST = Path(__file__).with_name("portraits.json")
CS = "https://cs2settings.com"
ARENA = "https://esportsettings.com"
AGENT = "EsportsPlaybook/1.0"
SOURCE = {
    CS: (re.compile(r"https://cs2settings\.com/players/([a-z0-9-]{1,48})"), "/images/players/{}.webp"),
    ARENA: (re.compile(r"https://esportsettings\.com/player/([a-z0-9-]{1,48})/"), "/assets/img/players/{}.png"),
}
# The league tables serve generic silhouettes for these line-ups. Their
# same-handle CS2 profiles on EsportSettings have matching player portraits.
CS_ALTERNATES = frozenset("dementor fame hobbit jboen jorko l1hang magisk matys neityu syph0 tak".split())


def candidate(player):
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,78}", player["id"]):
        return
    host = CS if player["game"] == "cs2" else ARENA
    pattern, template = SOURCE[host]
    match = pattern.fullmatch(player["source"])
    if match:
        if host == CS and match[1] in CS_ALTERNATES:
            host, template = ARENA, SOURCE[ARENA][1]
        return host, template.format(match[1])


def thumbnail(data):
    """Reject broken files, unexpected formats, tiny icons and blank silhouettes."""
    with Image.open(io.BytesIO(data), formats=("WEBP", "PNG", "JPEG")) as im:
        if not (96 <= min(im.size) and max(im.size) <= 2048 and .6 <= im.width/im.height <= 1.5):
            raise ValueError("Invalid portrait size")
        if getattr(im, "is_animated", False):
            raise ValueError("Animated image")
        image = im.convert("RGBA")
        colors = image.getcolors(maxcolors=80)
        if colors or max(ImageStat.Stat(image).stddev[:3]) < 12:
            raise ValueError("Placeholder")
        image.thumbnail((288, 288), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        image.save(out, "WEBP", quality=86, method=5)
        return out.getvalue()


def _fetch(host, pending):
    rules = RobotFileParser()
    results = {}
    failures = 0
    with httpx.Client(http2=True, headers={"User-Agent": AGENT}, timeout=12, follow_redirects=False) as client:
        robots = client.get(host + "/robots.txt")
        if robots.status_code != 200:
            return results
        rules.parse(robots.text.splitlines())
        delay = max(1.25, rules.crawl_delay(AGENT) or 0)
        if delay > 10:
            return results
        for key, path in pending:
            url = host + path
            if not rules.can_fetch(AGENT, url):
                continue
            time.sleep(delay)
            try:
                with client.stream("GET", url) as response:
                    if response.status_code in {401, 403, 429, 451}:
                        break
                    if response.status_code == 404:
                        continue
                    if response.status_code != 200 or not response.headers.get("content-type", "").startswith("image/"):
                        raise ValueError("Unexpected portrait response")
                    data = bytearray()
                    for chunk in response.iter_bytes(65536):
                        data.extend(chunk)
                        if len(data) > 3_000_000:
                            raise ValueError("Oversized image")
                results[key] = (url, thumbnail(data))
                failures = 0
                if len(results) % 20 == 0:
                    print(f"Portraits {host}: {len(results)}", flush=True)
            except (httpx.HTTPError, OSError, ValueError, Image.DecompressionBombError) as exc:
                warnings.warn(f"Skipped portrait {key} ({type(exc).__name__})")
                failures += 1
                if failures >= 4:
                    break
    return results


def sync(players, limit=20):
    """Fill missing portraits only. Return the number of files added."""
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text(encoding="utf8")) if MANIFEST.exists() else {}
    queues = {host: [] for host in SOURCE}
    for player in players:
        if limit <= 0:
            break
        source = candidate(player)
        if not source or (OUT / (player["id"] + ".webp")).exists():
            continue
        host, path = source
        queues[host].append((player["id"], path))
        limit -= 1
    pending = {}
    with ThreadPoolExecutor(max_workers=2) as executor:
        jobs = [executor.submit(_fetch, host, queue) for host, queue in queues.items() if queue]
        for job in jobs:
            try:
                pending.update(job.result())
            except (httpx.HTTPError, OSError, ValueError) as exc:
                warnings.warn(f"Portrait source unavailable ({type(exc).__name__})")
    hashes = {hashlib.sha256(file.read_bytes()).digest() for file in OUT.glob("*.webp")}
    signatures = {}
    for key, (_, data) in pending.items():
        digest = hashlib.sha256(data).digest()
        signatures.setdefault(digest, []).append(key)
    count = 0
    for digest, keys in signatures.items():
        if len(keys) != 1 or digest in hashes:
            continue
        key = keys[0]
        url, data = pending[key]
        file = OUT / (key + ".webp")
        with file.open("xb") as output:
            output.write(data)
        manifest[key] = url
        count += 1
    if count:
        MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf8")
    print(f"Portraits: +{count}, total {len(list(OUT.glob('*.webp')))}", flush=True)
    return count
