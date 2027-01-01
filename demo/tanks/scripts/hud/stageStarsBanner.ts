import {MS_PER_SECOND} from "@jsengine/engine/math";
import {formatHudLines} from "@jsengine/engine/ui";
import type {StageConfig, StarsText, TanksState} from "../../generated/resources";
import {clearedStageStarsOf, starTextOf} from "../progress/stageStars";

const FIRST_STAGE_NUMBER = 1;
const TENTHS_PER_SECOND = 10;
const TENTHS_DECIMALS = 1;

function shownSecondsOf(timeMs: number): string {
    return (Math.floor(timeMs * TENTHS_PER_SECOND / MS_PER_SECOND) / TENTHS_PER_SECOND).toFixed(TENTHS_DECIMALS);
}

export function soloClearLinesOf(text: StarsText, stage: Readonly<StageConfig>, state: Readonly<TanksState>): string[] {
    const stars = clearedStageStarsOf(stage, state.stageTimeMs, state.stageDeaths);
    return formatHudLines(text.clearLines, {
        stage: state.stage + FIRST_STAGE_NUMBER, clearPoints: state.clearPoints, quickPoints: state.quickPoints,
        clearedStar: starTextOf(text, stars.cleared), timeStar: starTextOf(text, stars.underPar), deathsStar: starTextOf(text, stars.fewDeaths),
        seconds: shownSecondsOf(state.stageTimeMs), parSeconds: stage.parSeconds, deaths: state.stageDeaths, starDeaths: stage.starDeaths,
    });
}
