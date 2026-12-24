# Scenes and prefabs

A scene is a file that lists the entities a game starts with. A prefab is a file with one thing you want to use many times. This
street is a scene. Its five houses are copies of one prefab.

<!-- example: examples/street#street -->
![Four yellow houses and a pink one beside a road](../images/street-street.png)

This is the prefab. Change its colour or its size, and the houses follow:

<!-- code: examples/street/prefabs/house.prefab.json#/entities/0/components keys: LocalScale RenderMesh live: LocalScale.xyz.0 LocalScale.xyz.1 LocalScale.xyz.2 RenderMesh.color -->
```json
{
  "LocalScale": {
    "xyz": [1, 1, 1]
  },
  "RenderMesh": {
    "mesh": {
      "path": "models/house.obj"
    },
    "color": "#ffcf3a"
  }
}
```

The pink house gets the new size too, but it keeps its colour. It has a colour of its own.

## A copy with its own value

A copy in a scene knows which prefab it comes from, and which of its fields it changes. This is the pink house:

<!-- code: examples/street/scenes/street.scene.json#/entities/3/components keys: RenderMesh PrefabInstance -->
```json
{
  "RenderMesh": {
    "mesh": {
      "path": "models/house.obj"
    },
    "color": "#ff6fa8"
  },
  "PrefabInstance": {
    "sourcePath": "prefabs/house.prefab.json",
    "overrides": [
      "/RenderMesh.color"
    ],
    "entities": [
      {
        "entity": 4,
        "id": 1
      }
    ]
  }
}
```

`overrides` lists the fields that belong to this copy. Here it is only the colour. Everything else comes from the prefab, so
when the prefab gets a new roof, the pink house gets it as well. The place and the turn of a copy are always its own.

You don't write this by hand. Put a copy into the scene in the editor and change what you like. The editor writes down which
fields you changed.

## Make a copy while the game runs

A game can also make copies itself, for balls, enemies or houses. Click or tap the street, or **build a house**<!-- press: buildHouse -->:

<!-- example: examples/street#street -->
![The street with three more houses behind the first row](../images/street-built.png)

This is the code for it:

<!-- code: examples/street/scripts/builder.ts#BuildingSystem.buildHouse -->
```ts
private buildHouse(prefab: PrefabAsset, firstLot: Readonly<LocalPosition>): void {
    const commands = commandBufferOf(this.world), lot = this._nextLot;
    if (lot in this._built) commands.destroyEntity(this._built[lot]);
    const house = this.world.resources.get(PrefabSpawner).spawn(commands, prefab);
    const position = house.rootComponent(LocalPosition);
    position.x = firstLot.x + lot * LOT_UNITS;
    position.y = firstLot.y;
    position.z = firstLot.z;
    this._built[lot] = house.root;
    this._nextLot = (lot + 1) % LOTS;
}
```

`PrefabSpawner` makes the copy and gives you its first entity, so you can set its place before anyone sees it. The changes go
into a command buffer. The engine carries them out together at a fixed point of the tick, when no system is walking over the
entities.

Where does the system get the prefab from? From a field. `Builder` is a component in the scene, and its field names the file:

<!-- code: examples/street/scenes/street.scene.json#/entities/5/components keys: Builder -->
```json
{
  "Builder": {
    "house": {
      "path": "prefabs/house.prefab.json"
    }
  }
}
```

This way you can swap the prefab without touching the code.

## Go to another scene

A game usually has several scenes: a menu, a first level, a second one. Press N, or **go to the other scene**<!-- press: nextScene -->:

<!-- example: examples/street#night -->
![The same street at night, lit by two street lamps](../images/street-night.png)

<!-- code: examples/street/scripts/nextScene.ts#NextSceneSystem.onUpdate -->
```ts
onUpdate(): void {
    if (!this.world.resources.get(Input).actionPressed(this._actions.nextScene)) return;
    const next = this._nextScenes.tryGetSingleton({scene: NextScene});
    if (next !== undefined && !worldSceneLoading(this.world)) loadWorldScene(this.world, next.scene.path);
}
```

`loadWorldScene` loads the files of the next scene in the background. When they are ready, the entities of the old scene go and
those of the new one come. Houses you built stay: they were made by the game and belong to no scene.

The scene a game starts with is named in `jsengine.project.json`:

<!-- code: examples/street/jsengine.project.json keys: name startScene -->
```json
{
  "name": "Street example",
  "startScene": "scenes/street.scene.json"
}
```

## What to look out for

- A scene holds data, never code. What the entities do comes from the systems.
- Name a scene or a prefab by its path in the project, such as `prefabs/house.prefab.json`.
- A prefab can have several entities, for example a car with four wheels. You always place and spawn it as one thing.
- A field you never changed on a copy follows the prefab. If a copy doesn't follow, look at its `overrides`.
