import type {SwarmConfig, WaveCurve} from "../../../demo/swarm/generated/resources";

export const SWARM_PERF_WAVE = 10;
export const SWARM_PERF_WAVE_ENEMIES = 2045;
export const SWARM_PERF_SPAWN_DURATION_MS = 10300;

const NO_BOSS_WAVES = 0;
const NO_GROWTH = 0;
const ARENA_INDEPENDENT_EXPONENT = 0;
const NO_EXTRA_PLAYER_ENEMIES = 0;

function pinCurve(curve: WaveCurve, value: number): void {
    curve.base = value;
    curve.perWave = NO_GROWTH;
    curve.perWaveSquared = NO_GROWTH;
    curve.max = value;
}

export function pinSwarmPerfLoad(config: SwarmConfig): void {
    config.bosses.everyWaves = NO_BOSS_WAVES;
    config.arena.scaling.enemyCountExponent = ARENA_INDEPENDENT_EXPONENT;
    config.coop.playerScaling.enemyCountPerExtraPlayer = NO_EXTRA_PLAYER_ENEMIES;
    pinCurve(config.waves.enemyCount, SWARM_PERF_WAVE_ENEMIES);
    pinCurve(config.waves.spawnDurationMs, SWARM_PERF_SPAWN_DURATION_MS);
}
