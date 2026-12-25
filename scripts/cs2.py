"""Read public CS2Settings tables. One request per team, no profile crawling."""

from datetime import datetime, timezone
import math
import re
import time
import warnings
from urllib.robotparser import RobotFileParser

from bs4 import BeautifulSoup
import requests


BASE = "https://cs2settings.com"
AGENT = "EsportsPlaybook/1.0"
PLAYER = re.compile(r"/players/([a-z0-9][a-z0-9-]{0,47})\Z")
TEAM = re.compile(r"/teams/[a-z0-9][a-z0-9-]{0,47}\Z")
EQUIPMENT = ("Mouse", "Mousepad", "Keyboard", "Headset", "Monitor")
ROLES = {"Rifler": "步枪手", "AWPer": "狙击手", "IGL": "指挥", "Entry Fragger": "突破手",
         "Support": "辅助", "Lurker": "自由人"}
COUNTRIES = {
    "Australia": "澳大利亚", "Belarus": "白俄罗斯", "Bosnia and Herzegovina": "波黑",
    "Brazil": "巴西", "Bulgaria": "保加利亚", "Canada": "加拿大", "China": "中国",
    "Czech Republic": "捷克", "Denmark": "丹麦", "Estonia": "爱沙尼亚", "Finland": "芬兰",
    "France": "法国", "Germany": "德国", "Guatemala": "危地马拉", "Hungary": "匈牙利",
    "Israel": "以色列", "Kazakhstan": "哈萨克斯坦", "Kosovo": "科索沃", "Latvia": "拉脱维亚",
    "Lithuania": "立陶宛", "Mongolia": "蒙古", "Netherlands": "荷兰", "New Zealand": "新西兰",
    "North Macedonia": "北马其顿", "Norway": "挪威", "Poland": "波兰", "Portugal": "葡萄牙",
    "Romania": "罗马尼亚", "Russia": "俄罗斯", "Serbia": "塞尔维亚", "Slovakia": "斯洛伐克",
    "South Africa": "南非", "Spain": "西班牙", "Sweden": "瑞典", "Switzerland": "瑞士",
    "Turkey": "土耳其", "Ukraine": "乌克兰", "United Kingdom": "英国", "United States": "美国",
}


def _text(element):
    value = " ".join(element.stripped_strings)
    if len(value) > 100 or not value.isprintable() or re.search(r'[<>"\x60]', value):
        return ""
    return "" if value.lower() in {"-", "—", "n/a", "unknown", "none listed"} else value


def _index(page, teams, resolutions):
    for table in page.select("table"):
        columns = [_text(th) for th in table.select("thead th")]
        if not {"Player", "Team", "DPI", "Resolution"}.issubset(columns):
            continue
        for row in table.select("tbody tr"):
            cells = row.find_all("td")
            if len(cells) != len(columns):
                continue
            fields = dict(zip(columns, cells))
            player = fields["Player"].find("a", href=PLAYER)
            team = fields["Team"].find("a", href=TEAM)
            if not player or not team or not _text(team):
                continue
            teams[team["href"]] = _text(team)
            size = re.fullmatch(r"([0-9]{3,4})[x×]([0-9]{3,4})", _text(fields["Resolution"]))
            if size:
                resolutions[player["href"]] = "×".join(size.groups())


def _tables(page):
    # Index each table by its own heading, since roster order can vary.
    result = {}
    for table in page.select("table"):
        headings = [_text(th) for th in table.select("thead th")]
        if not headings or headings[0] or len(set(headings)) != len(headings):
            continue
        for tr in table.select("tbody tr"):
            cells = [_text(td) for td in tr.find_all("td")]
            if len(cells) == len(headings):
                for name, value in zip(headings[1:], cells[1:]):
                    result.setdefault(name, {})[cells[0]] = value
    return result


def _preview(values):
    rgb = re.fullmatch(r"(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})", values.get("Color", ""))
    if not rgb or max(map(int, rgb.groups())) > 255:
        return {}
    try:
        shape = {key.lower(): float(values[key].removesuffix(" px"))
                 for key in ("Length", "Thickness", "Gap")}
        opacity = int(values["Alpha"]) / 255
        outline = {"None": 0, "Half": .5, "Full": 1}[values["Outline"]]
        dot = {"On": True, "Off": False}[values["Center Dot"]]
    except (KeyError, ValueError):
        return {}
    if not all(0 <= v <= 20 for v in shape.values()) or not 0 <= opacity <= 1:
        return {}
    shape.update(dot=dot, outline=bool(outline), opacity=round(opacity, 3))
    if outline:
        shape["outlineThickness"] = outline
    return {"reticle": shape, "color": "#%02x%02x%02x" % tuple(map(int, rgb.groups()))}


