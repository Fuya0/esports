"""Offline regression checks for scheduled and manual builds."""
import contextlib
import io
from pathlib import Path
import tempfile
import unittest

from refresh import load, merge, save, validate


def profile(game, slug):
    cs = game == "cs2"
    url = f"https://cs2settings.com/players/{slug}" if cs else f"https://esportsettings.com/player/{slug}/"
    label = "CS2Settings" if cs else "EsportSettings"
    row = dict(id=slug, game=game, name=slug, team="Test", gear={"mouse": "A"}, avatar=False,
               snapshot="2026-01-01", gearDate="2026-01-01", source=url, sourceName=label,
               gearSource=url, gearSourceName=label, binds=[], crosshair="", edpi=None)
    if game != "lol":
        row.update(dpi=800, sens=.25, edpi=200)
    return row


class UpdateTests(unittest.TestCase):
    def setUp(self):
        self.rows = [profile("cs2", "a"), profile("valorant", "b"), profile("lol", "c")]
        self.enterContext(contextlib.redirect_stdout(io.StringIO()))

    def test_partial_outage_and_bad_edpi(self):
        broken = dict(self.rows[0], edpi=201)
        new = dict(self.rows[1], sens=.3, edpi=240, snapshot="2026-01-05")
        rows = merge(self.rows, [broken, new])
        self.assertEqual(rows, [self.rows[0], new, self.rows[2]])
        self.assertEqual(merge(rows, self.rows), rows)

    def test_empty_or_untrusted_feed_aborts(self):
        for batch in [[], [dict(self.rows[0], source="https://example.org/")],
                      [dict(self.rows[1], id="../a")], [dict(self.rows[2], name="<img>")]]:
            with self.assertRaises(ValueError):
                merge(self.rows, batch)

    def test_same_handle_across_games_and_repeated_fetch(self):
        more = profile("valorant", "a")
        rows = merge(self.rows, [more, more])
        self.assertEqual([p["id"] for p in rows], ["a", "b", "c", "valorant-a"])
        self.assertEqual(merge(rows, [more]), rows)

    def test_portrait_and_changed_crosshair(self):
        self.rows[1].update(avatar=True, reticle={"length": 2, "gap": 1, "thickness": 2},
                            color="#ffffff", note="Previous crosshair", crosshair="0;P;1")
        new = dict(profile("valorant", "b"), crosshair="0;P;2")
        changed = merge(self.rows, [new])[1]
        self.assertTrue(changed["avatar"])
        self.assertFalse({"note", "color", "reticle"} & changed.keys())

    def test_offline_round_trip_and_keep_last_good_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "data.js"
            save(self.rows, path)
            with self.assertRaises(ValueError):
                save(self.rows[:1], path)
            self.assertEqual(load(path), self.rows)

    def test_no_mouse_values_required_for_league(self):
        validate(self.rows[2])
        with self.assertRaises(ValueError):
            validate(dict(self.rows[2], sens=101))
