import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from stamp_assets import stamp  # noqa: E402


class Page(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text(encoding="utf-8")

    def test_versions_are_up_to_date(self):
        self.assertEqual(stamp(self.html), self.html, "Run scripts/stamp_assets.py")

    def test_an_old_version_is_replaced(self):
        old = re.sub(r"\?v=\w+", "?v=00000000", self.html)
        self.assertNotEqual(old, self.html)
        self.assertEqual(stamp(old), self.html)


if __name__ == "__main__":
    unittest.main()
