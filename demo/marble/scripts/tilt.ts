import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {actionAxis, Input} from "@jsengine/engine/input";
import {MS_PER_SECOND, Vec} from "@jsengine/engine/math";
import {PhysicsSettings} from "@jsengine/engine/physics";
import {MarbleConfig, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const LEVEL_RAD = 0;

function approach(current: number, target: number, maxStep: number): number {
    return current + Math.max(-maxStep, Math.min(maxStep, target - current));
}

export class MarbleTiltSystem extends System {
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources, config = resources.get(MarbleConfig), state = resources.get(MarbleState);
        const input = resources.get(Input), actions = this._actions;
        const steer = state.won ? LEVEL_RAD : config.maxTiltRad;
        const maxStep = config.tiltRadPerSecond * this.world.time.deltaTimeMs / MS_PER_SECOND;
        state.tiltForwardRad = approach(state.tiltForwardRad, steer * actionAxis(input, actions.tiltForward, actions.tiltBack), maxStep);
        state.tiltRightRad = approach(state.tiltRightRad, steer * actionAxis(input, actions.tiltRight, actions.tiltLeft), maxStep);
        const gravity = config.gravityUnitsPerSecondSquared;
        Vec.set3(resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared,
            gravity * Math.sin(state.tiltRightRad),
            -gravity * Math.cos(state.tiltRightRad) * Math.cos(state.tiltForwardRad),
            gravity * Math.sin(state.tiltForwardRad));
    }
}
