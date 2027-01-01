import type {EnemySpawn, WaveConfig, WaveCurve} from "../../generated/resources";

const NO_SHARE = 0;
const NO_RAMP_STEPS = 0;
const ONE_WAVE = 1;

export function waveCurveValueAt(curve: WaveCurve, steps: number): number {
    return Math.min(curve.max, curve.base + curve.perWave * steps + curve.perWaveSquared * steps * steps);
}

export function rampStepsAt(waves: WaveConfig, wave: number): number {
    return Math.max(NO_RAMP_STEPS, wave - Math.max(waves.firstWave, waves.rampStartWave - ONE_WAVE));
}

export function enemyShareAt(enemy: EnemySpawn, wave: number): number {
    return wave < enemy.firstWave ? NO_SHARE : waveCurveValueAt(enemy.spawnShare, wave - enemy.firstWave);
}
