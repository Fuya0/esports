"""Refresh the static catalog. Network inputs are parsed as data, never executed."""

import argparse
from collections import Counter
from datetime import date
import json
import math
from pathlib import Path
import re

CATALOG = Path(__file__).resolve().parents[1] / "site" / "data.js"
PREFIX = "window.PLAYERS = "
GAMES = ("cs2", "valorant", "lol")
GEAR = {"mouse", "keyboard", "mousepad", "headset", "monitor"}
SOURCES = {
    "CS2Settings": r"https://cs2settings\.com/players/[a-z0-9-]+",
    "EsportSettings": r"https://esportsettings\.com/player/[a-z0-9-]+/",
    "ProSettings.net": r"https://prosettings\.net/players/[a-z0-9-]+/",
    "ProSettings.gg": r"https://www\.prosettings\.gg/players/[a-z0-9-]+/",
}
LIMITS = {"dpi": (50, 64000), "hz": (50, 16000), "zoom": (0, 20), "ads": (0, 20)}
FIELDS = set("""id name game team country role dpi sens edpi hz zoom ads gear video crosshair
              color reticle binds source sourceName gearSource gearSourceName gearDate
              snapshot avatar note extraSource extraSourceName extraDate""".split())


def check(condition, message):
    if not condition:
        raise ValueError(message)


def valid_text(value, limit=140):
    return (isinstance(value, str) and 0 < len(value) <= limit and value.isprintable()
            and not set("<>") & set(value))


def valid_number(value, lo, hi):
    return type(value) in (int, float) and lo <= value <= hi


def validate(p):
    check(not p.keys() - FIELDS, "Unknown profile field")
    check(re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,78}", p["id"]), "Unsafe route")
    check(p["game"] in GAMES, "Unknown game")
    for k in ("name", "team", "role", "country", "note"):
        if k in ("name", "team") or k in p:
            check(valid_text(p[k]), f"Invalid {k}")
    for key, stamp in (("source", "snapshot"), ("gearSource", "gearDate"), ("extraSource", "extraDate")):
        if key == "extraSource" and key not in p:
            continue
        pattern = SOURCES[p[key + "Name"]]
        check(re.fullmatch(pattern, p[key]), "Unexpected source")
        check(date.fromisoformat(p[stamp]).isoformat() == p[stamp], "Invalid date")
    for k, bounds in LIMITS.items():
        if k in p:
            check(valid_number(p[k], *bounds), f"Invalid {k}")
    if p["game"] == "lol":
        check(p["edpi"] is None and valid_number(p.get("sens", 0), 0, 100), "Invalid mouse speed")
    else:
        check(valid_number(p["sens"], .001, 20), "Invalid sensitivity")
        check(p["edpi"] == math.floor(p["dpi"] * p["sens"] + .5), "Incorrect eDPI")
    check(bool(p["gear"]) and p["gear"].keys() <= GEAR, "Unknown equipment")
    video = p.get("video", {})
    check(video.keys() <= {"resolution", "aspect", "displayMode", "refreshRate"}, "Invalid video")
    check(all(valid_text(v) for v in [*p["gear"].values(), *video.values()]), "Invalid model")
    check(all(len(pair) == 2 and isinstance(pair, list) and all(valid_text(v) for v in pair)
              for pair in p.get("binds", [])), "Invalid bindings")
    check(re.fullmatch(r"[A-Za-z0-9.;-]{0,500}", p.get("crosshair", "")), "Invalid code")
    if "reticle" in p:
        check(re.fullmatch(r"#[a-fA-F0-9]{6}", p["color"]), "Invalid color")
        check({"gap", "thickness", "length"} <= p["reticle"].keys(), "Incomplete reticle")
        for k, v in p["reticle"].items():
            check(k in {"gap", "thickness", "length", "dot", "dotSize", "outline", "outlineOpacity",
                        "outlineThickness", "opacity"} and (type(v) is bool or valid_number(v, -50, 50)),
                  "Invalid reticle")


def load(path=CATALOG):
    content = path.read_text(encoding="utf-8").strip()
    check(content.startswith(PREFIX) and content.endswith(";"), "Invalid catalog")
    rows = json.loads(content[len(PREFIX):-1])
    verify(rows)
    return rows


