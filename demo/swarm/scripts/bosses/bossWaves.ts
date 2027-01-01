import type {World} from "@jsengine/engine/core";
import {BossKind, SwarmConfig} from "../../generated/resources";
import type {BossesConfig, BossStats} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";
import {playBossWarningSound, playWaveStartSound} from "../audio/sounds";

export const TWIN_LANCER_BODIES = 2;

const NO_BOSS_WAVES = 0;
const NO_WAVE = 0;
const NOT_IN_ORDER = -1;
const FIRST_APPEARANCE = 1;
const SINGLE_BODY = 1;

export function isBossWave(bosses: BossesConfig, wave: number): boolean {
    return bosses.everyWaves > NO_BOSS_WAVES && wave > NO_WAVE && wave % bosses.everyWaves === 0;
}

function appearanceIndexAt(bosses: BossesConfig, wave: number): number {
    return wave / bosses.everyWaves - FIRST_APPEARANCE;
}

export function bossKindAt(bosses: BossesConfig, wave: number): BossKind {
    const order = bosses.order;
    if (order.length === 0) throw new Error(`SwarmConfig.bosses.order is empty: list the bosses to cycle through in ${SWARM_CONFIG_FILE}`);
    return order[appearanceIndexAt(bosses, wave) % order.length];
}

export function firstWaveOfBossOrNone(bosses: BossesConfig, kind: BossKind): number | undefined {
    const appearance = bosses.order.indexOf(kind);
    return appearance === NOT_IN_ORDER || bosses.everyWaves <= NO_BOSS_WAVES ? undefined : (appearance + FIRST_APPEARANCE) * bosses.everyWaves;
}

export function bossCycleAt(bosses: BossesConfig, wave: number): number {
    return Math.floor(appearanceIndexAt(bosses, wave) / bosses.order.length);
}

export function bossStatsOf(bosses: BossesConfig, kind: BossKind): BossStats {
    switch (kind) {
        case BossKind.HiveQueen:
            return bosses.hiveQueen.stats;
        case BossKind.Juggernaut:
            return bosses.juggernaut.stats;
        case BossKind.TwinLancers:
            return bosses.twinLancers.stats;
    }
}

export function bossHitPointsAt(stats: BossStats, cycle: number): number {
    return stats.hitPoints + stats.extraHitPointsPerAppearance * cycle;
}

export function bodiesOf(kind: BossKind): number {
    return kind === BossKind.TwinLancers ? TWIN_LANCER_BODIES : SINGLE_BODY;
}

export function playWaveStartSoundFor(world: World, wave: number): void {
    if (isBossWave(world.resources.get(SwarmConfig).bosses, wave)) playBossWarningSound(world);
    else playWaveStartSound(world);
}
