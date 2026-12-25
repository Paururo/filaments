"""Apply one change (add, update or remove) to data/filaments.csv.

The change is the JSON block in the body of an issue, passed in the ISSUE_BODY
environment variable. The page writes that JSON; see .github/workflows/inventory.yml.
"""
import csv
import datetime
import json
import os
import re
import sys
from pathlib import Path

CSV = Path(__file__).resolve().parent.parent / "data" / "filaments.csv"
FIELDS = ["id", "brand", "material", "colour", "code", "hex", "total_g", "left_g",
          "status", "location", "added", "notes"]
EDITABLE = [f for f in FIELDS if f not in ("id", "added")]
STATUSES = ("sealed", "open", "empty")


class ChangeError(ValueError):
    """The change cannot be applied; the message is shown in the issue."""


def parse(body):
    match = re.search(r"```json\s*(.*?)```", body or "", re.S)
    if not match:
        raise ChangeError("No JSON block found in the issue.")
    try:
        change = json.loads(match.group(1))
    except json.JSONDecodeError as error:
        raise ChangeError(f"The JSON block is not valid: {error}") from None
    if not isinstance(change, dict):
        raise ChangeError("The JSON block must be an object.")
    return change


def grams(name, value):
    if value == "":
        return ""
    if not re.fullmatch(r"\d{1,5}", value):
        raise ChangeError(f"{name} must be a whole number of grams, not {value!r}.")
    return str(int(value))


def clean(spool):
    for field in EDITABLE:
        spool[field] = " ".join(str(spool.get(field) or "").split())[:300]
    for field in ("brand", "material", "colour"):
        if not spool[field]:
            raise ChangeError(f"{field} is empty.")
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}( #[0-9A-Fa-f]{6})*", spool["hex"]):
        raise ChangeError(f"hex must look like #A1B2C3, not {spool['hex']!r}.")
    spool["hex"] = spool["hex"].upper()
    if spool["status"] not in STATUSES:
        raise ChangeError(f"status must be one of {', '.join(STATUSES)}.")
    spool["total_g"] = grams("total_g", spool["total_g"])
    spool["left_g"] = "0" if spool["status"] == "empty" else grams("left_g", spool["left_g"])
    if spool["total_g"] and spool["left_g"] and int(spool["left_g"]) > int(spool["total_g"]):
        raise ChangeError("left_g is larger than total_g.")
    return spool


def apply(rows, change, today):
    """Return the new rows and one sentence saying what changed."""
    action = change.get("action")
    if action == "add":
        try:
            count = int(change.get("count", 1))
        except (TypeError, ValueError):
            raise ChangeError("count must be a number.") from None
        if not 1 <= count <= 20:
            raise ChangeError("count must be between 1 and 20.")
        spool = clean({f: (change.get("spool") or {}).get(f, "") for f in FIELDS})
        last = max((int(row["id"][1:]) for row in rows), default=0)
        new = [{**spool, "id": f"F{last + i + 1:03d}", "added": today} for i in range(count)]
        names = ", ".join(row["id"] for row in new)
        return rows + new, f"Added {names}: {describe(spool)}."

    if action not in ("update", "remove"):
        raise ChangeError("action must be add, update or remove.")
    index = next((i for i, row in enumerate(rows) if row["id"] == change.get("id")), None)
    if index is None:
        raise ChangeError(f"There is no spool {change.get('id')!r}.")
    if action == "remove":
        return rows[:index] + rows[index + 1:], f"Removed {rows[index]['id']}: {describe(rows[index])}."
    edits = {k: v for k, v in (change.get("spool") or {}).items() if k in EDITABLE}
    spool = clean({**rows[index], **edits})
    return rows[:index] + [spool] + rows[index + 1:], f"Updated {spool['id']}: {describe(spool)}."


def describe(spool):
    return f"{spool['brand']} {spool['material']} {spool['colour']}"


def main():
    with CSV.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    try:
        rows, message = apply(rows, parse(os.environ.get("ISSUE_BODY")),
                              datetime.date.today().isoformat())
    except ChangeError as error:
        print(error)
        return 2
    with CSV.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
