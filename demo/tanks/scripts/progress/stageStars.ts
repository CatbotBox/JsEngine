import {MS_PER_SECOND} from "@jsengine/engine/math";
import type {StageConfig, StarsText} from "../../generated/resources";

export interface StageStars {
    readonly cleared: boolean;
    readonly underPar: boolean;
    readonly fewDeaths: boolean;
}

export const NO_STARS: StageStars = {cleared: false, underPar: false, fewDeaths: false};
export const STARS_PER_STAGE = 3;

const STAR_SEPARATOR = " ";

function starListOf(stars: StageStars): readonly boolean[] {
    return [stars.cleared, stars.underPar, stars.fewDeaths];
}

export function clearedStageStarsOf(stage: Readonly<StageConfig>, stageTimeMs: number, stageDeaths: number): StageStars {
    return {cleared: true, underPar: stageTimeMs < stage.parSeconds * MS_PER_SECOND, fewDeaths: stageDeaths <= stage.starDeaths};
}

export function mergedStarsOf(first: StageStars, second: StageStars): StageStars {
    return {cleared: first.cleared || second.cleared, underPar: first.underPar || second.underPar, fewDeaths: first.fewDeaths || second.fewDeaths};
}

export function starCountOf(stars: StageStars): number {
    return starListOf(stars).filter(Boolean).length;
}

export function starTextOf(text: StarsText, earned: boolean): string {
    return earned ? text.earned : text.missed;
}

export function stageStarsTextOf(text: StarsText, stars: StageStars): string {
    return starListOf(stars).map(earned => starTextOf(text, earned)).join(STAR_SEPARATOR);
}
