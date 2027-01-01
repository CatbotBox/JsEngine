import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {lerpPackedRgb} from "@jsengine/engine/animation";
import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {GoalPad} from "./components";
import {fullEffectsShown} from "./effectsLevel";
import {MarbleFlowSystem} from "./marbleFlow";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/resources";
import type {GoalCelebration} from "../generated/resources";
import {MarbleShadowSystem} from "./marbleShadow";

const CELEBRATION_OVER_MS = 0;
const PAD_ROWS = {write: {mesh: RenderMesh}};

function padColorOf(celebration: GoalCelebration, state: MarbleState, pulsing: boolean): Color {
    if (!pulsing || state.phase !== MarblePhase.Won || state.celebrationRemainingMs <= CELEBRATION_OVER_MS) return celebration.padColor;
    const sinceGoalMs = celebration.resultsDelayMs - state.celebrationRemainingMs;
    const glow = HALF - HALF * Math.cos(FULL_TURN_RAD * sinceGoalMs / celebration.pulsePeriodMs);
    return lerpPackedRgb(celebration.padColor, celebration.pulseColor, glow);
}

export class GoalPadSystem extends System {
    private readonly pads = this.createEntityQuery([GoalPad, RenderMesh]);
    private _color = Color.BLACK;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleShadowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.pads);
    }

    onUpdate(): void {
        this._color = padColorOf(this.world.resources.get(MarbleConfig).goalCelebration, this.world.resources.get(MarbleState), fullEffectsShown(this.world));
        this.pads.stream(PAD_ROWS).consume(this.paint);
    }

    private readonly paint = ({mesh}: {mesh: RenderMesh}): typeof Unchanged | undefined => {
        if (mesh.color === this._color) return Unchanged;
        mesh.color = this._color;
        return undefined;
    };
}
