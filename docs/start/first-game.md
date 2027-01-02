# Your first game

In this page you make a small game: a square that you move with the arrow keys, and a coin that jumps away when you pick
it up. It takes about ten minutes. You need the engine's folder with its packages installed, and
[bun](https://bun.sh). Run all commands from the engine's folder.

<!-- example: examples/first-game 5:3 -->
![The finished game: a blue square, a yellow coin and the score in the corner](../images/first-game.png)

This is the finished game. Move with the arrow keys or WASD. The square has a component named `PlayerMovement`: it moves
`20`<!-- live: PlayerMovement.speedUnitsPerSecond --> units per second. The coin has one named `Coin`, and its value is `1`<!-- live: Coin.value -->. You will see both in
the code below.

## Make a project

```sh
bun run jsengine new ../my-game --template 2d
bun run demo --project ../my-game
```

The first command makes a folder with a game that already runs. The second one builds it, serves it and prints an address
to open in your browser. Leave it running: it rebuilds the game when you save a file.

The same game also runs in a terminal. It is drawn with text characters there, and nothing in the project changes:

```sh
bun run demo --project ../my-game --target terminal
```

Press Escape to quit it.

## What is in the folder

- `jsengine.project.json` names the game and its first scene.
- `scenes/main.scene.json` lists what is in the game when it starts: a camera and a player.
- `scripts/` has your code.
- `assets/input.asset.json` says which keys mean "move left" and so on.
- `generated/` is written by the engine from your scripts. Don't edit it.

The player is not a class. It is an entry in the scene with a position, a picture, and a component named
`PlayerMovement`. That component is only data. It is declared in `scripts/playerMovement.ts`:

<!-- code: examples/first-game/scripts/playerMovement.ts#PlayerMovement -->
```ts
export class PlayerMovement extends Component {
    public speedUnitsPerSecond = DEFAULT_SPEED_UNITS_PER_SECOND;
}
```

The code that moves the player is a system in the same file. It runs once per tick, finds everything that has a
`PlayerMovement` and a position, and changes the position. You don't register it anywhere. The engine finds the
components and systems in `scripts/`.

## Add a coin

Make a file `scripts/coins.ts` with a component of your own:

```ts
import {Component} from "@jsengine/engine/core";

export class Coin extends Component {
    public value = 1;
}
```

In the editor, a double click on a script opens it in the program your computer uses for such files. Set `JSENGINE_EDITOR`
to choose another one: for VS Code that is `code`, or on a Mac without that command `open -a "Visual Studio Code"`. To edit a
script in the editor itself, right-click it and choose **Open in Code Panel**.

Then put a coin in the scene. You can do that in the editor (`bun run editor`), or with these commands, which change the
scene file for you:

```sh
bun run jsengine data create-entity scenes/main.scene.json Coin --project ../my-game
bun run jsengine data set scenes/main.scene.json Coin LocalPosition.xyz "[20, 10, 0]" --project ../my-game
bun run jsengine data add-component scenes/main.scene.json Coin Sprite '{"image": {"rows": [" ## ", "####", "####", " ## "], "palette": [{"char": "#", "rgb": "#ffcc33"}]}}' --project ../my-game
bun run jsengine data add-component scenes/main.scene.json Coin Coin --project ../my-game
bun run jsengine data set scenes/main.scene.json Player Sprite.tint "#66ccff" --project ../my-game
```

A `Sprite` is a picture. This one is drawn from rows of characters, with a colour for each character. It can also be a
PNG file. In 2D the camera shows position 0, 0 in the middle of the screen, x grows to the right and y grows
**downwards**.

The game shows a yellow coin now, and nothing happens when you touch it.

## Pick it up

A system does the picking up. Replace the contents of `scripts/coins.ts` with this:

<!-- code: examples/first-game/scripts/coins.ts -->
```ts
import {BeforeTranslationSystemGroup, Component, Resource, System} from "@jsengine/engine/core";
import {HALF, seededRandomOf} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {PlayerMovement, PlayerMovementSystem} from "./playerMovement";

const REACH_UNITS = 4;
const FIELD_WIDTH_UNITS = 60;
const FIELD_HEIGHT_UNITS = 36;
const RANDOM_SEED = 1;

export class Coin extends Component {
    public value = 1;
}

export class Score extends Resource {
    public points = 0;
}

export class CoinCollectingSystem extends System {
    private readonly _players = this.createEntityQuery([PlayerMovement, LocalPosition]);
    private readonly _coins = this.createEntityQuery([Coin, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [PlayerMovementSystem];
    }

    onUpdate(): void {
        const player = this._players.tryGetSingleton({position: LocalPosition})?.position;
        if (player === undefined) return;
        const score = this.world.resources.getOrCreate(Score);
        const random = seededRandomOf(this.world, RANDOM_SEED);
        this._coins.stream({read: {coin: Coin}, write: {position: LocalPosition}}).forEach(({coin, position}) => {
            if (Math.hypot(position.x - player.x, position.y - player.y) > REACH_UNITS) return;
            score.points += coin.value;
            position.x = (random.next() - HALF) * FIELD_WIDTH_UNITS;
            position.y = (random.next() - HALF) * FIELD_HEIGHT_UNITS;
        });
    }
}
```

What to notice:

- `createEntityQuery` asks for all entities that have these components. A second coin in the scene works without more
  code.
- `Score` is a resource: a value that the whole game has once. It does not belong to an entity.
- `updateAfter` says that this system runs after the player has moved. Without it, the engine is free to choose the order.
- `seededRandomOf` gives the same random numbers in every run. That makes a game repeatable, which helps in tests.

## Show the score

The last piece is a text. Make `scripts/scoreText.ts`:

<!-- code: examples/first-game/scripts/scoreText.ts -->
```ts
import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {UiText} from "@jsengine/engine/ui";
import {CoinCollectingSystem, Score} from "./coins";

export class ScoreText extends Component {
}

export class ScoreTextSystem extends System {
    private readonly _texts = this.createEntityQuery([ScoreText, UiText]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [CoinCollectingSystem];
    }

    onUpdate(): void {
        const score = this.world.resources.getOrCreate(Score);
        this._texts.stream({write: {label: UiText}}).forEach(({label}) => {
            const text = `Score: ${score.points}`;
            if (label.text !== text) label.text = text;
        });
    }
}
```

Add an entity for it to the scene:

```sh
bun run jsengine data create-entity scenes/main.scene.json "Score text" --project ../my-game
bun run jsengine data add-component scenes/main.scene.json "Score text" UiText --project ../my-game
bun run jsengine data add-component scenes/main.scene.json "Score text" ScoreText --project ../my-game
```

The system states two orders. `updateAfter` puts it after the coins, so it sees the points of the same tick. `systemGroup` puts
it with the other systems of the game, and that group runs before everything is drawn. Without them the new score could be drawn
one frame late.

`UiText` comes with the engine. `ScoreText` is yours and has no fields: it only marks the text that shows the score.

## Try something

- Give the coin a `value` of 5.
- Add a second coin with `create-entity`, at another position.
- Make the player slower each time it picks up a coin.

The same game also works without a script: [Your first game with blueprints](first-game-blueprints.md).

The next page explains the idea behind all of this:
[Entities, components and systems](../ideas/entities-components-systems.md).
