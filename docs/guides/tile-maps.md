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
| `clearsTo` | the `name` of the tile it becomes when somebody clears it away; your code decides who may, and empty means it stays |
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

## Show one tile by its name

`tilePicture` gives you the picture of a tile, for a `Sprite` or a `UiImage`, such as the thing a player holds or a button for it:

```ts
import {TileNeighbours, tilePicture} from "@jsengine/engine/tileMaps";

sprite.image = tilePicture(tileSet, "rubble");
icon.image = tilePicture(tileSet, "rock", TileNeighbours.NoneTheSame);
```

A tile with `edges` has 16 pictures. You get the one from the middle of its kind, or with `NoneTheSame` the one that stands alone. An
animated tile gives its first picture. On a server there are no pictures, so the answer is `undefined` there.

## Find a way over tiles

Entities that find their own way can also walk over the empty ground around the tiles, up to 16 tiles and more from the outermost one.
Put a wall of solid tiles around a level that nobody should leave. A path grid covers the whole area between the outermost tiles, so
keep maps with paths together: above about 16 million cells of the grid nothing finds a way, and the Console says so.

## Play on one map over the network

Give the entity of the map the component `NetworkTileMap`. The server then owns the map, and every player gets only the part around
their own character:

```json
"NetworkTileMap": {"mapId": 0, "radiusUnits": 96, "bytesPerSnapshot": 2000}
```

| Value | What it says |
| --- | --- |
| `mapId` | tells several maps in one scene apart |
| `radiusUnits` | how far from the player's `NetworkViewpoint` the map is sent |
| `bytesPerSnapshot` | how much of the map one player gets at most with each snapshot, nearest first |

The map travels in pieces of 16 by 16 tiles. Afterwards a player gets only what changes, and pieces far behind them are forgotten.
Choose a radius well beyond the edge of the screen, so that nobody sees a piece arrive.

You still paint the map in the editor. A web build leaves its tiles out of the scene, so nobody can read the whole map from the files of
your game. A page that isn't connected therefore has no map. A desktop build keeps the tiles, because it can be played alone.

Change tiles in a system of the `PredictedSimulationGroup`, which runs on the server and for the player who acts:

```ts
import {putTile, tilesKnownTo} from "@jsengine/engine/tileMaps/online";

const known = tilesKnownTo(this.world, map, owner.connectionId);
const {x, y} = slide.move(map, position.x, position.y, alongX, alongY, radiusUnits, known);
if (clears && kind.clearsTo !== CANNOT_BE_CLEARED) putTile(this.world, map, column, row, kind.clearsTo);
```

- `tilesKnownTo` says which pieces this player has. Pass it to `TileSlide`, and nobody walks into a piece they haven't got, neither on
  their own screen nor on the server.
- `putTile` changes the tile at once for the player who acts. If the server doesn't do the same, the old tile comes back, and
  `refusedTilesIn(world)` names it for one tick, for example to fade it in.

Check the reach and the time between two changes in that system too. The server runs the same code and has the last word.

## Keep what players change

In [a world that stays](saved-worlds.md), list the collections for tiles, and make a `SavedTileMap` when the map is loaded:

```ts
import {SavedTileMap, TILE_COLLECTIONS} from "@jsengine/engine/tileMaps/saving";

export const MINE = savedWorldFormat({game: "my-mine", collections: [PLAYERS, ...TILE_COLLECTIONS]});

const tiles = new SavedTileMap(this.world.resources.get(SavedWorld), map, "mine");
tiles.saveChanges();
```

Making it puts the players' changes into the map, so do that before the first player gets in. Call `saveChanges` in each tick after the
systems that change tiles. It saves one record for each changed piece of 16 by 16 tiles, and only the tiles that differ from the map your
game ships. The name `"mine"` tells several maps apart.

When a new version of your game has another map, the players' changes must not end up in the middle of something new:

- In a piece where you changed a tile yourself, the players' changes are dropped. All others stay.
- When less than half of the map is as it was, it counts as another map, and all changes are dropped. Pieces of one tile only, such as
  solid rock, don't count.
- The log says how many pieces were dropped. They are gone from the saved world then, and only in the backups from before.

`tiles.edition` is a number that grows with every other map. Save it with each player's place. If it is different when they come back, their
place was on the old map: let them begin at the start.

Tiles are saved by their names. You can change the letters of a tile set, but a tile with a new name counts as another tile.

For a map you don't ship, for example a random one, `TilePieceWatch` tells which pieces have changed since you last asked:

```ts
for (const {column, row, letters} of watch.takeChanged()) saved.set(TILES, `${column}/${row}`, letters.join(""));
```

Put a saved piece back with `map.putPiece(column, row, [...text])`.