def verify(rows):
    check(len(rows) == len({p["id"] for p in rows}), "Duplicate routes")
    check({p["game"] for p in rows} == set(GAMES), "Missing game")
    for p in rows:
        validate(p)


def save(rows, path=CATALOG):
    verify(rows)
    # Each record occupies one line so a change in one profile stays reviewable.
    lines = [json.dumps(p, ensure_ascii=False, allow_nan=False, sort_keys=True) for p in rows]
    text = PREFIX + "[\n  " + ",\n  ".join(lines) + "\n];\n"
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return
    temp = path.with_suffix(".tmp")
    temp.write_text(text, encoding="utf-8", newline="\n")
    check(load(temp) == rows, "Catalog round trip failed")
    temp.replace(path)


def combine(old, fresh):
    # Keep stable routes, local portraits, and previously verified optional fields.
    if not old:
        return {"avatar": False, "crosshair": "", "binds": [], **fresh}
    if old["snapshot"] > fresh["snapshot"]:
        return old
    out = {**old, **fresh, "id": old["id"], "avatar": old.get("avatar", True)}
    out["gear"] = {**old["gear"], **fresh["gear"]}
    if fresh.get("video"):
        video = fresh["video"]
        previous = old.get("video", {})
        if "resolution" in video and previous.get("resolution") != video["resolution"]:
            previous = {}
        out["video"] = {**previous, **video}
    if not fresh.get("binds"):
        out["binds"] = old.get("binds", [])
    elif old.get("binds") and fresh["game"] == "lol":
        # Avoid mixing two different item/trinket layouts on the same keys.
        verified = dict(old["binds"])
        new = dict(fresh["binds"])
        if len(verified) > len(new) and old.get("extraSourceName", old["sourceName"]).startswith("ProSettings"):
            out["binds"] = old["binds"]
    if fresh.get("crosshair") and old.get("crosshair") != fresh["crosshair"]:
        for key in ("color", "reticle", "note"):
            if key not in fresh:
                out.pop(key, None)
    if any(k in fresh and old.get(k) != fresh[k] for k in ("team", "dpi", "sens")):
        out.pop("note", None)
    if old["source"] != fresh["source"]:
        out.update(extraSource=old["source"], extraSourceName=old["sourceName"], extraDate=old["snapshot"])
    return out


def merge(rows, incoming, expected=GAMES):
    players = {p["id"]: p for p in rows}
    by_source = {(p["game"], p["source"]): p["id"] for p in rows}
    counts = Counter()
    seen = set()
    for fresh in incoming:
        try:
            validate(fresh)
            game, slug = fresh["game"], fresh["id"]
            identity = game, fresh["source"]
            if identity in seen:
                continue
            route = by_source.get(identity, slug)
            if route in players and players[route]["game"] != game:
                route = f"{game}-{slug}"
                check(route not in players, "Route collision")
            old = players.get(route)
            if old and old["source"] != fresh["source"]:
                check(old["name"].casefold() == fresh["name"].casefold(), "Ambiguous player")
            updated = combine(old, dict(fresh, id=route))
            validate(updated)
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            print(f"::warning::Skipped malformed profile ({type(exc).__name__})")
            continue
        players[route] = updated
        by_source[identity] = route
        seen.add(identity)
        counts[game] += 1
    for game in expected:
        if not counts[game]:
            print(f"::warning::No validated {game} records. Keeping previous snapshot.")
    check(sum(counts.values()), "No successful source. Aborting before upload.")
    print("Validated:", dict(counts))
    return list(players.values())


def refresh(selection="all"):
    import arena
    import cs2
    rows = load()
    incoming = []
    expected = []
    for source, games in ((cs2, ("cs2",)), (arena, ("valorant", "lol"))):
        if selection not in ("all", source.__name__):
            continue
        expected.extend(games)
        print(f"Reading {source.__name__}", flush=True)
        try:
            incoming.extend(source.fetch())
        except Exception as exc:
            print(f"Source error: {str(exc)[:350]!r}")
            print(f"::warning::{source.__name__} unavailable ({type(exc).__name__}). Retaining snapshot.")
    save(merge(rows, incoming, expected))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--source", choices=["all", "cs2", "arena"], default="all")
    args = parser.parse_args()
    if args.check:
        print("Catalog:", dict(Counter(p["game"] for p in load())))
    else:
        refresh(args.source)
