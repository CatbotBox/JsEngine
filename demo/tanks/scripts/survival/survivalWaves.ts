import type {BotScaling, SurvivalArena, SurvivalConfig, WaveCurve} from "../../generated/resources";
import {TANKS_CONFIG_FILE} from "../session";

export const FIRST_WAVE = 0;

const FIRST_WAVE_NUMBER = 1;
const MIN_WAVES_PER_ARENA = 1;
const MIN_BOTS = 1;
const NO_SHARE = 0;
const NO_LIVES = 0;
const ONE_LIFE = 1;
const UNSCALED = 1;
const HALF = 0.5;

interface LineupSlot {
    readonly style: number;
    readonly order: number;
}

export function waveNumberOf(wave: number): number {
    return wave + FIRST_WAVE_NUMBER;
}

export function waveCurveValueAt(curve: WaveCurve, steps: number): number {
    return Math.min(curve.max, curve.base + curve.perWave * steps);
}

export function survivalArenaAt(survival: SurvivalConfig, wave: number): SurvivalArena {
    const arenas = survival.arenas;
    if (arenas.length === 0) throw new Error(`TanksConfig.survival.arenas is empty: list at least one arena in ${TANKS_CONFIG_FILE}`);
    const rotation = Math.floor(wave / Math.max(MIN_WAVES_PER_ARENA, survival.wavesPerArena));
    return arenas[rotation % arenas.length];
}

export function waveBotCountOf(survival: SurvivalConfig, wave: number, teamMultiplier: number): number {
    return Math.max(MIN_BOTS, Math.round(waveCurveValueAt(survival.botCount, wave) * teamMultiplier));
}

export function waveFieldBotsOf(survival: SurvivalConfig, wave: number, extraBots: number, botPoints: number): number {
    return Math.max(MIN_BOTS, Math.min(botPoints, Math.floor(waveCurveValueAt(survival.fieldBots, wave)) + extraBots));
}

export function waveBotScalingOf(survival: SurvivalConfig, wave: number, difficulty: Readonly<BotScaling>, scaling: BotScaling): BotScaling {
    const sharpness = waveCurveValueAt(survival.botSharpness, wave);
    if (sharpness <= NO_SHARE) throw new Error(`TanksConfig.survival.botSharpness reaches ${sharpness} on wave ${waveNumberOf(wave)}: keep it above 0 in ${TANKS_CONFIG_FILE}`);
    const slowness = UNSCALED / sharpness;
    scaling.reactionMultiplier = difficulty.reactionMultiplier * slowness;
    scaling.aimHoldMultiplier = difficulty.aimHoldMultiplier * slowness;
    scaling.fireIntervalMultiplier = difficulty.fireIntervalMultiplier * slowness;
    return scaling;
}

export function waveKillMultiplierOf(survival: SurvivalConfig, wave: number): number {
    return waveCurveValueAt(survival.killMultiplier, wave);
}

export function waveClearPointsOf(survival: SurvivalConfig, wave: number): number {
    return Math.round(waveCurveValueAt(survival.waveClearPoints, wave));
}

export function livesGainedAfter(survival: SurvivalConfig, wave: number): number {
    const every = survival.extraLifeEveryWaves;
    return every > NO_LIVES && waveNumberOf(wave) % every === NO_LIVES ? ONE_LIFE : NO_LIVES;
}

function styleSharesAt(survival: SurvivalConfig, wave: number): number[] {
    const waveNumber = waveNumberOf(wave);
    return survival.styles.map(style => waveNumber < style.firstWave ? NO_SHARE : Math.max(NO_SHARE, waveCurveValueAt(style.share, waveNumber - style.firstWave)));
}

function styleCountsOf(shares: readonly number[], total: number, count: number): number[] {
    const exact = shares.map(share => share / total * count), counts = exact.map(Math.floor);
    const byRemainder = Array.from(exact.keys()).sort((a, b) => (exact[b] - counts[b]) - (exact[a] - counts[a]) || a - b);
    let left = count - counts.reduce((sum, each) => sum + each, NO_SHARE);
    for (const index of byRemainder) {
        if (left <= NO_SHARE) break;
        counts[index]++;
        left--;
    }
    return counts;
}

export function waveLineupOf(survival: SurvivalConfig, wave: number, count: number, lineup: number[]): number[] {
    const shares = styleSharesAt(survival, wave), total = shares.reduce((sum, share) => sum + share, NO_SHARE);
    if (total <= NO_SHARE) throw new Error(`no entry in TanksConfig.survival.styles fields bots on wave ${waveNumberOf(wave)}: give one a firstWave of ${FIRST_WAVE_NUMBER} in ${TANKS_CONFIG_FILE}`);
    const slots: LineupSlot[] = [];
    styleCountsOf(shares, total, count).forEach((styleCount, index) => {
        for (let each = 0; each < styleCount; each++) slots.push({style: survival.styles[index].style, order: (each + HALF) / styleCount});
    });
    slots.sort((a, b) => a.order - b.order);
    lineup.length = 0;
    for (const slot of slots) lineup.push(slot.style);
    return lineup;
}
