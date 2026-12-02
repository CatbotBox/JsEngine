import type {WaveCurve} from "../generated/config";

export function waveCurveValueAt(curve: WaveCurve, wavesAfterFirst: number): number {
    return Math.min(curve.max, curve.base + curve.perWave * wavesAfterFirst + curve.perWaveSquared * wavesAfterFirst * wavesAfterFirst);
}
