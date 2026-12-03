import {BeforeTranslationSystemGroup, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {Camera, CellsRenderBackend, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import {LocalPosition} from "@jsengine/engine/translation";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {isConnectedClient, isNetworked, presentsEffects, simulationStepMs} from "../session";
import {SwarmGameFlowSystem} from "../flow/gameFlowSystem";
import {breakCombo} from "./killScoring";
import {shakeAmplitudeNow} from "./impactFeel";

const UNSCALED = 1;
const NO_SHAKE = 0;
const NO_COMBO = 0;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const CAMERA_ROWS = {write: {position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class GameFeelSystem extends System {
    private _cameras = this.createEntityQuery([Camera, LocalPosition]);
    private _shakeSteps = 0;
    private _appliedX = NO_SHAKE;
    private _appliedY = NO_SHAKE;
    private _shakenCamera: Entity = NULL_ENTITY;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        const feel = this.world.resources.get(SwarmConfig).feel;
        const realMs = this.world.time.deltaTimeMs;
        if (!isNetworked(this.world)) {
            state.simulationTimeScale = state.hitStopRemainingMs > 0 ? feel.hitStop.timeScale : UNSCALED;
            state.hitStopRemainingMs = Math.max(0, state.hitStopRemainingMs - realMs);
        }
        if (!isConnectedClient(this.world) && state.phase === SwarmPhase.Playing) {
            state.runTimeMs += realMs;
            this.advanceCombo(state, simulationStepMs(this.world));
        }
        if (presentsEffects(this.world)) this.shakeCamera(state, realMs);
    }

    private advanceCombo(state: SwarmState, stepMs: number): void {
        if (state.combo === NO_COMBO) return;
        state.comboRemainingMs -= stepMs;
        if (state.comboRemainingMs <= 0) breakCombo(state);
    }

    private shakeCamera(state: SwarmState, realMs: number): void {
        state.shakeRemainingMs = Math.max(0, state.shakeRemainingMs - realMs);
        const amplitude = shakeAmplitudeNow(state);
        this._shakeSteps = amplitude > NO_SHAKE ? this._shakeSteps + 1 : 0;
        const angle = this._shakeSteps * GOLDEN_ANGLE_RAD;
        let x = amplitude * Math.cos(angle), y = amplitude * Math.sin(angle);
        if (this.world.resources.tryGet(CellsRenderBackend) !== undefined) {
            x = Math.round(x);
            y = Math.round(y / SCREEN_UNIT_HEIGHT_PER_WIDTH) * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        }
        state.shakeOffsetX = x;
        state.shakeOffsetY = y;
        if (x === this._appliedX && y === this._appliedY) return;
        this._cameras.stream(CAMERA_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            if (entity !== this._shakenCamera) {
                this._shakenCamera = entity;
                this._appliedX = NO_SHAKE;
                this._appliedY = NO_SHAKE;
            }
            position.x += x - this._appliedX;
            position.y += y - this._appliedY;
        });
        this._appliedX = x;
        this._appliedY = y;
    }
}
