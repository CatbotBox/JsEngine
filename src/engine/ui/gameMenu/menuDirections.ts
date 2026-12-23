import type {World} from "../../core";
import {actionStepWithoutKeyDown} from "../../input/actionStepWithoutKeyDown";
import {GamepadStickRepeats} from "../../input/gamepadStickRepeats";
import {Input} from "../../input/input";
import type {InputAction} from "../../input/input";
import type {KeyDownEvent} from "../../input/inputEvent";
import type {Key} from "../../input/key";

const NO_STEPS = 0;
const ONE_STEP = 1;
const ONE_TICK = 1;
const NEVER_FOLLOWED = Number.NEGATIVE_INFINITY;

export class MenuDirections {
    private readonly _keysPressedHere = new Set<Key>();
    private readonly _padActionsPressedHere = new Set<InputAction>();
    private readonly _countedKeyDowns: KeyDownEvent[] = [];
    private _followedTick = NEVER_FOLLOWED;

    public forgetPresses(): void {
        this._keysPressedHere.clear();
        this._padActionsPressedHere.clear();
    }

    public follow(world: World, hearsKeys: boolean): void {
        const tick = world.time.tickCount;
        if (tick - this._followedTick > ONE_TICK) this.forgetPresses();
        this._followedTick = tick;
        this._countedKeyDowns.length = 0;
        for (const event of world.resources.get(Input).events) if (event.type === "keyDown") this.followKeyDown(event, hearsKeys);
    }

    public stepsOf(world: World, action: InputAction): number {
        const input = world.resources.get(Input), padSteps = this.stepsWithoutKeyDown(world, action) ? ONE_STEP : NO_STEPS;
        return padSteps + this._countedKeyDowns.filter(event => input.isActionEvent(event, action)).length;
    }

    private followKeyDown(event: KeyDownEvent, hearsKeys: boolean): void {
        if (!event.repeat && hearsKeys) this._keysPressedHere.add(event.key);
        else if (!event.repeat) this._keysPressedHere.delete(event.key);
        if (hearsKeys && this._keysPressedHere.has(event.key)) this._countedKeyDowns.push(event);
    }

    private stepsWithoutKeyDown(world: World, action: InputAction): boolean {
        if (!actionStepWithoutKeyDown(world, action)) return false;
        const repeats = world.resources.tryGet(GamepadStickRepeats)?.repeated(action) === true;
        if (!repeats) this._padActionsPressedHere.add(action);
        return this._padActionsPressedHere.has(action);
    }
}
