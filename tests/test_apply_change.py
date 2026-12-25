import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from apply_change import ChangeError, apply, parse  # noqa: E402

SPOOL = {"brand": "Example", "material": "PLA", "colour": "Red, dark", "code": "",
         "hex": "#aa0000", "total_g": "1000", "left_g": "400", "status": "open",
         "location": "", "notes": ""}
DAY = "2026-01-01"


def add(rows, **extra):
    return apply(rows, {"action": "add", "spool": {**SPOOL, **extra}}, DAY)[0]


class Changes(unittest.TestCase):
    def test_add_gives_consecutive_ids(self):
        rows, message = apply(add([]), {"action": "add", "count": 2, "spool": SPOOL}, DAY)
        self.assertEqual([r["id"] for r in rows], ["F001", "F002", "F003"])
        self.assertIn("F002, F003", message)
        self.assertEqual(rows[0]["hex"], "#AA0000")

    def test_update_keeps_the_rest(self):
        rows, _ = apply(add([]), {"action": "update", "id": "F001",
                                  "spool": {"left_g": "120", "id": "F999", "added": "x"}}, DAY)
        self.assertEqual((rows[0]["id"], rows[0]["left_g"], rows[0]["added"], rows[0]["colour"]),
                         ("F001", "120", DAY, "Red, dark"))

    def test_empty_means_zero_grams(self):
        rows, _ = apply(add([]), {"action": "update", "id": "F001", "spool": {"status": "empty"}}, DAY)
        self.assertEqual(rows[0]["left_g"], "0")

    def test_remove(self):
        self.assertEqual(apply(add([]), {"action": "remove", "id": "F001"}, DAY)[0], [])

    def test_bad_changes_are_refused(self):
        for extra in ({"hex": "red"}, {"left_g": "2000"}, {"left_g": "-5"}, {"left_g": "1.5"},
                      {"status": "lost"}, {"brand": " "}):
            with self.subTest(extra), self.assertRaises(ChangeError):
                add([], **extra)
        for change in ({"action": "remove", "id": "F009"}, {"action": "drop"},
                       {"action": "add", "count": 99, "spool": SPOOL}):
            with self.subTest(change), self.assertRaises(ChangeError):
                apply([], change, DAY)

    def test_parse(self):
        self.assertEqual(parse('text\n```json\n{"action": "add"}\n```\n'), {"action": "add"})
        for body in ("", "no block", "```json\n{oops}\n```", "```json\n[1]\n```"):
            with self.subTest(body), self.assertRaises(ChangeError):
                parse(body)


if __name__ == "__main__":
    unittest.main()
