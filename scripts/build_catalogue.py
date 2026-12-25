"""Rebuild data/bambu.json from an installed copy of Bambu Studio.

It holds the Bambu Lab colours (name, code, hex) and the density of each material.
The page uses them to fill in the form and to turn grams into metres.
"""
import json
import sys
from pathlib import Path

DEFAULT = "/Applications/BambuStudio.app/Contents/Resources/profiles/BBL/filament"
OUT = Path(__file__).resolve().parent.parent / "data" / "bambu.json"
# How a filament with several colours changes: along the thread, or side by side in it.
BLENDS = {"渐变色": "gradient", "多拼色": "split"}
# For filaments of other makers. The profile to read the density of each family from.
GENERIC = {"PLA": "Generic PLA", "PETG": "Generic PETG", "ABS": "Generic ABS",
           "TPU": "Generic TPU", "ASA": "Bambu ASA", "PC": "Bambu PC"}

folder = Path(sys.argv[1] if len(sys.argv) > 1 else DEFAULT)
profiles = {}
for path in folder.rglob("*.json"):
    profile = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(profile, dict) and "name" in profile:
        profiles[profile["name"]] = profile


def density(name):
    profile = profiles.get(name)
    while profile is not None:
        if "filament_density" in profile:
            return float(profile["filament_density"][0])
        profile = profiles.get(profile.get("inherits"))
    raise SystemExit(f"No density for {name}")


def opaque(value):
    """#RRGGBB. Clear filament is written as black with no opacity; use white for it."""
    return "#FFFFFF" if value[7:] == "00" else value[:7].upper()


by_id = {}
for name, profile in sorted(profiles.items()):
    if "filament_id" in profile:
        by_id.setdefault(profile["filament_id"], name)

colours, materials = [], {}
for item in json.loads((folder / "filaments_color_codes.json").read_text(encoding="utf-8"))["data"]:
    colour = {
        "material": item["fila_type"],
        "colour": item["fila_color_name"]["en"].strip(),
        "code": item["fila_color_code"],
        "hex": [opaque(value) for value in item["fila_color"]],
    }
    if len(colour["hex"]) > 1:
        colour["blend"] = BLENDS[item["fila_color_type"]]
    colours.append(colour)
    materials[item["fila_type"]] = density(by_id[item["fila_id"]])
colours.sort(key=lambda c: (c["material"], c["colour"], c["code"]))
generic = {family: density(f"{name} @base") for family, name in GENERIC.items()}

lines = ",\n".join("  " + json.dumps(c, ensure_ascii=False) for c in colours)
OUT.write_text('{\n "density": ' + json.dumps(dict(sorted(materials.items()))) +
               ',\n "generic_density": ' + json.dumps(generic) +
               ',\n "colours": [\n' + lines + "\n ]\n}\n", encoding="utf-8")
print(f"{len(colours)} colours, {len(materials)} materials -> {OUT.name}")
