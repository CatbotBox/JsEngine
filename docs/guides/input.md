# Input

A game asks for actions, such as "jump". A file in the project says which keys, buttons and sticks mean "jump". So the same
game works with a keyboard, a mouse, a gamepad and a finger.

<!-- example: examples/figure#move -->
![A small figure with a yellow hat jumps to the right; the words right and jump are lit](../images/figure-move.png)

Click or tap the picture, and the figure walks there. After the click you can also walk with the arrow keys or with A and D, jump
with Space and wave with E, or do it all with a gamepad. The words at the bottom light up while their action is on. You can also
**jump**<!-- press: jump --> or **wave**<!-- press: wave --> from here.

How fast it walks and how high it jumps is up to this game. Change it here:

<!-- code: examples/figure/scenes/move.scene.json#/entities/0/components keys: Walker live: Walker.unitsPerSecond Walker.jumpUnitsPerSecond Walker.gravityUnitsPerSecondSquared -->
```json
{
  "Walker": {
    "unitsPerSecond": 16,
    "jumpUnitsPerSecond": 36,
    "gravityUnitsPerSecondSquared": 130
  }
}
```

## Name your actions

The actions are in `assets/input.asset.json`. This is the one for jumping:

<!-- code: examples/figure/assets/input.asset.json#/fields/actions/2 keys: name keys buttons gamepadButtons -->
```json
{
  "name": "jump",
  "keys": [
    "Space",
    "Up",
    "W"
  ],
  "buttons": [],
  "gamepadButtons": [
    "South"
  ]
}
```

An action can have as many keys and buttons as you like. `South` is the lower one of the four buttons on the right of a gamepad, on
every make. Walking uses a stick as well:

<!-- code: examples/figure/assets/input.asset.json#/fields/actions/1 keys: name keys gamepadButtons gamepadAxes -->
```json
{
  "name": "moveRight",
  "keys": [
    "Right",
    "D"
  ],
  "gamepadButtons": [
    "DPadRight"
  ],
  "gamepadAxes": [
    {
      "axis": "LeftX",
      "direction": "Positive",
      "threshold": 0.1
    }
  ]
}
```

The engine reads this file and writes `generated/inputActions.ts` from it. If you misspell an action in your code, you see it at
once and not when somebody plays.

## Ask for an action

A system asks the `Input` resource. This one lets the figure jump:

<!-- code: examples/figure/scripts/jumping.ts#JumpingSystem.onUpdate -->
```ts
onUpdate(): void {
    const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
    const isJumpPressed = this.world.resources.get(Input).actionPressed(this._actions.jump);
    this._walkers.stream({read: {walker: Walker, position: LocalPosition}, write: {velocity: Velocity}}).forEach(({walker, position, velocity}) => {
        if (position.y < GROUND_Y) velocity.yUnitsPerSecond += walker.gravityUnitsPerSecondSquared * seconds;
        else velocity.yUnitsPerSecond = isJumpPressed ? -walker.jumpUnitsPerSecond : 0;
    });
}
```

There are four questions:

| Question | Answer |
| --- | --- |
| `actionPressed` | true in the tick in which it was pressed |
| `actionHeld` | true as long as it is down |
| `actionReleased` | true in the tick in which it was let go |
| `actionValue` | from 0 to 1, for a stick or a trigger |

## Walk with a key or a stick

A key is either up or down. A stick can also be half way. `actionAxis` takes two opposite actions and makes one number from -1 to 1
of them:

```ts
const direction = actionAxis(input, moveRight, moveLeft);
velocity.xUnitsPerSecond = direction * walker.unitsPerSecond;
```

With a key the figure walks at full speed. Push a stick only a little, and it strolls.

## Mouse, pen and finger

The left mouse button, a pen and a finger all count as the pointer. An action can list pointer buttons, as this one does:

<!-- code: examples/figure/assets/input.asset.json#/fields/actions/4 keys: name keys buttons -->
```json
{
  "name": "walkThere",
  "keys": [],
  "buttons": [
    "Left"
  ]
}
```

