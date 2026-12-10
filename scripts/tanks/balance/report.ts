import {mean, P10, P50, P90, percentile} from "../../balance/stats";
import {RunScope} from "./runTypes";
import type {RunResult} from "./runTypes";
import {campaignClearPercent, playedResults, stageSummaryOf, stagesClearedOf} from "./stats";
import type {StageSummary} from "./stats";

const NO_DECIMALS = 0;
const ONE_DECIMAL = 1;
const NOT_SHOWN = "-";
const CELL = 8;
const WIDE_CELL = 14;
const COLUMN_GAP = 2;
const FIRST_STAGE_NUMBER = 1;
const NO_WAVES = 0;
const LINE_BREAK = "\n";

function fixed(value: number, decimals: number): string {
    return Number.isFinite(value) ? value.toFixed(decimals) : NOT_SHOWN;
}

function cell(text: string, width: number = CELL): string {
    return text.padStart(width);
}

export function runLine(result: RunResult): string {
    if (result.error !== null) return `${result.label} seed ${result.seed}: FAILED ${result.error}`;
    const stages = result.stages.map(stage => `s${stage.stage + FIRST_STAGE_NUMBER} ${stage.outcome} ${fixed(stage.seconds, NO_DECIMALS)}s `
        + `${stage.kills}-${stage.botKills} deaths ${stage.deaths} shots ${stage.shotsFired}`).join("; ");
    return `${result.label} seed ${result.seed}: score ${result.score} [${stages}]`;
}

function stagesOf(results: readonly RunResult[], stageCount: number): StageSummary[] {
    return Array.from({length: stageCount}, (_, stage) => stageSummaryOf(stage, results)).filter(summary => summary.played > 0);
}

function tableHeaderOf(unit: string): string {
    return [unit, "played", "clear%", "lost%", "timeout"].map(text => cell(text)).join("") + cell("clear s p10/50/90", WIDE_CELL + COLUMN_GAP)
        + ["deaths", "spawnD", "kills", "botK", "acc%", "points", "stuckS", "blocked"].map(text => cell(text)).join("");
}

const SURVIVAL_HEADER = tableHeaderOf("wave");

function wavesReachedOf(result: RunResult): number {
    return result.stages.length;
}

function survivalLine(played: readonly RunResult[]): string {
    const reached = played.map(wavesReachedOf), scores = played.map(result => result.score);
    return `waves reached p10/p50/p90 ${fixed(percentile(reached, P10), NO_DECIMALS)}/${fixed(percentile(reached, P50), NO_DECIMALS)}/${fixed(percentile(reached, P90), NO_DECIMALS)}`
        + ` mean ${fixed(mean(reached), ONE_DECIMAL)}, score p50 ${fixed(percentile(scores, P50), NO_DECIMALS)}`;
}

export function survivalReport(label: string, results: readonly RunResult[]): string {
    const played = playedResults(results), waves = Math.max(NO_WAVES, ...played.map(wavesReachedOf));
    const lines = [`== ${label}: ${results.length} survival runs (${results.length - played.length} failed)`, SURVIVAL_HEADER, ...stagesOf(played, waves).map(stageRow)];
    lines.push(`survival: ${survivalLine(played)}`);
    return lines.join(LINE_BREAK);
}

export function survivalSummaryTable(groups: readonly (readonly [string, readonly RunResult[]])[]): string {
    const labelColumn = Math.max(...groups.map(([label]) => label.length)) + COLUMN_GAP;
    const rows = groups.map(([label, results]) => label.padEnd(labelColumn) + survivalLine(playedResults(results)));
    return ["== survival summary", ...rows].join(LINE_BREAK);
}

const STAGE_HEADER = tableHeaderOf("stage");

function stageRow(summary: StageSummary): string {
    const seconds = `${fixed(summary.clearSecondsP10, NO_DECIMALS)}/${fixed(summary.clearSecondsP50, NO_DECIMALS)}/${fixed(summary.clearSecondsP90, NO_DECIMALS)}`;
    return [String(summary.stage + FIRST_STAGE_NUMBER), String(summary.played), fixed(summary.clearedPercent, NO_DECIMALS), fixed(summary.lostPercent, NO_DECIMALS), String(summary.timedOut)].map(text => cell(text)).join("")
        + cell(seconds, WIDE_CELL + COLUMN_GAP)
        + [fixed(summary.meanDeaths, ONE_DECIMAL), fixed(summary.meanSpawnDeaths, ONE_DECIMAL), fixed(summary.meanKills, ONE_DECIMAL), fixed(summary.meanBotKills, ONE_DECIMAL),
            fixed(summary.accuracyPercent, NO_DECIMALS), fixed(summary.pointsP50, NO_DECIMALS), fixed(summary.meanBotStuckSeconds, ONE_DECIMAL), String(summary.blockedSpawns)].map(text => cell(text)).join("");
}

export function configReport(label: string, results: readonly RunResult[], stageCount: number, scope: RunScope): string {
    const played = playedResults(results), summaries = stagesOf(played, stageCount);
    const lines = [`== ${label}: ${results.length} runs (${results.length - played.length} failed)`, STAGE_HEADER, ...summaries.map(stageRow)];
    const campaign = campaignClearPercent(summaries, scope, played, stageCount);
    if (scope === RunScope.Campaign) {
        const cleared = played.map(stagesClearedOf), scores = played.map(result => result.score);
        lines.push(`campaign: cleared ${fixed(campaign, NO_DECIMALS)}%, stages cleared p50 ${fixed(percentile(cleared, P50), NO_DECIMALS)} mean ${fixed(mean(cleared), ONE_DECIMAL)}, score p50 ${fixed(percentile(scores, P50), NO_DECIMALS)}`);
    } else lines.push(`campaign clear estimate (product of the stage clear rates): ${fixed(campaign, ONE_DECIMAL)}%`);
    return lines.join(LINE_BREAK);
}

export function summaryTable(groups: readonly (readonly [string, readonly RunResult[]])[], stageCount: number, scope: RunScope): string {
    const labelColumn = Math.max(...groups.map(([label]) => label.length)) + COLUMN_GAP;
    const header = "configuration".padEnd(labelColumn) + Array.from({length: stageCount}, (_, stage) => cell(`s${stage + FIRST_STAGE_NUMBER} clear%/s`, WIDE_CELL)).join("") + cell("campaign%", WIDE_CELL);
    const rows = groups.map(([label, results]) => {
        const played = playedResults(results), summaries = stagesOf(played, stageCount);
        const cells = Array.from({length: stageCount}, (_, stage) => {
            const summary = summaries.find(each => each.stage === stage);
            return cell(summary === undefined ? NOT_SHOWN : `${fixed(summary.clearedPercent, NO_DECIMALS)}/${fixed(summary.clearSecondsP50, NO_DECIMALS)}`, WIDE_CELL);
        });
        return label.padEnd(labelColumn) + cells.join("") + cell(fixed(campaignClearPercent(summaries, scope, played, stageCount), ONE_DECIMAL), WIDE_CELL);
    });
    return ["== summary (stage cells: clear% / median seconds to clear)", header, ...rows].join(LINE_BREAK);
}
