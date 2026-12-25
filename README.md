# Filament shelf

The 3D printing filaments I have at home, and how much is left of each.

**Page:** https://paururo.github.io/filaments/

## The data

Everything is in [`data/filaments.csv`](data/filaments.csv), one row per spool.

| Column | Meaning |
| --- | --- |
| `id` | Number of the spool (`F001`), to write on a sticker |
| `brand`, `material`, `colour` | As printed on the box |
| `code` | Colour code of the maker, if there is one |
| `hex` | Colour as `#RRGGBB`; several, separated by spaces, for multicolour filaments |
| `total_g`, `left_g` | Grams on a full spool and grams left; `left_g` is blank if it was not weighed |
| `status` | `sealed`, `open` or `empty` |
| `location`, `notes` | Free text |
| `added` | Date the spool was added |

## Changing it

On the page, press **Add a spool**, or press a spool to edit it. GitHub opens with
the change already written in a new issue. Press **Create**: a workflow writes the
change to the CSV and closes the issue. Issues opened by other people are ignored.

The CSV can also be edited by hand.

## Files

- `index.html`, `style.css`, `app.js`: the page, with no dependencies.
- `scripts/apply_change.py`: applies one change to the CSV. Tests: `python3 -m unittest discover -s tests`.
- `scripts/build_catalogue.py`: rebuilds `data/bambu_colours.json`, the list of Bambu Lab
  colours that fills in the form, from the colour list that comes with
  [Bambu Studio](https://github.com/bambulab/BambuStudio).
