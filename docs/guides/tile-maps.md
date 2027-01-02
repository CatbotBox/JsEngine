# Tile maps

A tile map is a level made of small pictures of the same size. You paint it in the editor, and one entity holds all of it.

## Make a tile set

A tile set says which tiles there are. Put a picture with all your tiles into the project, in rows and without gaps. In the
**Project** panel, right-click the picture and choose **Create Tile Set**. The editor asks how large one tile is in pixels and makes
a `TileSet` data asset with a tile for every part of the picture that isn't empty.

The **Data Assets** panel then shows its tiles. Each has a `letter`, and these values are worth a look:

| Value | What it says |
| --- | --- |
| `name` | what your code calls the tile |
| `solid` | bodies can't pass, when the map also has a `TileCollider` |
| `walkCost` | how much slower it is to cross, for entities that find their own way |
| `frames`, `frameMs` | how many pictures of the sheet it plays one after the other, and how long each stays |
| `edges` | 16 pictures follow each other on the sheet, and the map picks one by which neighbours are the same tile |

## Paint a map

Choose **Entity**, **Tile Map**. The new map is empty and selected. Press **B** or choose **Paint** in the toolbar, and the tiles
appear in the corner of the Scene view.

- **Brush** paints the chosen tile where you drag.
- **Eraser** takes tiles away.
- **Rectangle** fills everything from where you press to where you let go.
- **Fill** replaces a tile and all tiles of the same kind connected to it.
- **Alt**+click picks up the tile under the pointer.

Everything between pressing and letting go is one step for undo.

A map has no edge: paint wherever you like, also far away from the other tiles. Empty places cost nothing. Filling an empty place stops
at the outermost tiles of the map.

One stroke can paint 4,194,304 tiles, for example 2048 by 2048, and change 400,000 separate pieces, where tiles of one kind beside each
other in a row are one piece. When a fill or a rectangle would go over that, it changes nothing and the editor says so; do it in parts.

You can paint only one map at a time. To paint another one, select it in the Hierarchy. Painting works in 2D scenes.

## What the scene saves

The map is text in the scene file, one letter per tile and a dot where nothing is:

```json
{
  "LocalPosition": {},
  "LocalToWorld": {},
  "TileMap": {
    "tileSet": {
      "path": "assets/cave.asset.json"
    },
    "areas": [
      {
        "column": 0,
        "row": 0,
        "rows": [
          "####",
          "#..#",
          "####"
        ]
      }
    ]
  }
}
```

Each area says in which column and row its first letter lies. These numbers are below 0 left of and above the entity. The editor saves
a large map as several areas of up to 512 by 512 tiles and leaves out the empty ones.

## Change it from code

```ts
const cell = map.cellAt(position.x, position.y);
if (map.tileAt(cell)?.name === "crate") map.setTile(cell, undefined);
```

`cellAt` finds the cell at a place in the world, and `cellIn` the one in a column and row. A cell keeps its number however the map
changes, so you can remember it.

To change many tiles at once, pass them all to `change`. It returns what was there before, in the form `change` takes.

## Walk along walls without physics

`TileSlide` moves a circle over a map and keeps it out of solid tiles. It slides along walls and round corners, and a long step never
jumps over a wall. It needs no body and no `TileCollider`, and the same walk always ends at the same place, so it suits a character
that is predicted in an online game.

```ts
const {x, y} = slide.move(map, position.x, position.y, alongX, alongY, radiusUnits);
```

`isFree` says whether a circle fits somewhere, for example before you put a character there.

## Find a way over tiles

Entities that find their own way can also walk over the empty ground around the tiles, up to 16 tiles and more from the outermost one.
Put a wall of solid tiles around a level that nobody should leave. A path grid covers the whole area between the outermost tiles, so
keep maps with paths together: above about 16 million cells of the grid nothing finds a way, and the Console says so.
