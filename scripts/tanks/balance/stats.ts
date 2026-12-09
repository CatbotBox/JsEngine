import {mean, P10, P50, P90, percentile, PERCENT, share} from "../../balance/stats";
import {RunScope, StageOutcome} from "./runTypes";
import type {RunResult, StageResult} from "./runTypes";

export interface StageSummary {
    readonly stage: number;
    readonly played: number;
    readonly clearedPercent: number;
    readonly lostPercent: number;
    readonly timedOut: number;
    readonly clearSecondsP10: number;
    readonly clearSecondsP50: number;
    readonly clearSecondsP90: number;
    readonly meanDeaths: number;
    readonly meanSpawnDeaths: number;
    readonly meanKills: number;
    readonly meanBotKills: number;
    readonly accuracyPercent: number;
    readonly pointsP50: number;
    readonly meanBotStuckSeconds: number;
    readonly blockedSpawns: number;
}

function sum(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, 0);
}

export function playedResults(results: readonly RunResult[]): RunResult[] {
    return results.filter(result => result.error === null);
}

export function stageSummaryOf(stage: number, results: readonly RunResult[]): StageSummary {
    const plays: StageResult[] = results.flatMap(result => result.stages.filter(each => each.stage === stage));
    const cleared = plays.filter(play => play.outcome === StageOutcome.Cleared), clearSeconds = cleared.map(play => play.seconds);
    return {
        stage, played: plays.length,
        clearedPercent: share(cleared.length, plays.length),
        lostPercent: share(plays.filter(play => play.outcome === StageOutcome.Lost).length, plays.length),
        timedOut: plays.filter(play => play.outcome === StageOutcome.TimedOut).length,
        clearSecondsP10: percentile(clearSeconds, P10), clearSecondsP50: percentile(clearSeconds, P50), clearSecondsP90: percentile(clearSeconds, P90),
        meanDeaths: mean(plays.map(play => play.deaths)), meanSpawnDeaths: mean(plays.map(play => play.spawnDeaths)),
        meanKills: mean(plays.map(play => play.kills)), meanBotKills: mean(plays.map(play => play.botKills)),
        accuracyPercent: share(sum(plays.map(play => play.kills)), sum(plays.map(play => play.shotsFired))),
        pointsP50: percentile(plays.map(play => play.points), P50),
        meanBotStuckSeconds: mean(plays.map(play => play.botStuckSeconds)),
        blockedSpawns: sum(plays.map(play => play.blockedSpawns)),
    };
}

export function campaignClearPercent(summaries: readonly StageSummary[], scope: RunScope, results: readonly RunResult[], stageCount: number): number {
    if (scope === RunScope.Campaign) {
        const lastStage = stageCount - 1;
        return share(results.filter(result => result.stages.some(stage => stage.stage === lastStage && stage.outcome === StageOutcome.Cleared)).length, results.length);
    }
    if (summaries.length < stageCount) return Number.NaN;
    return summaries.reduce((product, summary) => product * summary.clearedPercent / PERCENT, PERCENT);
}

export function stagesClearedOf(result: RunResult): number {
    return result.stages.filter(stage => stage.outcome === StageOutcome.Cleared).length;
}
