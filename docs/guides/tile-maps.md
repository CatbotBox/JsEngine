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

When you paint past the edge, the map grows. It stays where it is, and so do its other tiles. A stroke can enlarge a map to
4,194,304 tiles at most, for example 2048 by 2048 or 8192 by 512. The eraser never makes a map larger.

One stroke can change at most 400,000 separate pieces, where tiles of one kind beside each other in a row are one piece. Only a fill
or a rectangle over a very large, very busy map comes near that. It then changes nothing and the editor says so; do it in parts.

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
    "rows": [
      "####",
      "#..#",
      "####"
    ],
    "firstColumn": 0,
    "firstRow": 0
  }
}
```

`firstColumn` and `firstRow` are the numbers of the first column and row. They go below 0 when a map grows to the left or up.

## Change it from code

```ts
const cell = map.cellAt(position.x, position.y);
if (map.tileAt(cell)?.name === "crate") map.setTile(cell, undefined);
```

`cellAt` finds the cell at a place in the world, and `cellIn` the one in a column and row. Ask for a cell again after the size of the
map has changed, for example with `resizeTileMap`: the cells then have other numbers, while columns and rows keep theirs.

To change many tiles at once, pass them all to `change`. It returns what was there before, in the form `change` takes.
