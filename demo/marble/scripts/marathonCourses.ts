import {formatHudText} from "@jsengine/engine/ui";
import type {MarbleConfig, MarbleLevel, MedalTimes} from "../generated/resources";
import {FIRST_LEVEL_INDEX} from "./levels";
import {firstLevelOfSet, levelSetCount} from "./levelSets";
import type {MarathonRun} from "./rankedRuns";
import type {LevelSetMarathon, MarbleProgressData} from "./saveDocument";

export const EVERY_SET = -1;
const FIRST_SET = 0;
const ONE_SET = 1;
const NO_GEMS = 0;
const NO_RUNS: readonly MarathonRun[] = [];

export function marathonSets(config: MarbleConfig): readonly number[] {
    const count = levelSetCount(config);
    return count > ONE_SET ? [...config.levelSets.keys(), EVERY_SET] : [EVERY_SET];
}

export function marathonFirstLevel(config: MarbleConfig, setIndex: number): number {
    return setIndex < FIRST_SET ? FIRST_LEVEL_INDEX : firstLevelOfSet(config, setIndex);
}

export function marathonLevelCount(config: MarbleConfig, setIndex: number): number {
    return config.levelSets[setIndex]?.levelCount ?? config.levels.length;
}

export function marathonMedalTimes(config: MarbleConfig, setIndex: number): MedalTimes {
    return config.levelSets[setIndex]?.marathonMedalTimes ?? config.marathon.medalTimes;
}

export function marathonName(config: MarbleConfig, setIndex: number): string {
    return config.levelSets[setIndex]?.name ?? config.marathon.texts.everySetName;
}

function marathonLevels(config: MarbleConfig, setIndex: number): readonly MarbleLevel[] {
    const first = marathonFirstLevel(config, setIndex);
    return config.levels.slice(first, first + marathonLevelCount(config, setIndex));
}

export function marathonGemCount(config: MarbleConfig, setIndex: number): number {
    return marathonLevels(config, setIndex).reduce((total, level) => total + level.gemCount, NO_GEMS);
}

function marathonClearedCount(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): number {
    return marathonLevels(config, setIndex).filter(level => progress.records.has(level.id)).length;
}

export function marathonOpen(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): boolean {
    return marathonClearedCount(config, progress, setIndex) >= marathonLevelCount(config, setIndex);
}

export function anyMarathonOpen(config: MarbleConfig, progress: MarbleProgressData): boolean {
    return marathonSets(config).some(setIndex => marathonOpen(config, progress, setIndex));
}

export function marathonLockText(config: MarbleConfig, progress: MarbleProgressData, setIndex: number, format: string): string {
    const goal = config.levelSets[setIndex]?.name ?? config.marathon.texts.everyLevelGoal;
    return formatHudText(format, {goal, cleared: marathonClearedCount(config, progress, setIndex), count: marathonLevelCount(config, setIndex)});
}

export function firstMarathonLockText(config: MarbleConfig, progress: MarbleProgressData): string {
    return marathonLockText(config, progress, marathonSets(config)[FIRST_SET], config.marathon.texts.lockedDetailText);
}

function setMarathonOf(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): LevelSetMarathon | undefined {
    const levels = marathonLevels(config, setIndex);
    return progress.setMarathons.find(saved => saved.levels.length === levels.length && saved.levels.every((id, slot) => id === levels[slot].id));
}

export function marathonRunsOf(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): readonly MarathonRun[] {
    return setIndex < FIRST_SET ? progress.marathonRuns : setMarathonOf(config, progress, setIndex)?.topRuns ?? NO_RUNS;
}

export function rankedMarathonRuns(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): MarathonRun[] {
    if (setIndex < FIRST_SET) return progress.marathonRuns;
    const saved = setMarathonOf(config, progress, setIndex);
    if (saved !== undefined) return saved.topRuns;
    const added: LevelSetMarathon = {levels: marathonLevels(config, setIndex).map(level => level.id), topRuns: []};
    progress.setMarathons.push(added);
    return added.topRuns;
}

function runsOver(runs: readonly MarathonRun[], levelCount: number): MarathonRun[] {
    return runs.filter(run => run.splitsMs.length === levelCount);
}

export function keepCurrentMarathonRuns(config: MarbleConfig, progress: MarbleProgressData): void {
    progress.marathonRuns = runsOver(progress.marathonRuns, config.levels.length);
    const current = [...config.levelSets.keys()].map(setIndex => setMarathonOf(config, progress, setIndex));
    progress.setMarathons = current.flatMap(saved => saved === undefined ? [] : [{levels: saved.levels, topRuns: runsOver(saved.topRuns, saved.levels.length)}]);
}
