import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
from apply_change import FIELDS, ChangeError, apply_all, parse  # noqa: E402

DAY = "2026-01-01"
START = [dict(zip(FIELDS, row)) for row in (
    ["F002", "Example", "PLA", "White", "", "#FFFFFF", "1000", "480", "open", "Box", "2025-12-01", ""],
    ["F007", "Example", "PETG", "Green", "77", "#00AA44", "1000", "", "open", "", "2025-12-02", "dry it"],
)]


def results():
    """What the script does with each shared case. tests/data.test.js compares the page with it."""
    out = []
    for case in json.loads((HERE / "cases.json").read_text(encoding="utf-8")):
        try:
            out.append({"name": case["name"], "rows": apply_all(START, case["changes"], DAY)[0]})
        except ChangeError:
            out.append({"name": case["name"], "rows": None})
    return {"start": START, "day": DAY, "results": out}


class Changes(unittest.TestCase):
    def test_shared_cases(self):
        cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
        for case, result in zip(cases, results()["results"], strict=True):
            with self.subTest(case["name"]):
                self.assertEqual(result["rows"] is None, case.get("error", False))

    def test_messages(self):
        remove = [{"action": "remove", "id": "F002"}, {"action": "remove", "id": "F007"}]
        self.assertEqual(apply_all(START, remove[:1], DAY)[1], "Removed F002: Example PLA White.")
        self.assertEqual(apply_all(START, remove, DAY)[1],
                         "Save 2 changes\n\nRemoved F002: Example PLA White.\nRemoved F007: Example PETG Green.")

    def test_too_many_spools(self):
        spool = {"brand": "B", "material": "PLA", "colour": "C", "hex": "#000000", "status": "open"}
        for count in (0, 21, "many"):
            with self.subTest(count), self.assertRaises(ChangeError):
                apply_all(START, [{"action": "add", "count": count, "spool": spool}], DAY)

    def test_parse(self):
        self.assertEqual(parse('text\n```json\n{"action": "add"}\n```\n'), [{"action": "add"}])
        self.assertEqual(parse('```json\n{"changes": [{"action": "add"}]}\n```'), [{"action": "add"}])
        for body in ("", "no block", "```json\n{oops}\n```", "```json\n[1]\n```",
                     '```json\n{"changes": []}\n```', '```json\n{"changes": [1]}\n```'):
            with self.subTest(body), self.assertRaises(ChangeError):
                parse(body)


if __name__ == "__main__":
    if sys.argv[1:] == ["--results"]:
        print(json.dumps(results()))
    else:
        unittest.main()
