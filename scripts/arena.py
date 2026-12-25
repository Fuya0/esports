"""Read a bounded set of public EsportSettings profiles, without executing site scripts."""

from datetime import datetime, timezone
from itertools import zip_longest
import math
import re
import time
from urllib.robotparser import RobotFileParser
import warnings

from bs4 import BeautifulSoup
import httpx


BASE = "https://esportsettings.com"
AGENT = "EsportsPlaybook/1.0"
GAMES = {"valorant": "valorant", "lol": "leagueoflegends"}
FEATURED = {
    "valorant": "tenz aspas zmjjkk zekken jinggg something chichoo".split(),
    "lol": "faker showmaker doran keria gumayusi rekkles".split(),
}
ICONS = {"🖱": "mouse", "⌨": "keyboard", "🎧": "headset", "🖥": "monitor", "🟫": "mousepad"}
FLAGS = {
    "🇰🇷": "韩国", "🇨🇳": "中国", "🇺🇸": "美国", "🇨🇦": "加拿大", "🇯🇵": "日本",
    "🇧🇷": "巴西", "🇨🇱": "智利", "🇦🇷": "阿根廷", "🇹🇷": "土耳其", "🇷🇺": "俄罗斯",
    "🇸🇬": "新加坡", "🇹🇭": "泰国", "🇵🇭": "菲律宾", "🇮🇩": "印度尼西亚", "🇵🇱": "波兰",
    "🇩🇰": "丹麦", "🇫🇷": "法国", "🇬🇧": "英国", "🇸🇪": "瑞典", "🇫🇮": "芬兰",
    "🇨🇿": "捷克", "🇪🇸": "西班牙", "🇩🇪": "德国", "🇳🇴": "挪威", "🇪🇪": "爱沙尼亚",
    "🇦🇺": "澳大利亚", "🇲🇽": "墨西哥", "🇵🇹": "葡萄牙", "🇹🇼": "中国台湾", "🇷🇸": "塞尔维亚",
    "🇨🇴": "哥伦比亚",
}
VAL_KEYS = {
    "Jump": "跳跃", "Use object": "互动", "Ultimate": "终极技能", "Spike": "装备爆能器",
    "Walk": "静步", "Crouch": "下蹲", "Primary weapon": "主武器",
    "Secondary weapon": "副武器", "Melee weapon": "近战武器",
}
LOL_KEYS = {
    "Ability 4": "终极技能", "Summoner Spell 1": "召唤师技能一", "Summoner Spell 2": "召唤师技能二",
    "Trinket": "饰品", "Ping": "信号", "Open Shop": "商店",
    **{f"Item {i}": f"装备栏{label}" for i, label in enumerate("一二三四五六", 1)},
}
KEYS = {
    "Mouse Wheel Down": "滚轮下", "Mouse Wheel Up": "滚轮上", "Space Bar": "空格",
    "Mouse 4": "鼠标侧键 4", "Mouse 5": "鼠标侧键 5", "L-Shift": "左 Shift", "L-Ctrl": "左 Ctrl",
    "Mouse Button 4": "鼠标侧键 4", "Mouse Button 5": "鼠标侧键 5", "L-Alt": "左 Alt",
    "Middle Mouse Button": "鼠标中键", "Mouse Button 3": "鼠标中键",
    "Thumb Mouse Button 2": "拇指键 2",
}


def _text(node):
    value = " ".join(node.stripped_strings) if node else ""
    if len(value) > 120 or not value.isprintable() or re.search(r'[<>"\x60]', value):
        return ""
    return "" if value.lower() in {"-", "—", "unknown", "none", "n/a", "not set"} else value


def _binds(game, fields):
    mapping = {"Ability 1": "技能一", "Ability 2": "技能二", "Ability 3": "技能三"}
    mapping.update(VAL_KEYS if game == "valorant" else LOL_KEYS)
    result = []
    for label, title in mapping.items():
        key = fields.get(label)
        if not key or len(key) > 50:
            continue
        # Some profiles report a trinket and item on the very same key.
        if label.startswith("Item ") and fields.get("Trinket", "").casefold() in {
                fields.get(f"Item {i}", "-").casefold() for i in range(1, 7)}:
            continue
        keys = [KEYS.get(k, k.upper() if len(k) == 1 else k) for k in key.split(" / ")]
        result.append([title, " / ".join(keys)])
    return result