`pointerX` and `pointerY` say where the pointer is on the screen. A game mostly wants to know which place in the world that is.
`worldViewRectInto` finds the part of the world the camera shows, and `pointerWorldPositionInto` turns the pointer's place into a
place in there.

If the pointer is on a button of your user interface, the button gets the click and the actions don't.

## Buttons on the screen

A phone has no keys. The engine can draw sticks and buttons on the screen that work like those of a gamepad. Every action that
knows a gamepad button then works on a phone, and you change no code. They are in a file of the type `TouchControls`, which you list
under `resources` in `jsengine.project.json`:

```json
{
  "format": "jsengine-asset",
  "version": 1,
  "type": "TouchControls",
  "fields": {
    "visibility": "Auto",
    "leftStick": true,
    "buttons": [
      {"button": "South", "label": "Jump"}
    ]
  }
}
```

With `Auto` they show up when somebody touches the screen.

The controls lie over the picture. `"placement": "Beside"` keeps room for them next to it, or below it on an upright phone.
`"placement": "OverlayInLandscape"` lies over the picture on a sideways phone and keeps room below it on an upright one.

The left stick starts where the thumb lands, so nobody has to look for its middle. Over the picture it takes a thumb in most of the left
half of the screen. While your interface shows something to tap, the sticks keep to their corners and leave the rest to it. Those corners
still take taps, so turn `leftStick` and `rightStick` off while a menu that reaches into them is open. The right stick stays in its place: touch it above
its middle and it points up at once, which is what aiming needs. Without a right stick, the `South` button is drawn bigger.

A tank can have two levers instead of a stick, one for each track. Write `"leftStickStyle": "TrackLevers"`. Both levers up drives
ahead, one up and one down turns on the spot. Your game still reads the left stick, so its code stays the same. A thumb that slides from
a lever onto a button presses it and keeps the lever pushed; only the pause button (`Start`) needs its own tap.

To steer by leaning the phone, choose a `gyroMode`:

| `gyroMode` | What the player sees |
| --- | --- |
| `Off` | No tilt. This is the default. |
| `Button` | A `TILT` button switches it on and off. |
| `Automatic` | Tilt is on by itself, with no stick and no button. |

With `Automatic`, a browser that wants to ask first, as Safari on an iPhone does, asks at the first tap. If tilt is refused, or no
reading arrives within two seconds, the left stick comes back, so the game can still be played. It leaves again if readings arrive
later.

The lean arrives on two axes of its own, `TiltX` and `TiltY`, which only an action that binds them hears. Bind them beside the stick:

```json
"gamepadAxes": [
  {"axis": "LeftX", "direction": "Positive", "threshold": 0.15},
  {"axis": "TiltX", "direction": "Positive", "threshold": 0.15}
]
```

Leave them out of the actions that move through menus, and leaning never moves a selection. While a thumb is on the left stick or the
levers, the stick wins. The way the phone is held when tilt starts counts as level. Call `recalibrateTilt()` on the
`TouchControls` resource to take it again, for example when play goes on after a pause.

`conceal()` on the same resource hides every control while a menu is open, and `reveal()` brings them back. Tilt keeps running in
between.

## Name the right button

"Press Space" is no help to somebody who holds a gamepad. `lastInputDeviceOf` tells you what was used last. The example writes it at
the top:

<!-- code: examples/figure/scripts/deviceText.ts#DeviceTextSystem -->
```ts
export class DeviceTextSystem extends System {
    private readonly _texts = this.createEntityQuery([DeviceText, UiText]);

    onUpdate(): void {
        const text = `Last used: ${NAMES[lastInputDeviceOf(this.world)]}`;
        this._texts.stream({write: {label: UiText}}).forEach(({label}) => {
            if (label.text !== text) label.text = text;
        });
    }
}
```

## What to look out for

- Ask for actions in your systems, not for keys. Then a player can have other keys, and a gamepad works from the start.
- When the game loses the keyboard, for example because the player goes to another window, all keys count as let go.
- One key can be in several actions. Both are on then.
