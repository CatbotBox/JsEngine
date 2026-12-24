import {SpriteAnimator} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {FieldEdgeSystem, GROUND_Y} from "./field";

const LEFT = "Left";
const WAVE_SECONDS = 1.2;
const STEPS_UNITS_PER_SECOND = 15;
const FASTEST_STEPS = 3;
const NORMAL_SPEED = 1;

export class Waving extends Component {
    public secondsLeft = 0;
}

export class WalkerClipSystem extends System {
    private readonly _walkers = this.createEntityQuery([Waving, LocalPosition, Velocity, SpriteAnimator]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [FieldEdgeSystem];
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input), seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        const isWaveAsked = input.actionPressed(this._actions.wave) || input.actionHeld(this._actions.wave);
        this._walkers.stream({read: {position: LocalPosition, velocity: Velocity}, write: {waving: Waving, animator: SpriteAnimator}}).forEach(({position, velocity, waving, animator}) => {
            const pace = Math.abs(velocity.xUnitsPerSecond);
            waving.secondsLeft = isWaveAsked ? WAVE_SECONDS : pace > 0 ? 0 : waving.secondsLeft - seconds;
            const clip = position.y < GROUND_Y ? "air" : pace > 0 ? "walk" : waving.secondsLeft > 0 ? "wave" : "idle";
            const isLeft = pace > 0 ? velocity.xUnitsPerSecond < 0 : animator.clip.endsWith(LEFT);
            animator.play(isLeft ? clip + LEFT : clip);
            animator.speed = clip === "walk" ? Math.min(pace / STEPS_UNITS_PER_SECOND, FASTEST_STEPS) : NORMAL_SPEED;
        });
    }
}