def _preview(code):
    # The site's miniature preview represents one symmetric layer and a center dot.
    parts = re.split(r";[AS];", code.split(";P;", 1)[1], maxsplit=1)[0].split(";")
    if len(parts) % 2:
        return {}
    values = dict(zip(parts[::2], parts[1::2]))
    if values.get("1b") != "0" and "0" not in (values.get("1l"), values.get("1t"), values.get("1a")):
        return {}
    colors = ["#ffffff", "#00ff00", "#7fff00", "#dfff00", "#ffff00", "#00ffff", "#ff00ff", "#ff0000"]
    try:
        index = int(values.get("c", 0))
        if index == 8 and re.fullmatch("[A-Fa-f0-9]{8}", values.get("u", "")):
            color = "#" + values["u"][:6].lower()
        else:
            color = colors[index]
        off = values.get("0b") == "0"
        length = 0 if off else int(values["0l"])
        if length and values.get("0g") == "1" and int(values.get("0v", length)) != length:
            return {}
        dot = values.get("d") == "1"
        if length == 0 and not dot:
            return {}
        shape = dict(length=length, thickness=int(values.get("0t", 2)) if length else 0,
                     gap=int(values["0o"]) if length else 0, dot=dot, dotSize=int(values.get("z", 2)),
                     outline=values.get("h") != "0", outlineThickness=int(values.get("t", 1)),
                     outlineOpacity=float(values.get("o", .5)),
                     opacity=float(values.get("0a", .8) if length else values.get("a", 1)))
    except (KeyError, IndexError, ValueError, OverflowError):
        return {}
    if (not all(0 <= v <= 20 for v in shape.values())
            or shape["opacity"] > 1 or shape["outlineOpacity"] > 1):
        return {}
    return {"color": color, "reticle": shape}


def _video(fields):
    result = {}
    size = re.fullmatch(r"(\d{3,4})\s*[xX×]\s*(\d{3,4})", fields.get("Resolution", ""))
    if size:
        result["resolution"] = "×".join(size.groups())
        # A stretched resolution can disagree with the published aspect ratio.
        a, b = map(int, size.groups())
        ratio = re.fullmatch(r"(\d{1,2}):(\d{1,2})", fields.get("Aspect Ratio", ""))
        if ratio and a * int(ratio[2]) == b * int(ratio[1]):
            result["aspect"] = ratio[0]
    mode = {"Borderless": "无边框", "Fullscreen": "全屏", "Windowed Fullscreen": "无边框全屏",
            "Windowed": "窗口"}.get(fields.get("Display Mode"))
    if mode:
        result["displayMode"] = mode
    return result


def _profile(html, slug, game, date):
    page = BeautifulSoup(html, "html.parser")
    url = f"{BASE}/player/{slug}/"
    canonical = page.select_one('link[rel="canonical"]')
    if not canonical or canonical.get("href") != url:
        return
    head = page.select_one("main .entity-head")
    if not head or not head.select_one(f'.eh-tags a[href="/game/{GAMES[game]}/"]'):
        return
    name = _text(head.select_one("h1"))
    flag = re.search(r"[🇦-🇿]{2}$", name)
    if flag:
        name = name[:flag.start()].strip()
    team = _text(head.select_one('.eh-tags a[href^="/team/"]'))
    if not team and "Free Agent" in head.get_text():
        team = "自由选手"
    if not name or not team:
        return
    gear = {}
    for row in page.select("main .gear-load"):
        key = ICONS.get(_text(row.select_one(".gl-ico")).replace("\ufe0f", ""))
        model = _text(row.select_one('.gl-name a[href^="/product/"]'))
        if key and model:
            gear[key] = model
    if not gear:
        return
    fields = {}
    for table in page.select("main table.spec-table:not(.star-table)"):
        values = {_text(row.find("th")): _text(row.find("td")) for row in table.select("tr")}
        # An impossible video resolution signals shifted columns in some historical profiles.
        if "Display Mode" in values and "Resolution" in values and "resolution" not in _video(values):
            break
        for key, value in values.items():
            if key and value:
                fields.setdefault(key, value)
    if fields.get("Game") != {"valorant": "VALORANT", "lol": "League of Legends"}[game]:
        return
    player = dict(id=slug, name=name, game=game, team=team, avatar=False, gear=gear,
                  source=url, sourceName="EsportSettings", gearSource=url,
                  gearSourceName="EsportSettings", snapshot=date, gearDate=date, edpi=None)
    if flag and flag[0] in FLAGS:
        player["country"] = FLAGS[flag[0]]
    dpi = fields.get("DPI", "")
    if re.fullmatch(r"[0-9]{2,5}", dpi) and 50 <= int(dpi) <= 64000:
        player["dpi"] = int(dpi)
    if game == "lol":
        speed = re.fullmatch(r"([0-9]{1,3})\s*/\s*100", fields.get("Mouse speed", ""))
        if speed and int(speed[1]) <= 100:
            player["sens"] = int(speed[1])
    else:
        try:
            sens = float(fields["In-game sensitivity"])
            edpi = player["dpi"] * sens
            if not (.001 <= sens <= 10 and math.isclose(edpi, float(fields["eDPI"]), abs_tol=.51)):
                return
        except (KeyError, ValueError):
            return
        player.update(sens=sens, edpi=math.floor(edpi + .5))
        for label, key in [("Scoped sensitivity", "zoom"), ("ADS sensitivity", "ads")]:
            value = fields.get(label, "")
            if re.fullmatch(r"\d+(?:\.\d+)?", value) and .01 <= float(value) <= 10:
                player[key] = float(value)
        code = page.select_one("main code#chCode")
        if code:
            value = code.get_text(strip=True)
            if len(value) <= 500 and re.fullmatch(r"0;(?:[a-z0-9.]+;)*P;[A-Za-z0-9.;]+", value):
                player["crosshair"] = value
                player.update(_preview(value))
    hz = re.fullmatch(r"(\d{2,5})\s*Hz", fields.get("Polling rate", ""), re.I)
    if hz and 50 <= int(hz[1]) <= 16000:
        player["hz"] = int(hz[1])
    if video := _video(fields):
        player["video"] = video
    if binds := _binds(game, fields):
        player["binds"] = binds
    return player


