# A world that stays

A game server can keep its world on the disk. After a restart or a crash the players, their items and what they built are still there.
Your game says what is saved. The engine writes the changes about once a second.

The server has to run on Bun. On node, a server that is told to save doesn't start and says why.

## Say what is saved

A collection is a named group of records, and every record has a key. The shape says which fields a record has, with the same `SAVED_…`
shapes that save games use.

```ts
import {SAVED_COUNT, SAVED_NUMBER, SAVED_TEXT, savedMap, savedRecord} from "@jsengine/engine/saveData";
import {savedCollection, savedWorldFormat} from "@jsengine/engine/savedWorlds";

export const PLAYERS = savedCollection("players", savedRecord({
    place: savedRecord({x: SAVED_NUMBER, y: SAVED_NUMBER}),
    bag: savedRecord({items: savedMap(SAVED_COUNT)}),
}));
export const TILES = savedCollection("tiles", SAVED_TEXT);
export const MINE = savedWorldFormat({game: "my-mine", collections: [PLAYERS, TILES]});
```

Open the world in the `onCreate` of a system that runs on the server. Systems that use the world wait for it with
`requireResourceForUpdate(SavedWorld)`.

```ts
export class OpenMineSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override onCreate(): void {
        openSavedWorld(this.world, MINE);
    }

    public onUpdate(): void {
    }
}
```

The server lets nobody in before the world is loaded.

## Save a player

When a player joins, read their record and then follow it:

```ts
const saved = this.world.resources.get(SavedWorld);
const before = saved.get(PLAYERS, id);
// put the player at before?.place, or at the start when there is no record yet
saved.follow(PLAYERS, id, () => {
    const place = entityManager.getComponent<Place>(player, Place), bag = entityManager.getComponent<Bag>(player, Bag);
    return place && bag ? {place, bag} : undefined;
});
```

The engine calls the function before each save and writes the record if something in it is different. You can return components as they
are: only the fields in the shape are saved. `undefined` leaves the record as it was.

When the player leaves, call `saved.release(PLAYERS, id)` before you destroy the entity. It saves the player a last time and stops
following. The record stays for their next visit.

The key is up to your game. The engine saves no names and no addresses by itself. Use a random id for a player, not their name.

## Save everything else

```ts
saved.set(TILES, "12-7", pieceText);
saved.remove(DROPPED, itemId);
for (const [key, text] of saved.entries(TILES)) showPiece(key, text);
```

`set` copies the value at once, so changing it later changes nothing in the save. Cut a large map into pieces, for example 16 by 16
tiles, with one record for each piece. A change then writes one piece and not the whole map.

## Move things without copying or losing them

All changes since the last save are written as one step. Either the disk has all of them or none. The engine takes them between two
ticks, so do both halves of a move in the same tick:

```ts
bag.items.delete(itemId);
saved.set(DROPPED, itemId, {x: place.x, y: place.y});
```

If an item is on its way for several ticks, it needs a record of its own during that time.

## Why components aren't saved by themselves

The engine could write every component of an entity by its schema, as scenes do. It doesn't, for three reasons:

- When an entity is destroyed, only your game knows whether a player went home or an item was used up.
- A scene leaves out fields that have their default value. In a saved world, a new default would then change old players.
- Renaming a field in the code would change the saved data without anybody noticing.

## Start the server with a folder

```sh
JSENGINE_SAVED_WORLD=worlds/mine bun run jsengine run --target server --project my-mine
```

The folder then has `world.sqlite` and the folder `backups`. While the server runs there is also `world.sqlite-wal` with the newest
changes; it belongs to the first file. Without the variable the world is only in memory, and the server says so when it starts.

Every world needs a folder of its own. A second server on the same folder doesn't start.

## Change what is saved

A new version of your game may need other records. Raise `version`, and add a migration from the version before:

```ts
export const MINE = savedWorldFormat({
    game: "my-mine", version: 2, collections: [PLAYERS, TILES],
    migrations: {
        1: records => {
            for (const id of records.keys("players")) records.set("players", id, {...records.get("players", id), bag: {items: {}}});
        },
    },
});
```

A migration sees the data as it was written, without shapes. Older data goes through all migrations in turn. The result is saved in one
step, and the old data is backed up first. For a field that is only new, `savedOr(shape, () => value)` is enough and the version can stay.

The server doesn't start, and leaves the file as it is, when the data

- comes from a newer version of the game or of JsEngine,
- belongs to another game or program,
- is damaged, or has a record that doesn't fit its shape,
- can't be written to, because the disk is full or read-only.

## Stop, crash, and a disk that fails

`SIGTERM` and Ctrl+C save the last changes and end the server within about five seconds. A systemd service needs no setting for that.

If the server crashes or is killed, the last second is missing, or two when the disk is slow. After a power cut it can be the same, or
more with a disk that says it has written something when it hasn't.

When the disk is full, read-only or too slow, the game goes on. The changes wait in memory and the server tries again, at least every 15
seconds. The log says `THE WORLD OF … IS NOT BEING SAVED` with the reason, once a minute. What waits is never more than the latest state of each
record. Your game can show the same:

```ts
const {failureOrNone, problemOrNone, waitingRecords, msSinceSaved} = saved.status;
```

`problemOrNone` is about the backup. The world itself is being saved then.

A value that couldn't be loaded again, such as a position that is not a number, is an error. `set` throws it. In a followed record it
holds back the whole save until the value is right, because saving the rest could copy or lose an item.

## Backups

With the first save of each day the server writes `backups/world-2027-01-02.sqlite` and checks that it can be read. It keeps the last
seven. Before a migration it also writes a file such as `world-before-version-2-2027-01-02T101500.sqlite`, and keeps seven of those.
It deletes only files with such names that JsEngine has written. Copy the folder to another computer now and then: a broken disk takes
the backups with it.

To go back to a backup:

1. Stop the server.
2. Move the old world away, with its `-wal` file if there is one: `mkdir old && mv world.sqlite* old/`
3. Copy the backup: `cp backups/world-2027-01-02.sqlite world.sqlite`
4. Start the server.

If `world.sqlite` is missing and there are backups, the server doesn't start with an empty world. To begin a new one, move `backups`
away too.

## Keep it somewhere else

`SavedWorldStore` has three methods: `load`, `save` with one batch, and `close`. `save` has to write all of a batch or nothing, and fail
only when nothing was written. Insert your own with `world.resources.insert(new SavedWorldPlace(store))` before `openSavedWorld`. The
engine has one for SQLite and one in memory, `MemorySavedWorldStore`, for tests and single players.

The whole world is loaded at the start and stays in memory as text. A world with so many records that they don't fit needs another way.
