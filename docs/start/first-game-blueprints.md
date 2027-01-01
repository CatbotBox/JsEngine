# Your first game with blueprints

This is the game from [Your first game](first-game.md), made without a script. Its code is drawn as blueprints: boxes, called
nodes, with lines between them.

<!-- example: examples/first-game-blueprints 5:3 -->
![The finished game: a blue square, a yellow coin and the score in the corner](../images/first-game-blueprints.png)

Move with the arrow keys or WASD and pick up the coin.

## Open it

Open the finished game in the editor:

```sh
bun run editor --project docs/examples/first-game-blueprints
```

Double-click a file in the folder `blueprints` to see its nodes. Press Play to try the game.

## What is in it

A blueprint makes a component and the system that works on it. You put the component on an entity in the scene, and the blueprint
runs for that entity.

| Blueprint | On | What it does |
| --- | --- | --- |
| `playerMovement` | Player | Moves its entity while a direction is held. |
| `coin` | Coin | Adds to the score when the player is near, then jumps to a random place. |
| `scoreText` | Score text | Writes the score into the text when the score changes. |
| `quit` | Camera | Ends the game when you press Escape. |

The score belongs to no entity. It is a resource, which the game has once. Its name, its field and its first value are in
`assets/score.asset.json`:

<!-- code: examples/first-game-blueprints/assets/score.asset.json keys: type schema fields -->
```json
{
  "type": "Score",
  "schema": {
    "points": "number"
  },
  "fields": {
    "points": 0
  }
}
```

The file is listed under `resources` in `jsengine.project.json`. `coin` changes the score with **Add To Resource Field**.
`scoreText` waits for **Resource Changed**.

Two blueprints also say when they run: `coin` after the player has moved, and `scoreText` after the coin. The details of a
blueprint show this under **Order**.

The next page explains the idea behind all of this:
[Entities, components and systems](../ideas/entities-components-systems.md).
