import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {CameraShakeSystem} from "@jsengine/engine/cameraControllers/2d";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {isConnectedClient, isNetworked, simulationStepMs} from "../session";
import {SwarmGameFlowSystem} from "../flow/gameFlowSystem";
import {breakCombo} from "./killScoring";

const UNSCALED = 1;
const NO_COMBO = 0;

export class GameFeelSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmGameFlowSystem, CameraShakeSystem];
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
        const networked = isNetworked(this.world);
        if (!networked) {
            state.simulationTimeScale = state.hitStopRemainingMs > 0 ? feel.hitStop.timeScale : UNSCALED;
            state.hitStopRemainingMs = Math.max(0, state.hitStopRemainingMs - realMs);
        }
        particlesOf(this.world).timeScale = networked ? UNSCALED : state.simulationTimeScale;
        if (!isConnectedClient(this.world) && state.phase === SwarmPhase.Playing) {
            state.runTimeMs += realMs;
            this.advanceCombo(state, simulationStepMs(this.world));
        }
    }

    private advanceCombo(state: SwarmState, stepMs: number): void {
        if (state.combo === NO_COMBO) return;
        state.comboRemainingMs -= stepMs;
        if (state.comboRemainingMs <= 0) breakCombo(state);
    }
}
