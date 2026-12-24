import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Key, PointerButton} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import {UiEvents, UiFocus, UiTextField} from "@jsengine/engine/ui";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {Reader} from "../shell/reader";
import {ColourTurn, typedColour} from "./liveColour";
import type {LiveValue} from "./liveValue";

const STEPS_WITH_SHIFT = 10;
const SINGLE_STEP = 1;
const STEP_BY_KEY: ReadonlyMap<Key, number> = new Map([[Key.Up, 1], [Key.Down, -1]]);

function stepsWith({shift}: {readonly shift: boolean}): number {
    return shift ? STEPS_WITH_SHIFT : SINGLE_STEP;
}

export class ColourTurning implements UiKeyHandler {
    private readonly _turn = new ColourTurn();
    private _held: Entity = NULL_ENTITY;
    private _lastX = 0;
    private _movedSteps = 0;
    private _turnedSteps = 0;

    public constructor(private readonly world: World) {
    }

    public reportsChangesOf(field: Entity): boolean {
        return this.valueAt(field) !== undefined;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const {key, ctrl, alt, meta} = event, direction = STEP_BY_KEY.get(key);
        if (direction === undefined || ctrl || alt || meta) return false;
        const value = this.valueAt(focused);
        if (value === undefined) return false;
        const field = this.world.entityManager.getComponent<UiTextField>(focused, UiTextField)!;
        value.change(this._turn.turned(typedColour(field.text, "submitted") ?? value.colour!, direction * stepsWith(event)));
        field.text = value.text;
        return true;
    }

    public turnByDrag(): Entity | undefined {
        const events = this.world.resources.get(UiEvents);
        for (const {target, button, x} of events.of("press")) if (button === PointerButton.Left) this.hold(target, x);
        let turned: Entity | undefined;
        for (const drag of events.of("drag")) {
            const value = drag.target === this._held && drag.button === PointerButton.Left ? this.valueAt(drag.target) : undefined;
            if (value === undefined) continue;
            this._movedSteps += (drag.x - this._lastX) * stepsWith(drag);
            this._lastX = drag.x;
            const steps = Math.trunc(this._movedSteps) - this._turnedSteps;
            if (steps === 0) continue;
            this._turnedSteps += steps;
            value.change(this._turn.turned(value.colour!, steps));
            turned = drag.target;
        }
        return turned;
    }

    private hold(face: Entity, x: number): void {
        this._held = this.world.resources.getOrCreate(UiFocus).focused === face ? NULL_ENTITY : face;
        this._lastX = x;
        this._movedSteps = 0;
        this._turnedSteps = 0;
    }

    private valueAt(face: Entity): LiveValue | undefined {
        const role = this.world.resources.tryGet(Reader)?.shown?.built.keys.get(face)?.role;
        return role?.kind === "value" && role.value.isTyped && role.value.colour !== undefined ? role.value : undefined;
    }
}
