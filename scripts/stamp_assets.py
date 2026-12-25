"""Writes a version after the name of each file that index.html loads, taken from what the file holds.

Browsers keep the files of a page for a while, and could mix new ones with old ones. With
this, a file that changes has a new address. Run it after any change to style.css or js/.
With --check it changes nothing, and fails if index.html is out of date.
"""

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMPORT_MAP = re.compile(r'(<script type="importmap">\n)(.*?)(\n</script>\n)((?:<link rel="modulepreload"[^\n]*\n)*)', re.S)


def stamped(path):
    """The address of a file, with its version."""
    data = (ROOT / path).read_bytes()
    return f"{path}?v={hashlib.sha256(data).hexdigest()[:8]}"


def stamp(html):
    modules = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "js").rglob("*.js"))
    modules.remove("js/app.js")  # the page itself asks for this one

    def rewrite(match):
        imports = {k: v for k, v in json.loads(match[2])["imports"].items() if not k.startswith("./")}
        remote = [v for v in imports.values() if v.endswith(".js")]
        imports |= {f"./{path}": f"./{stamped(path)}" for path in modules}
        links = [f'<link rel="modulepreload" href="{url}" crossorigin>\n' for url in remote]
        links += [f'<link rel="modulepreload" href="{stamped(path)}">\n' for path in modules]
        return match[1] + json.dumps({"imports": imports}, indent=2) + match[3] + "".join(links)

    html, found = IMPORT_MAP.subn(rewrite, html)
    for path in ("style.css", "js/app.js"):
        html, n = re.subn(rf'(?<=["]){re.escape(path)}(\?v=\w+)?(?=")', stamped(path), html)
        found += n
    if found != 3:
        raise SystemExit("index.html does not look as expected.")
    return html


if __name__ == "__main__":
    page = ROOT / "index.html"
    before = page.read_text(encoding="utf-8")
    after = stamp(before)
    if sys.argv[1:] == ["--check"]:
        sys.exit("Run scripts/stamp_assets.py: index.html is out of date." if after != before else 0)
    page.write_text(after, encoding="utf-8")
