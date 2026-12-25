# Filament shelf

The 3D printing filaments I have at home and how much is left of each one, on a shelf
you can look around.

**Page: https://paururo.github.io/filaments/**

![A shelf with spools of many colours, and two 3D printers with four spools each](images/shelf.jpg)

<p>
<img src="images/bag.jpg" width="24%" alt="A sealed spool in its vacuum bag">
<img src="images/apart.jpg" width="24%" alt="A spool taken apart">
<img src="images/print.jpg" width="24%" alt="A small bacteriophage printed in four colours">
<img src="images/map.jpg" width="24%" alt="The spools arranged by colour">
</p>

The spools in these pictures are an [example](https://paururo.github.io/filaments/?demo).

## What the page does

- **Shelf.** Each spool has its colour, its finish and as much thread as there is left.
  Sealed ones are in their vacuum bag. The ones in use are in the printers, an X1C with
  its AMS and an A1 with its AMS lite. Press a spool to pick it up, turn it, take it apart
  or weigh it.
- **Try colours.** Prints a small piece with colours from the shelf, says if there is
  enough of each one, and suggests combinations.
- **Colour map.** Puts together the colours that look alike, and shows which Bambu Lab
  colours are the most different from the ones I have.
- **Numbers.** Grams of each material, what is running low, and the latest changes.
- **Stickers.** Labels to print, with a code that opens the card of the spool on a phone.
- **Search and filters.** Also by the grams a print needs, or by the closest colour to one
  in a photo. The list button shows the same spools as a table.

## Changing it

Changes made on the page wait in the browser until you press **Save**. Then GitHub opens
with the changes written in a new issue. Press **Create**: a workflow writes them to the
CSV and closes the issue. Issues opened by other people are ignored.

The CSV can also be edited by hand.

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
| `location` | `X1C slot 1` to `4` and `A1 slot 1` to `4` are the printers; any other text is fine too |
| `notes` | Free text |
| `added` | Date the spool was added |

## Files

- `index.html`, `style.css`, `js/`: the page. There is nothing to build. The 3D is drawn
  with [three.js](https://threejs.org), which is loaded from jsDelivr.
- `scripts/stamp_assets.py`: run it after changing `style.css` or `js/`, so that browsers
  do not keep the old files.
- `scripts/apply_change.py`: writes the changes of an issue to the CSV.
- `scripts/build_catalogue.py`: rebuilds `data/bambu.json`, the Bambu Lab colours and
  densities, from the files that come with
  [Bambu Studio](https://github.com/bambulab/BambuStudio).
- `data/example.csv`: the spools of the example. The page shows them while the real list
  is empty.

Tests: `python3 -m unittest discover -s tests` and `node --test`.

To see the page on your computer: `python3 -m http.server`.
