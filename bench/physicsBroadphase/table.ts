import {formatMs} from "../_harness";
import {PHASE_BUILD, PHASE_PAIRS, PHASE_RANDOM_QUERIES, PHASE_SWARM_QUERIES} from "./tickRunner";
import type {ContenderResult, SceneResult} from "./sceneResult";

const COLUMN_GAP = 2, CONTENDER_WIDTH = 15, COUNT_WIDTH = 11, RATIO_WIDTH = 8;
const RATIO_DECIMALS = 2, REBUILD_DECIMALS = 1;
const GRID_NAME = "EnemyGrid";
const NOT_APPLICABLE = "-";
const MS_WIDTH = formatMs(0).length;

function ratio(result: ContenderResult, baselineOrUndefined: ContenderResult | undefined): string {
    const text = baselineOrUndefined === undefined ? NOT_APPLICABLE : `${(result.totalMedianMs / baselineOrUndefined.totalMedianMs).toFixed(RATIO_DECIMALS)}x`;
    return text.padStart(RATIO_WIDTH);
}

function msOrDash(ms: number): string {
    return Number.isNaN(ms) ? NOT_APPLICABLE.padStart(MS_WIDTH) : formatMs(ms);
}

function labelOf(scene: SceneResult): string {
    return `${scene.spec.name} (${scene.itemCount})`;
}

function sceneColumnWidth(scenes: SceneResult[]): number {
    return Math.max(...scenes.map(scene => labelOf(scene).length)) + COLUMN_GAP;
}

function headerStart(scenes: SceneResult[], contenderWidth: number): string {
    return "scene".padEnd(sceneColumnWidth(scenes)) + "contender".padEnd(contenderWidth);
}

function rowStart(scene: SceneResult, result: ContenderResult, scenes: SceneResult[], contenderWidth: number): string {
    return labelOf(scene).padEnd(sceneColumnWidth(scenes)) + result.name.padEnd(contenderWidth);
}

export function resultTable(scenes: SceneResult[]): string[] {
    const lines = [headerStart(scenes, CONTENDER_WIDTH)
        + ["build", "pairs", "swarm q", "1k q", "total", "no pairs"].map(h => h.padStart(MS_WIDTH)).join(" ")
        + "pairs/tick".padStart(COUNT_WIDTH) + "vs grid".padStart(RATIO_WIDTH)];
    for (const scene of scenes) {
        const grid = scene.contenders.find(c => c.name === GRID_NAME);
        for (const result of scene.contenders) {
            const phases = result.phaseMedianMs;
            const swarmQueries = scene.spec.enemyGridArenaOrNull === null ? NaN : phases[PHASE_SWARM_QUERIES];
            lines.push(rowStart(scene, result, scenes, CONTENDER_WIDTH)
                + [formatMs(phases[PHASE_BUILD]), formatMs(phases[PHASE_PAIRS]), msOrDash(swarmQueries), formatMs(phases[PHASE_RANDOM_QUERIES]),
                    formatMs(result.totalMedianMs), formatMs(result.noPairsMedianMs)].join(" ")
                + result.pairsPerTick.toFixed(0).padStart(COUNT_WIDTH) + ratio(result, grid));
        }
    }
    return lines;
}

export function rebuildTable(scenes: SceneResult[], includes: (result: ContenderResult) => boolean): string[] {
    const contenderWidth = Math.max(CONTENDER_WIDTH, ...scenes.flatMap(s => s.contenders.map(c => c.name.length + COLUMN_GAP)));
    const lines = [headerStart(scenes, contenderWidth) + "rebuilds/100t".padStart(COUNT_WIDTH + COLUMN_GAP)
        + ["refit", "build", "pairs", "total", "no pairs"].map(h => h.padStart(MS_WIDTH)).join(" ")];
    for (const scene of scenes) {
        for (const result of scene.contenders.filter(includes)) {
            lines.push(rowStart(scene, result, scenes, contenderWidth) + result.rebuildsPer100Ticks.toFixed(REBUILD_DECIMALS).padStart(COUNT_WIDTH + COLUMN_GAP)
                + [msOrDash(result.refitMeanMsOrNaN), formatMs(result.phaseMedianMs[PHASE_BUILD]), formatMs(result.phaseMedianMs[PHASE_PAIRS]),
                    formatMs(result.totalMedianMs), formatMs(result.noPairsMedianMs)].join(" "));
        }
    }
    return lines;
}
