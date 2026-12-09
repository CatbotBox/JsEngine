import {MS_PER_SECOND} from "@jsengine/engine/math";
import type {ScoringConfig, StageConfig} from "../../generated/config";

const NO_POINTS = 0;

export function killPointsOf(scoring: ScoringConfig, kills: number): number {
    return kills * scoring.pointsPerKill;
}

export function quickClearPointsOf(scoring: ScoringConfig, stage: StageConfig, stageTimeMs: number): number {
    const secondsUnderPar = stage.parSeconds - stageTimeMs / MS_PER_SECOND;
    return Math.max(NO_POINTS, Math.floor(secondsUnderPar * scoring.quickClearPointsPerSecond));
}
