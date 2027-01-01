import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {ColumnSpan} from "@jsengine/engine/core";
import {actionAxis, Input} from "@jsengine/engine/input";
import {asFloat32Array, MS_PER_SECOND, Quaternions, Vec} from "@jsengine/engine/math";
import {PhysicsSettings} from "@jsengine/engine/physics";
import {LocalRotation} from "@jsengine/engine/translation";
import {TiltPivot} from "./components";
import {fractionOfPercent} from "./fractions";
import {loadedSettingsOf} from "./loadedSettings";
import {attractPlaybackOf} from "./attractPlayback";
import {settleShake, shakeAmplitudeNowRad} from "./viewShake";
import {MarbleConfig, MarblePhase, MarbleSettings, MarbleState} from "../generated/resources";
import type {TitleSway} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const LEVEL_RAD = 0;
const NO_YAW_RAD = 0;
const PITCH_THEN_ROLL = "XYZ";
const ROTATION_STRIDE = LocalRotation.f32Width;
const FULL_TURN_RAD = 2 * Math.PI;
const UPRIGHT = 1;
const INVERTED = -1;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const NO_SHAKE_RAD = 0;
const FIRST_SHAKE_STEP = 0;
const NEXT_SHAKE_STEP = 1;
const PIVOT_ROWS = {write: {rotation: LocalRotation}};

type PivotSpan = ColumnSpan<"rotation">;

function swayRad(sway: TitleSway, elapsedMs: number, periodMs: number): number {
    return sway.amplitudeRad * Math.sin(FULL_TURN_RAD * elapsedMs / periodMs);
}

function approach(current: number, target: number, maxStep: number): number {
    return current + Math.max(-maxStep, Math.min(maxStep, target - current));
}

export class MarbleTiltSystem extends System {
    private readonly pivots = this.createEntityQuery([TiltPivot, LocalRotation]);
    private readonly boardToView = Vec.alloc4();
    private readonly viewAngles = Vec.alloc3();
    private shakeStep = FIRST_SHAKE_STEP;
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleSettings);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources, config = resources.get(MarbleConfig), state = resources.get(MarbleState);
        const input = resources.get(Input), actions = this._actions;
        const deltaMs = this.world.time.deltaTimeMs, maxStep = config.tiltRadPerSecond * deltaMs / MS_PER_SECOND;
        const attract = attractPlaybackOf(this.world);
        if (state.phase === MarblePhase.Title && attract.playing) {
            state.tiltForwardRad = approach(state.tiltForwardRad, attract.tiltForwardRad, maxStep);
            state.tiltRightRad = approach(state.tiltRightRad, attract.tiltRightRad, maxStep);
        } else if (state.phase === MarblePhase.Title) {
            state.titleSwayMs += deltaMs;
            state.tiltForwardRad = approach(state.tiltForwardRad, swayRad(config.titleSway, state.titleSwayMs, config.titleSway.forwardPeriodMs), maxStep);
            state.tiltRightRad = approach(state.tiltRightRad, swayRad(config.titleSway, state.titleSwayMs, config.titleSway.rightPeriodMs), maxStep);
        } else {
            const settings = loadedSettingsOf(this.world), forwardSign = settings.invertTiltForward ? INVERTED : UPRIGHT;
            const steer = state.phase === MarblePhase.Playing ? config.maxTiltRad * fractionOfPercent(settings.tiltSensitivityPercent) : LEVEL_RAD;
            state.tiltForwardRad = approach(state.tiltForwardRad, forwardSign * steer * actionAxis(input, actions.tiltForward, actions.tiltBack), maxStep);
            state.tiltRightRad = approach(state.tiltRightRad, steer * actionAxis(input, actions.tiltRight, actions.tiltLeft), maxStep);
        }
        this.tiltGravity(state, config.gravityUnitsPerSecondSquared);
        settleShake(state, deltaMs);
        this.tiltView(state, shakeAmplitudeNowRad(state));
    }

    private tiltGravity(state: MarbleState, gravity: number): void {
        const right = state.tiltRightRad, forward = state.tiltForwardRad;
        Vec.set3(this.world.resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared,
            gravity * Math.sin(right),
            -gravity * Math.cos(right) * Math.cos(forward),
            gravity * Math.cos(right) * Math.sin(forward));
    }

    private tiltView(state: MarbleState, shakeRad: number): void {
        this.shakeStep = shakeRad > NO_SHAKE_RAD ? this.shakeStep + NEXT_SHAKE_STEP : FIRST_SHAKE_STEP;
        const shakeAngle = this.shakeStep * GOLDEN_ANGLE_RAD;
        Vec.set3(this.viewAngles, shakeRad * Math.cos(shakeAngle) - state.tiltForwardRad, NO_YAW_RAD, state.tiltRightRad + shakeRad * Math.sin(shakeAngle));
        Quaternions.eulerToQuatInto(this.boardToView, this.viewAngles, PITCH_THEN_ROLL);
        this.pivots.stream(PIVOT_ROWS).consumeSpans(this.turnPivots);
    }

    private readonly turnPivots = ({start, end, cols}: PivotSpan): void => {
        const rotations = cols.rotation!, rotation = asFloat32Array(this.boardToView);
        for (let i = start; i < end; i++) rotations.set(rotation, i * ROTATION_STRIDE);
    };
}
