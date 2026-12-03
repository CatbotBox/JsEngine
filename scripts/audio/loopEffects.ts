import {FULL_GAIN, SILENCE} from "./soundSynth";
import {MUSIC_SAMPLE_RATE_HZ} from "./chipSynth";

const ECHO_SETTLING_PASSES = 3;

export function withLoopedEcho(dry: Float32Array, delaySamples: number, feedback: number, wetGain: number): Float32Array {
    const length = dry.length, wet = new Float32Array(length);
    for (let pass = 0; pass < ECHO_SETTLING_PASSES; pass++) {
        for (let i = 0; i < length; i++) {
            const source = (i - delaySamples + length) % length;
            wet[i] = dry[source] + feedback * wet[source];
        }
    }
    const mixed = new Float32Array(length);
    for (let i = 0; i < length; i++) mixed[i] = dry[i] + wetGain * wet[i];
    return mixed;
}

export function duckedOnBeats(samples: Float32Array, samplesPerBeat: number, depth: number, recoverSeconds: number): Float32Array {
    const ducked = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
        const sinceBeatSeconds = (i % samplesPerBeat) / MUSIC_SAMPLE_RATE_HZ;
        ducked[i] = samples[i] * (FULL_GAIN - depth * Math.exp(-sinceBeatSeconds / recoverSeconds));
    }
    return ducked;
}

export function mixedInto(target: Float32Array, source: Float32Array, gain: number): void {
    for (let i = 0; i < target.length; i++) target[i] += gain * source[i];
}

export function saturated(samples: Float32Array, drive: number): Float32Array {
    let peak = SILENCE;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    if (peak === SILENCE) return samples;
    const ceiling = Math.tanh(drive);
    return samples.map(sample => Math.tanh(drive * sample / peak) / ceiling);
}
