"""Rebuild data/bambu_colours.json from an installed copy of Bambu Studio.

The page uses it to fill in the code and the hex when a Bambu Lab colour is picked.
"""
import json
import sys
from pathlib import Path

DEFAULT = ("/Applications/BambuStudio.app/Contents/Resources/profiles/BBL/"
           "filament/filaments_color_codes.json")
OUT = Path(__file__).resolve().parent.parent / "data" / "bambu_colours.json"

source = Path(sys.argv[1] if len(sys.argv) > 1 else DEFAULT)
rows = [
    {
        "material": item["fila_type"],
        "colour": item["fila_color_name"]["en"].strip(),
        "code": item["fila_color_code"],
        "hex": [value[:7].upper() for value in item["fila_color"]],
    }
    for item in json.loads(source.read_text(encoding="utf-8"))["data"]
]
rows.sort(key=lambda row: (row["material"], row["colour"], row["code"]))
OUT.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n",
               encoding="utf-8")
print(f"{len(rows)} colours written to {OUT}")