def _roster(html, game):
    page = BeautifulSoup(html, "html.parser")
    slugs = dict.fromkeys(FEATURED[game])
    for link in page.select("main .pc-name[href]"):
        match = re.fullmatch(r"/player/([a-z0-9][a-z0-9-]{0,47})/", link["href"])
        if match:
            slugs[match[1]] = None
    return list(slugs)[:52]


def fetch():
    """Check robots first. Stop on access limits, never traverse arbitrary links."""
    date = datetime.now(timezone.utc).date().isoformat()
    players = []
    with httpx.Client(http2=True, headers={"User-Agent": AGENT},
                      timeout=httpx.Timeout(12, connect=6), follow_redirects=False) as session:
        robots = RobotFileParser()

        def request(path):
            with session.stream("GET", BASE + path) as r:
                if path == "/robots.txt":
                    print(f"EsportSettings {r.http_version} {r.status_code}", flush=True)
                if r.status_code in (401, 403, 429):
                    raise PermissionError(f"EsportSettings HTTP {r.status_code}")
                if r.status_code != 200:
                    raise httpx.HTTPStatusError(f"HTTP {r.status_code}", request=r.request, response=r)
                body = bytearray()
                for chunk in r.iter_bytes(32768):
                    body.extend(chunk)
                    if len(body) > 600000:
                        raise httpx.RequestError("Unexpected page size")
                return body.decode("utf-8", errors="replace")

        def read(path):
            for wait in (0, 5, 15):
                if wait:
                    time.sleep(wait)
                try:
                    return request(path)
                except (httpx.NetworkError, httpx.TimeoutException, httpx.RemoteProtocolError) as exc:
                    # Do not retry a server's HTTP refusal, robots denial or throttling.
                    print(f"EsportSettings transport error: {str(exc)[:350]!r}", flush=True)
                    if wait == 15:
                        raise

        robots.parse(read("/robots.txt").splitlines())
        delay = max(1.25, robots.crawl_delay(AGENT) or 0)
        if delay > 5:
            raise PermissionError("EsportSettings requires a slower schedule")

        def get(path):
            if not robots.can_fetch(AGENT, BASE + path):
                raise PermissionError("EsportSettings robots.txt disallows this path")
            time.sleep(delay)
            return read(path)

        try:
            rosters = {}
            for game, path in GAMES.items():
                try:
                    html = get(f"/game/{path}/")
                except httpx.HTTPError:
                    warnings.warn(f"EsportSettings {game} index unavailable")
                    html = ""
                rosters[game] = _roster(html, game)
            failures = 0
            for pair in zip_longest(*rosters.values()):
                for game, slug in zip(rosters, pair):
                    if slug is None:
                        continue
                    try:
                        html = get(f"/player/{slug}/")
                        failures = 0
                    except httpx.HTTPError:
                        warnings.warn(f"EsportSettings profile unavailable: {slug}")
                        failures += 1
                        if failures >= 4:
                            return players
                        continue
                    if player := _profile(html, slug, game, date):
                        players.append(player)
        except PermissionError as exc:
            warnings.warn(str(exc))
    return players
