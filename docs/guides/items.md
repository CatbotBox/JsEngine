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

A player sees only what is in containers of their own ghost. Looking into a shared chest isn't built in yet.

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
