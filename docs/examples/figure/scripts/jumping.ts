import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {GROUND_Y} from "./field";
import {Walker} from "./walker";

export class JumpingSystem extends System {
    private readonly _walkers = this.createEntityQuery([Walker, LocalPosition, Velocity]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore() {
        return [MotionSystem];
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        const isJumpPressed = this.world.resources.get(Input).actionPressed(this._actions.jump);
        this._walkers.stream({read: {walker: Walker, position: LocalPosition}, write: {velocity: Velocity}}).forEach(({walker, position, velocity}) => {
            if (position.y < GROUND_Y) velocity.yUnitsPerSecond += walker.gravityUnitsPerSecondSquared * seconds;
            else velocity.yUnitsPerSecond = isJumpPressed ? -walker.jumpUnitsPerSecond : 0;
        });
    }
}
