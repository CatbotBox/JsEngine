import {
    addNote,
    exponentialDecay,
    exponentialSweepHz,
    FULL_GAIN,
    normalizeToPeak,
    sampleCountOf,
    secondsAt,
    sineWave,
} from "../audio/soundSynth";
import type {NoteEnvelope} from "../audio/soundSynth";
import type {SeededNoise} from "../audio/synthNoise";

const E6_HZ = 1318.51;
const B6_HZ = 1975.53;
const E7_HZ = 2637.02;
const GEM_NOTES_HZ = [E6_HZ, B6_HZ, E7_HZ];
const GEM_NOTE_STARTS_SECONDS = [0, 0.055, 0.11];
const GEM_NOTE_SECONDS = 0.3;
const GEM_SECONDS = 0.42;
const GEM_SHIMMER_GAIN = 0.35;
const GEM_SHIMMER_RATIO = 2;
const GEM_ENVELOPE: NoteEnvelope = {attackSeconds: 0.003, releaseSeconds: 0.26};

const BUMPER_SECONDS = 0.22;
const BUMPER_START_HZ = 260;
const BUMPER_END_HZ = 720;
const BUMPER_DECAY_SECONDS = 0.07;
const BUMPER_OVERTONE_RATIO = 2.5;
const BUMPER_OVERTONE_GAIN = 0.3;
const BUMPER_CLICK_GAIN = 0.4;
const BUMPER_CLICK_DECAY_SECONDS = 0.004;

const BOOST_SECONDS = 0.4;
const BOOST_PEAK_FRACTION = 0.35;
const BOOST_LOWEST_SMOOTHING = 0.03;
const BOOST_HIGHEST_SMOOTHING = 0.35;
const BOOST_TONE_START_HZ = 180;
const BOOST_TONE_END_HZ = 640;
const BOOST_TONE_GAIN = 0.25;
const NOTHING = 0;
const ONE_SAMPLE = 1;

export function gemSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(GEM_SECONDS)), noteLength = sampleCountOf(GEM_NOTE_SECONDS);
    for (let note = 0; note < GEM_NOTES_HZ.length; note++) {
        const start = sampleCountOf(GEM_NOTE_STARTS_SECONDS[note]), length = Math.min(noteLength, samples.length - start);
        addNote(samples, start, length, GEM_NOTES_HZ[note], FULL_GAIN, sineWave, GEM_ENVELOPE);
        addNote(samples, start, length, GEM_NOTES_HZ[note] * GEM_SHIMMER_RATIO, GEM_SHIMMER_GAIN, sineWave, GEM_ENVELOPE);
    }
    return normalizeToPeak(samples);
}

export function bumperSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BUMPER_SECONDS));
    let phaseCycles = NOTHING;
    for (let i = 0; i < samples.length; i++) {
        const seconds = secondsAt(i);
        phaseCycles += exponentialSweepHz(BUMPER_START_HZ, BUMPER_END_HZ, i / samples.length) * secondsAt(ONE_SAMPLE);
        const ring = sineWave(phaseCycles) + BUMPER_OVERTONE_GAIN * sineWave(phaseCycles * BUMPER_OVERTONE_RATIO);
        const click = BUMPER_CLICK_GAIN * exponentialDecay(seconds, BUMPER_CLICK_DECAY_SECONDS) * noise.next();
        samples[i] = exponentialDecay(seconds, BUMPER_DECAY_SECONDS) * ring + click;
    }
    return normalizeToPeak(samples);
}

function swellGain(progress: number): number {
    return progress < BOOST_PEAK_FRACTION ? progress / BOOST_PEAK_FRACTION : (FULL_GAIN - progress) / (FULL_GAIN - BOOST_PEAK_FRACTION);
}

export function boostSamples(noise: SeededNoise): Float32Array {
    const samples = new Float32Array(sampleCountOf(BOOST_SECONDS));
    let filtered = NOTHING, phaseCycles = NOTHING;
    for (let i = 0; i < samples.length; i++) {
        const progress = i / samples.length;
        const smoothing = BOOST_LOWEST_SMOOTHING + (BOOST_HIGHEST_SMOOTHING - BOOST_LOWEST_SMOOTHING) * progress;
        filtered += smoothing * (noise.next() - filtered);
        phaseCycles += exponentialSweepHz(BOOST_TONE_START_HZ, BOOST_TONE_END_HZ, progress) * secondsAt(ONE_SAMPLE);
        samples[i] = swellGain(progress) * (filtered + BOOST_TONE_GAIN * sineWave(phaseCycles));
    }
    return normalizeToPeak(samples);
}