def _roster(page, team, resolutions, date):
    data = _tables(page)
    codes = {}
    for code in page.select("code"):
        link = code.parent.find("a", href=PLAYER)
        if link and re.fullmatch(r"CS[A-Za-z0-9]{44}|CSGO(?:-[A-Za-z0-9]{5}){5}", _text(code)):
            codes[link["href"]] = _text(code)
    for link in page.find_all("a", href=PLAYER):
        title = link.select_one(".player-name")
        if not title:
            continue
        name = _text(title)
        values = data.get(name)
        if not values:
            continue
        try:
            dpi = int(values["DPI"])
            sens = float(values["Sensitivity"])
            edpi = float(values["eDPI"])
        except (KeyError, ValueError):
            continue
        if not (50 <= dpi <= 64000 and .01 <= sens <= 20
                and math.isclose(edpi, dpi * sens, abs_tol=.51)):
            continue
        gear = {k.lower(): values[k] for k in EQUIPMENT if values.get(k)}
        if not gear:
            continue
        path = link["href"]
        player = dict(id=PLAYER.fullmatch(path)[1], game="cs2", name=name, team=team,
                      avatar=False, dpi=dpi, sens=sens, edpi=math.floor(dpi*sens + .5),
                      gear=gear, snapshot=date, gearDate=date, source=BASE+path,
                      gearSource=BASE+path, sourceName="CS2Settings", gearSourceName="CS2Settings")
        details = list(title.parent.stripped_strings)[1:]
        for label in details:
            if label in ROLES:
                player["role"] = ROLES[label]
            elif label in COUNTRIES:
                player["country"] = COUNTRIES[label]
        rate = re.fullmatch(r"([0-9]{2,5})(?: Hz)?", values.get("Polling Rate", ""))
        if rate and 50 <= int(rate[1]) <= 16000:
            player["hz"] = int(rate[1])
        if path in resolutions:
            player["video"] = {"resolution": resolutions[path]}
        if path in codes:
            player["crosshair"] = codes[path]
            player.update(_preview(values))
        yield player


def _collect(get_page, date):
    teams, resolutions = {}, {}
    for n in range(1, 4):
        try:
            page = get_page("/players" if n == 1 else f"/players?page={n}")
        except requests.RequestException as error:
            if n == 1 or _stop(error):
                raise
            warnings.warn("CS2Settings index incomplete. Using available teams.")
            break
        _index(page, teams, resolutions)
        if not page.find("a", href=f"/players?page={n+1}"):
            break

    # Bound the run even if upstream changes the size of its index.
    targets = list(teams)[:24]
    targets += [path for path in ("/teams/tyloo", "/teams/astralis") if path in teams]
    players = {}
    failures = 0
    for path in dict.fromkeys(targets):
        try:
            page = get_page(path)
        except requests.RequestException as error:
            failures += 1
            warnings.warn(f"CS2Settings team skipped: {path}")
            if _stop(error) or failures >= 3:
                break
            continue
        for player in _roster(page, teams[path], resolutions, date):
            players.setdefault(player["id"], player)
    if len(players) < 10:
        raise ValueError("CS2Settings returned too few complete players to trust this update")
    return list(players.values())


def _stop(error):
    return error.response is not None and error.response.status_code in {401, 403, 429, 451}


def fetch() -> list[dict]:
    """Stop on denial or throttling. The caller keeps old data for missing players."""
    with requests.Session() as session:
        session.headers["User-Agent"] = AGENT

        def read(path):
            with session.get(BASE + path, timeout=(8, 18), allow_redirects=False, stream=True) as r:
                r.raise_for_status()
                if r.status_code != 200:
                    raise requests.HTTPError("Unexpected CS2Settings response", response=r)
                body = bytearray()
                for chunk in r.iter_content(65536):
                    body.extend(chunk)
                    if len(body) > 2_000_000:
                        raise ValueError("Unexpected CS2Settings page size")
                return body.decode("utf-8")

        rules = RobotFileParser()
        rules.parse(read("/robots.txt").splitlines())
        delay = max(2, rules.crawl_delay(AGENT) or 0)

        def get_page(path):
            if not rules.can_fetch(AGENT, BASE + path):
                raise PermissionError("CS2Settings robots.txt disallows this page")
            time.sleep(delay)
            return BeautifulSoup(read(path), "html.parser")

        return _collect(get_page, datetime.now(timezone.utc).date().isoformat())
