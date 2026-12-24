import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {actionAxis, Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {Field, FieldSystem} from "./field";
import {Walker} from "./walker";

const ARRIVED_UNITS = 0.1;

export class WalkTarget extends Component {
    public isSet = false;
    public x = 0;
}

export class WalkingSystem extends System {
    private readonly _walkers = this.createEntityQuery([Walker, WalkTarget, LocalPosition, Velocity]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [FieldSystem];
    }

    override updateBefore() {
        return [MotionSystem];
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const {moveLeft, moveRight, walkThere} = this._actions;
        const input = this.world.resources.get(Input), {pointer} = this.world.resources.getOrCreate(Field);
        const direction = actionAxis(input, moveRight, moveLeft);
        const isLed = input.actionHeld(walkThere) || input.actionPressed(walkThere);
        this._walkers.stream({read: {walker: Walker, position: LocalPosition}, write: {target: WalkTarget, velocity: Velocity}}).forEach(({walker, position, target, velocity}) => {
            if (isLed) Object.assign(target, {isSet: true, x: pointer.x});
            if (direction !== 0) target.isSet = false;
            const units = target.isSet ? target.x - position.x : 0;
            if (Math.abs(units) < ARRIVED_UNITS) target.isSet = false;
            velocity.xUnitsPerSecond = target.isSet ? this.towards(units, walker.unitsPerSecond) : direction * walker.unitsPerSecond;
        });
    }

    private towards(units: number, unitsPerSecond: number): number {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        return Math.sign(units) * Math.min(unitsPerSecond, Math.abs(units) / seconds);
    }
}
