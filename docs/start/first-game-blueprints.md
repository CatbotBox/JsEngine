# Your first game with blueprints

This is the game from [Your first game](first-game.md), made without a script. Its four blueprints are drawings that the engine
turns into code. This page shows what is in them.

<!-- example: examples/first-game-blueprints 5:3 -->
![The finished game: a blue square, a yellow coin and the score in the corner](../images/first-game-blueprints.png)

Move with the arrow keys or WASD. The square has a component named `PlayerMovement`: it moves
`20`<!-- live: PlayerMovement.speedUnitsPerSecond --> units per second. The coin has one named `Coin`, and its value is
`1`<!-- live: Coin.value -->. Each of these components comes from a blueprint.

To look around in the game yourself, open it in the editor and double-click a file in the folder `blueprints`:

```sh
bun run editor --project docs/examples/first-game-blueprints
```

## Quit: an event and an action

A blueprint is made of boxes, called nodes. The smallest one here has two:

![Action Pressed, linked to Quit by a white line](../images/blueprints/quit.png)

A red node is an event. It starts the blueprint: this one when you press the key for the action `quit`, which is Escape. The white
line says what happens next. The blue node does something, and here it ends the game.

A blueprint makes a component with its own name. It runs for every entity that has the component. `Quit` is on the camera, because
it has to be somewhere. In the code version this is [`quit.ts`](../examples/first-game/scripts/quit.ts).

## Player movement: values

Coloured lines carry values: numbers are green, positions are orange. The green nodes work out a value, and they only do so when
another node needs it. Read this part from left to right:

![Get Variable speedUnitsPerSecond and Tick Seconds go into a Multiply node](../images/blueprints/movement-distance.png)

`speedUnitsPerSecond` is a variable of the blueprint. Every entity with the component has its own, and you can change it in the
Inspector. **Tick Seconds** is the time since the last tick. Multiplied, they give the distance for this tick.

![Two Action Axis nodes, each multiplied by the distance](../images/blueprints/movement-direction.png)

**Action Axis** is 1 while you hold one key, -1 while you hold the other, and 0 without a key. So each result is a step to the
side or up and down, or no step.

![Tick runs Add To Field LocalPosition.xyz, with the two steps as its value](../images/blueprints/movement-move.png)

The event **Tick** comes once per tick. It adds the two steps to the position of the player. Compare it with
[`playerMovement.ts`](../examples/first-game/scripts/playerMovement.ts).

## Coin: a decision

First the blueprint looks up two positions, the player's and its own:

![First With PlayerMovement gives the player, whose position is read, next to the coin's own position](../images/blueprints/coin-places.png)

**First With** finds an entity by its component. **Get Entity Field** reads from that entity, **Get Field** from the coin itself.

![The distance between them is compared with 4](../images/blueprints/coin-near.png)

If there is a player and it is less than 4 units away, the red line carries "true".

![Branch continues at true and adds the coin's value to Score.points](../images/blueprints/coin-score.png)

**Branch** goes on at `true` or at `false`. Nothing is linked to `false`, so a coin that is too far away does nothing more. At
`true`, the coin's value is added to the score. Then the coin jumps:

![Two random numbers make a new position for the coin](../images/blueprints/coin-jump.png)

The code version does the same in [Pick it up](first-game.md#pick-it-up).

## The score: a resource

The score belongs to no entity. It is a resource, which the game has once. This one is a small file:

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

To make one, open a blueprint and choose **New resource…** in the Inspector. Type a name and accept the suggested file. The panel
Data Assets opens, and **Add Field** gives the resource its first field. From then on, the list of nodes has four for that field: get, set, add
to, and changed.

Renaming the field in Data Assets also renames it in every blueprint that uses it. Scripts keep the old name until you change them.

## Score text: a reaction

**Join Text** puts the word and the points together:

![Get Resource Field Score.points goes into Join Text, after "Score: "](../images/blueprints/score-words.png)

The text entity shows the result:

![Resource Changed Score.points runs Set Field UiText.text](../images/blueprints/score-shown.png)

**Resource Changed** is an event too. It comes when the points are different from the tick before, and once at the start. The code
version is in [Show the score](first-game.md#show-the-score).

## Who runs first

The score text has to run after the coin, or it shows the new points a tick late. The coin has to run after the player has moved.
Both blueprints say so in the Inspector, under Order: the coin runs after `PlayerMovementSystem`, and the score text after
`CoinSystem`. A system is named after its blueprint's component.

## Try something

- Open the game in the editor and give the coin a `value` of 5.
- Let the player get slower with each coin. **Add To Entity Field** can change the speed.

The next page explains the idea behind all of this:
[Entities, components and systems](../ideas/entities-components-systems.md).
