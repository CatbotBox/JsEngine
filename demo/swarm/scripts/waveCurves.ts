import type {EnemySpawn, WaveCurve} from "../generated/config";

const NO_SHARE = 0;

export function waveCurveValueAt(curve: WaveCurve, wavesAfterFirst: number): number {
    return Math.min(curve.max, curve.base + curve.perWave * wavesAfterFirst + curve.perWaveSquared * wavesAfterFirst * wavesAfterFirst);
}

export function enemyShareAt(enemy: EnemySpawn, wave: number): number {
    return wave < enemy.firstWave ? NO_SHARE : waveCurveValueAt(enemy.spawnShare, wave - enemy.firstWave);
}
