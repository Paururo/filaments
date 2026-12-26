# Filament shelf

The 3D printing filaments I have at home and how much is left of each one, on a shelf
you can look around.

**Page: https://paururo.github.io/filaments/**

![A shelf with spools of many colours, and two 3D printers with four spools each](images/shelf.jpg)

<p>
<img src="images/bag.jpg" width="19%" alt="A sealed spool in its vacuum bag">
<img src="images/apart.jpg" width="19%" alt="A spool taken apart">
<img src="images/print.jpg" width="19%" alt="A small bacteriophage printed in four colours">
<img src="images/map.jpg" width="19%" alt="The spools arranged by colour">
<img src="images/fit.jpg" width="19%" alt="A spool with a hole too big for the AMS lite, beside the A1">
</p>

The spools in these pictures are an [example](https://paururo.github.io/filaments/?demo).

## What the page does

- **Shelf.** Each spool has its colour, its finish and as much thread as there is left.
  Sealed ones are in their vacuum bag. The ones in use are in the printers, an X1C with
  its AMS and an A1 with its AMS lite. Press a spool to pick it up, turn it or take it
  apart.
- **Try colours.** Prints a small piece with colours from the shelf, says if there is
  enough of each one, and suggests combinations.
- **Colour map.** Puts together the colours that look alike, and shows which Bambu Lab
  colours are the most different from the ones I have.
- **AMS fit.** Type the outer diameter, the inner diameter and the width of a spool, and it
  says if it fits in the AMS of each printer. The limits are the ones that Bambu Lab gives
  for the [AMS](https://wiki.bambulab.com/en/knowledge-sharing/notes-AMS) and the
  [AMS lite](https://wiki.bambulab.com/en/ams-lite/manual/faq), but for one: a spool under
  197 mm across fits in the AMS, with a warning that it may not turn well. If the size of a spool is in
  the list, its card says it too.
- **Numbers.** Grams of each material, what is running low, and the latest changes.
- **Stickers.** Labels to print, with a code that opens the card of the spool on a phone.
- **Search and filters.** Also by the grams a print needs, or by the closest colour to one
  in a photo. The list button shows the same spools as a table.

## Changing the list

The page only shows the list. The one way to change it is a commit to
[`data/filaments.csv`](data/filaments.csv), from a computer or with the pencil button on
GitHub. The page shows it in about a minute.

There is one row for each spool:

```csv
id,brand,material,colour,code,hex,total_g,left_g,outer_mm,inner_mm,width_mm,status,location,added,notes
F001,Bambu Lab,PLA Matte,Charcoal,,,1000,650,,,,open,X1C slot 1,2026-01-22,
F002,Polymaker,PLA Matte,Lavender,,#9A8FBF,1000,,200,55,65.6,sealed,,2026-01-22,
```

| Column | Meaning |
| --- | --- |
| `id` | Number of the spool, to write on a sticker |
| `brand`, `material`, `colour` | As printed on the box |
| `code` | Colour code of Bambu Lab, with five digits |
| `hex` | Colour as `#RRGGBB`. Several, separated by spaces, for multicolour filaments |
| `total_g`, `left_g` | Grams on a full spool, and grams left. `left_g` can be blank if it was not weighed |
| `outer_mm`, `inner_mm`, `width_mm` | Size of the spool: outer diameter, inner diameter (the hole) and width. The page draws the spool with them, and uses the usual size for the blank ones |
| `status` | `sealed`, `open` or `empty` |
| `location` | `X1C slot 1` to `4` or `A1 slot 1` to `4` for the printers, or any other text |
| `added` | Date the spool was added |
| `notes` | Free text. For Smartfil, write "Cardboard reel" if it is on that one, and the page draws it |

For Bambu Lab filaments the name or the code is enough: the rest comes from their
catalogue. Other brands need the `hex`.

Every commit is checked. If the list has a mistake, the commit gets a red cross with the
line and what is wrong in it.

## Files

- `index.html`, `style.css`, `js/`: the page. There is nothing to build. The 3D is drawn
  with [three.js](https://threejs.org), which is loaded from jsDelivr.
- `scripts/stamp_assets.py`: run it after changing `style.css` or `js/`, so that browsers
  do not keep the old files.
- `scripts/check_list.mjs`: looks for mistakes in the list. It runs on every commit.
- `scripts/build_catalogue.py`: rebuilds `data/bambu.json`, the Bambu Lab colours and
  densities, from the files that come with
  [Bambu Studio](https://github.com/bambulab/BambuStudio).
- `data/example.csv`: the spools of the example. The page shows them while the real list
  is empty.

Tests: `node --test` and `python3 -m unittest discover -s tests`.

To see the page on your computer: `python3 -m http.server`.
