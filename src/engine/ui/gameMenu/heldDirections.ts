import type {World} from "../../core";
import {GamepadStickRepeats} from "../../input/gamepadStickRepeats";
import {Input} from "../../input/input";
import type {InputAction} from "../../input/input";

const ONE_TICK = 1;
const NEVER_FOLLOWED = Number.NEGATIVE_INFINITY;

export class HeldDirections {
    private readonly _pressedHere = new Set<InputAction>();
    private _followedTick = NEVER_FOLLOWED;

    public forgetPresses(): void {
        this._pressedHere.clear();
    }

    public follow(world: World, directions: readonly InputAction[], isPressed: (direction: InputAction) => boolean): void {
        const tick = world.time.tickCount, input = world.resources.get(Input);
        if (tick - this._followedTick > ONE_TICK) this.forgetPresses();
        this._followedTick = tick;
        for (const direction of directions) {
            if (isPressed(direction)) this._pressedHere.add(direction);
            else if (input.events.some(event => event.type === "keyDown" && !event.repeat && input.isActionEvent(event, direction))) this._pressedHere.delete(direction);
        }
    }

    public repeats(world: World, direction: InputAction, hearsKeys: boolean): boolean {
        if (!this._pressedHere.has(direction)) return false;
        const input = world.resources.get(Input);
        return world.resources.tryGet(GamepadStickRepeats)?.repeated(direction) === true
            || (hearsKeys && input.events.some(event => event.type === "keyDown" && event.repeat && input.isActionEvent(event, direction)));
    }
}
