# Items and bags

The engine has items for any game: what kinds there are, bags and chests with places, tools that wear out, and things that a player
wears. The server does every step, and a step happens completely or not at all. It also counts all items that were made and used, so
that it notices when somebody has found a way to copy them.

## Say what items there are

Add `ItemKinds` to the resources in `jsengine.project.json`:

```json
{"type": "ItemKinds", "path": "assets/items.asset.json"}
```

and make the file, by hand or in the editor:

```json
{"format": "jsengine-asset", "version": 1, "type": "ItemKinds", "fields": {"kinds": [
    {"id": "ore", "name": "ore", "article": "a lump of", "plural": "lumps of ore", "mostInPlace": 20, "weight": 0.5},
    {"id": "pick", "name": "pick", "plural": "picks", "uses": 200, "tags": ["hand"], "numbers": [{"name": "digging", "value": 3}]}
]}}
```

- `mostInPlace` is how many fit in one place.
- An item with `uses` is a single thing. It has its own id, wears out, and never stacks.
- `tags` say where it fits. `numbers` and `abilities` say what it gives. Your game decides what they mean.
- `name`, `article` and `plural` make the sentences that players read. `texts` in the same file holds those sentences, also for other
  languages.

## Give a player a bag

`ItemContainer` is the bag and `WornItems` is what the player has on. Put them on the player's prefab, or add them in code:

```ts
commands.addComponent(player, Object.assign(new ItemContainer(), {size: 12}));
commands.addComponent(player, Object.assign(new WornItems(), {named: [
    {name: "hand", accepts: ["hand"]}, {name: "clothes", accepts: ["clothes"]}, {name: "shoes", accepts: ["shoes"]},
]}));
```

Then open them on the server, each with a key that stays the same:

```ts
const items = openItems(this.world);
items.open(bag, `bag/${connection.playerId}`);
```

`accepts` on the container lets in only kinds with one of these tags. `mostWeight` limits what all of it may weigh together.

Both components are [private](private-state.md): only the owner of the ghost gets them. Add `ShownWornItems` to a player to let
everybody see what they wear. It tells the kinds in the first eight places, not their wear or who made them.

Call `items.close(bag)` before you remove the player. The items are kept under the key, and `open` brings them back.

## Do something with them

All of these work on the server only. They return `undefined` when it's done, and a refusal with a `text` for the player when it isn't:

```ts
items.make(bag, {kind: "ore", count: 5});
items.move({from: bag, place: 0, to: chest, toPlace: 3, count: 2});
items.useUp(bag, {kind: "ore", count: 2});
items.wear(bag, 1);
items.repair(bag, 1);
```

Several steps can belong together. If one is refused or the code fails, none of them has happened:

```ts
const refusal = items.together(() =>
    items.useUp(bag, {kind: "ore", count: 3}) ?? items.make(bag, {kind: "pick", count: 1, maker: name}));
```

Don't change `places` yourself. The engine doesn't count that, and the check below names the container. Don't use the `playerId` as
`maker` either, because whoever holds the item can read it.

## Let a player ask

The page of a player can't change anything. It asks:

```ts
askToMoveItems(this.world, {from: me, place: 0, to: me, toPlace: 4});
askToMoveItems(this.world, {from: me, place: 2, to: me, toPlace: 0, toPart: ItemPart.Worn});
askToDropItems(this.world, {from: me, place: 1});

const {refusal} = this.world.resources.getOrCreate(ItemAnswers);
if (refusal !== undefined) this.show(refusal.text);
```

The server also compares what lies in that place with what the player saw there. When somebody else
was faster, the answer is "That isn't there any more.", and nobody gets a different item by accident.

Players may only use containers on their own ghost. Your game can allow more, for example a chest within reach:

```ts
items.mayUse = (connection, entity) => this.isNear(connection, entity) ? undefined : "That's too far away.";
```

Dropping works once the game says where things go:

```ts
items.dropPlace = (connection, stack) => this.newBundleAt(connection);
```

The function spawns a bundle, opens its container with a new key such as `ground/17` and returns it. When somebody has emptied it, call
`items.discard(bundle)`. `discard` counts what is still in there as used.

## Look into a chest, a cart or a market

What is in a container reaches only the owner of its ghost. Somebody else has to open it first:

```ts
askToOpenContainer(this.world, chest);
```

The server asks `items.mayUse`, the same rule as for moving. Without that rule nobody can open anything. It asks again on every tick, so
the container closes at once when the player walks away, when your game changes its mind, or when the chest is gone. Keep the rule quick.

While the container is open, its contents are on the page and change with everything that anybody does to it:

```ts
const container = openedContainer(this.world, chest);
if (container !== undefined) for (const {place, text, kindOrNone} of itemRows(container, itemKindsOf(this.world))) this.draw(place, text, kindOrNone?.picture);
```

`openedContainer` is `undefined` until everything has arrived. `itemRows` is a plain list, one row for each place, and works for the
player's own bag too. Move things in and out with `askToMoveItems` as above.

To close it, call `askToCloseContainer(this.world, chest)`. When the server closes it, `openContainersOf(this.world).lastEnd` has the
text of your rule:

```ts
const {lastEnd} = openContainersOf(this.world);
if (lastEnd?.textOrNone !== undefined) this.show(lastEnd.textOrNone);
```

- Several players can look into the same container. All of them see every change.
- Each player can have four open at once. Change `items.mostOpenForEach` for more.
- A container can have several hundred places. It arrives in parts, and after that only what changed is sent.
- After a lost connection all of them are closed. Ask again if the player still stands there.
- `mayUse` gets a third value, `part`: `ItemPart.Bag` or `ItemPart.Worn`. Look at it if your rule allows other players' ghosts.


## Keep them on the disk

Add the two collections to the format of [the world that stays](saved-worlds.md) and give the items the saved world:

```ts
const FORMAT = savedWorldFormat({game: "my-mine", collections: [...ITEM_COLLECTIONS, PLAYERS]});

const items = openItems(this.world, new SavedItemStore(this.world.resources.get(SavedWorld)));
```

Do this after the world is loaded. All containers that a step changes are written in one go, with the counts. After a crash the last
second can be missing, but an item is never in two bags and never in none.

## When items don't add up

Every ten seconds the server compares what was made and used with what exists, in all open and closed containers. It writes an error to
its log when a number is wrong, when the same single thing exists twice, or when something changed a container from outside. Ask for it
yourself with `items.differences()` and `items.copiedIds()`.
