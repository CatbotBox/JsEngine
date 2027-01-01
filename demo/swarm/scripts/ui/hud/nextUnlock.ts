import type {World} from "@jsengine/engine/core";
import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import {UnlockKind} from "../../../generated/resources";
import type {GameOverBanner, SwarmConfig, SwarmState, UnlockCondition} from "../../../generated/resources";
import {firstWaveOfBossOrNone} from "../../bosses/bossWaves";
import type {HighScoreBook} from "../../progress/highScores";
import {swarmProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";

const ANY_DIFFICULTY = "";
const NO_WAVE = 0;
const NO_PROGRESS = "";
const WAVES_TO_CLEAR = 1;
const NO_LINES: readonly string[] = [];

interface LockedOption {
    readonly name: string;
    readonly unlock: UnlockCondition;
}

interface NextUnlock {
    readonly option: LockedOption;
    readonly targetWave: number;
    readonly bestWave: number;
    readonly wavesLeft: number;
}

function lockedOptions(world: World, config: SwarmConfig): LockedOption[] {
    const unlocks = swarmProgressOf(world).unlocks;
    return [
        ...config.shipModels.filter((_, index) => !isShipUnlocked(config, unlocks, index)),
        ...config.difficulties.filter((_, index) => !isDifficultyUnlocked(config, unlocks, index)),
    ];
}

function targetWaveOf(config: SwarmConfig, unlock: UnlockCondition): number | undefined {
    switch (unlock.kind) {
        case UnlockKind.Unlocked:
            return undefined;
        case UnlockKind.ReachWave:
            return unlock.wave;
        case UnlockKind.ClearWave:
            return unlock.wave + WAVES_TO_CLEAR;
        case UnlockKind.DefeatBoss:
            return firstWaveOfBossOrNone(config.bosses, unlock.boss);
    }
}

function requiredDifficultyOf(unlock: UnlockCondition): string {
    return unlock.kind === UnlockKind.ClearWave ? unlock.difficulty : ANY_DIFFICULTY;
}

function bestSavedWave(book: HighScoreBook, requiredDifficulty: string): number {
    let best = NO_WAVE;
    for (const tables of [book.solo, book.coop]) {
        for (const [difficulty, entries] of tables) {
            if (requiredDifficulty !== ANY_DIFFICULTY && difficulty !== requiredDifficulty) continue;
            for (const entry of entries) best = Math.max(best, entry.wave);
        }
    }
    return best;
}

function nearestUnlock(world: World, config: SwarmConfig, runWave: number, runDifficulty: string): NextUnlock | undefined {
    const book = swarmProgressOf(world).highScores;
    let nearest: NextUnlock | undefined;
    for (const option of lockedOptions(world, config)) {
        const targetWave = targetWaveOf(config, option.unlock);
        if (targetWave === undefined) continue;
        const required = requiredDifficultyOf(option.unlock), countsRun = required === ANY_DIFFICULTY || required === runDifficulty;
        const bestWave = Math.max(bestSavedWave(book, required), countsRun ? runWave : NO_WAVE);
        const wavesLeft = Math.max(NO_WAVE, targetWave - bestWave);
        const nearer = nearest === undefined || wavesLeft < nearest.wavesLeft || (wavesLeft === nearest.wavesLeft && targetWave < nearest.targetWave);
        if (nearer) nearest = {option, targetWave, bestWave, wavesLeft};
    }
    return nearest;
}

function progressText(banner: GameOverBanner, next: NextUnlock): string {
    if (next.bestWave === NO_WAVE) return NO_PROGRESS;
    const format = next.option.unlock.kind === UnlockKind.DefeatBoss ? banner.bossProgressFormat : banner.waveProgressFormat;
    return formatHudText(format, {bossWave: next.targetWave, bestWave: next.bestWave});
}

export function nextUnlockLines(world: World, config: SwarmConfig, state: SwarmState, difficulty: string): readonly string[] {
    if (state.customRun) return NO_LINES;
    const next = nearestUnlock(world, config, state.wave, difficulty), banner = config.hud.gameOver;
    if (next === undefined) return NO_LINES;
    return formatHudLines(banner.nextUnlockLines, {name: next.option.name, hint: next.option.unlock.hint, progress: progressText(banner, next)});
}
