# Things to use

Doors, levers, chests, rocks to mine: a player stands beside something and presses one button. The engine finds the nearest thing that
fits and tells you its word, such as "Open". It works the same for keys, a gamepad and touch, alone and online.

## Mark a thing

Give it an `InteractionSpot`:

```json
"InteractionSpot": {"kind": "door", "action": "Open", "tool": "", "exceptTool": "", "reachUnits": 3}
```

| Value | What it says |
| --- | --- |
| `kind` | what your code calls it |
| `action` | the word for the player |
| `tool` | the tool that is needed. Empty means any or none |
| `exceptTool` | with this tool in hand the thing isn't offered, for example the hook this tool hangs on |
| `reachUnits` | how near the player has to be |

It needs a `LocalToWorld` and should stand still. For a thing that moves, a player online would see it in another place than the server.

## Let a character use it

Give the character `Interactor` and `ActionInput`. `inputAction` names an action of your input map. Set `tool` yourself whenever the tool
in hand changes.

In 2D the depth doesn't count. Turn `countsDepth` on in a game where it does.

After `InteractionSystem` has run, the character's `Interactor` says:

- `spot`: the thing in reach, or `NULL_ENTITY`. Read its `action` and write it on your button.
- `spotForOtherTool`: a thing in reach that needs another tool, for a hint such as "Needs a key".
- `isPressed`: true for one tick when the button goes down. `wasHeld` stays true while it is down.

```ts
export class OpenDoorSystem extends System {
    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [InteractionSystem];
    }

    public onUpdate(): void {
        this._people.stream({read: {interactor: Interactor}}).consume(({interactor}) => {
            if (interactor.isPressed) this.open(interactor.spot);
        });
    }
}
```

The system runs on the server and for the player who acts, so the door opens at once, and the server has the last word about reach, tool
and rules.

## Rules of your own

```ts
world.resources.getOrCreate(InteractionRules).add((person, spot) => !this.isEmptyFor(person, spot));
```

What a rule forbids isn't offered, and the next nearest thing is. Add a rule on both sides, and use only what both sides know.

## The right moment

For a press that has to come at the right time, compare ticks, not milliseconds on a clock:

```ts
const timing = pressTimingAt(tick, {opensTick, bestTick, closesTick, perfectWithinTicks});
```

It is `TooEarly`, `Good`, `Perfect` or `TooLate`. `tick` is the one in `PredictionTick`. A player's page runs a little ahead of the
server, so the press arrives before its tick comes and 150 ms of delay change nothing. The page can't claim an earlier tick: the server
leaves out inputs for ticks that are over. A press that arrives late counts when it arrives, as long as the button is still down.
