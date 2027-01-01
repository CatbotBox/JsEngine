import {MS_PER_SECOND} from "@jsengine/engine/math";
import type {ScoringConfig, StageConfig} from "../../generated/resources";

const NO_POINTS = 0;

export function scaledPointsOf(points: number, scoreMultiplier: number): number {
    return Math.round(points * scoreMultiplier);
}

export function killPointsOf(scoring: ScoringConfig, kills: number, scoreMultiplier: number): number {
    return scaledPointsOf(kills * scoring.pointsPerKill, scoreMultiplier);
}

export function quickClearPointsOf(scoring: ScoringConfig, stage: StageConfig, stageTimeMs: number, scoreMultiplier: number): number {
    const secondsUnderPar = stage.parSeconds - stageTimeMs / MS_PER_SECOND;
    return scaledPointsOf(Math.max(NO_POINTS, Math.floor(secondsUnderPar * scoring.quickClearPointsPerSecond)), scoreMultiplier);
}
