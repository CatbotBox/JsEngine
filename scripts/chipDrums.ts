import {SILENCE, TWO_PI} from "./soundSynth";
import {OnePoleLowPass, SeededNoise} from "./synthNoise";
import {lowPassSmoothingOf, MUSIC_SAMPLE_RATE_HZ, samplesOfSeconds} from "./chipSynth";
import type {LoopTrack} from "./chipSynth";

const KICK_SECONDS = 0.3;
const KICK_START_HZ = 160;
const KICK_END_HZ = 45;
const KICK_PITCH_DECAY_SECONDS = 0.035;
const KICK_DECAY_SECONDS = 0.12;
const KICK_CLICK_SECONDS = 0.004;
const KICK_CLICK_GAIN = 0.3;

const SNARE_SECONDS = 0.22;
const SNARE_TONE_HZ = 185;
const SNARE_TONE_GAIN = 0.55;
const SNARE_TONE_DECAY_SECONDS = 0.045;
const SNARE_NOISE_DECAY_SECONDS = 0.07;
const SNARE_NOISE_CUTOFF_HZ = 4500;

const HAT_CUTOFF_HZ = 5000;
const CLOSED_HAT_SECONDS = 0.1;
const CLOSED_HAT_DECAY_SECONDS = 0.02;
const OPEN_HAT_SECONDS = 0.4;
const OPEN_HAT_DECAY_SECONDS = 0.11;
const CRASH_SECONDS = 1.6;
const CRASH_DECAY_SECONDS = 0.45;
const CRASH_CUTOFF_HZ = 3000;

function decay(sampleIndex: number, decaySeconds: number): number {
    return Math.exp(-sampleIndex / MUSIC_SAMPLE_RATE_HZ / decaySeconds);
}

export class DrumKit {
    private readonly noise: SeededNoise;

    public constructor(seed: number) {
        this.noise = new SeededNoise(seed);
    }

    public kick(track: LoopTrack, startSample: number, gain: number): void {
        const clickSamples = samplesOfSeconds(KICK_CLICK_SECONDS);
        let phaseCycles = SILENCE;
        for (let i = 0; i < samplesOfSeconds(KICK_SECONDS); i++) {
            const hz = KICK_END_HZ + (KICK_START_HZ - KICK_END_HZ) * decay(i, KICK_PITCH_DECAY_SECONDS);
            const click = i < clickSamples ? KICK_CLICK_GAIN * this.noise.next() : SILENCE;
            track.add(startSample + i, gain * (decay(i, KICK_DECAY_SECONDS) * Math.sin(TWO_PI * phaseCycles) + click));
            phaseCycles += hz / MUSIC_SAMPLE_RATE_HZ;
        }
    }

    public snare(track: LoopTrack, startSample: number, gain: number): void {
        const lowPass = new OnePoleLowPass(lowPassSmoothingOf(SNARE_NOISE_CUTOFF_HZ));
        for (let i = 0; i < samplesOfSeconds(SNARE_SECONDS); i++) {
            const tone = SNARE_TONE_GAIN * decay(i, SNARE_TONE_DECAY_SECONDS) * Math.sin(TWO_PI * SNARE_TONE_HZ * i / MUSIC_SAMPLE_RATE_HZ);
            track.add(startSample + i, gain * (tone + decay(i, SNARE_NOISE_DECAY_SECONDS) * lowPass.filter(this.noise.next())));
        }
    }

    public closedHat(track: LoopTrack, startSample: number, gain: number): void {
        this.highNoise(track, startSample, gain, CLOSED_HAT_SECONDS, CLOSED_HAT_DECAY_SECONDS, HAT_CUTOFF_HZ);
    }

    public openHat(track: LoopTrack, startSample: number, gain: number): void {
        this.highNoise(track, startSample, gain, OPEN_HAT_SECONDS, OPEN_HAT_DECAY_SECONDS, HAT_CUTOFF_HZ);
    }

    public crash(track: LoopTrack, startSample: number, gain: number): void {
        this.highNoise(track, startSample, gain, CRASH_SECONDS, CRASH_DECAY_SECONDS, CRASH_CUTOFF_HZ);
    }

    private highNoise(track: LoopTrack, startSample: number, gain: number, seconds: number, decaySeconds: number, cutoffHz: number): void {
        const lowPass = new OnePoleLowPass(lowPassSmoothingOf(cutoffHz));
        for (let i = 0; i < samplesOfSeconds(seconds); i++) {
            const white = this.noise.next();
            track.add(startSample + i, gain * decay(i, decaySeconds) * (white - lowPass.filter(white)));
        }
    }
}
