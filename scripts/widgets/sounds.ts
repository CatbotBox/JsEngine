import type * as FileSystem from "fs";
import {exponentialDecay, exponentialSweepHz, normalizeToPeak, sampleCountOf, secondsAt, sineWave, writeSound} from "../audio/soundSynth";

const SOUNDS_DIRECTORY = "demo/widgets/sounds";
const CLICK_SECONDS = 0.06;
const CLICK_START_HZ = 1500;
const CLICK_END_HZ = 1100;
const CLICK_DECAY_SECONDS = 0.02;
const ONE_SAMPLE = 1;

function clickSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(CLICK_SECONDS));
    let phaseCycles = 0;
    for (let i = 0; i < samples.length; i++) {
        phaseCycles += exponentialSweepHz(CLICK_START_HZ, CLICK_END_HZ, i / samples.length) * secondsAt(ONE_SAMPLE);
        samples[i] = exponentialDecay(secondsAt(i), CLICK_DECAY_SECONDS) * sineWave(phaseCycles);
    }
    return normalizeToPeak(samples);
}

export function writeWidgetsSounds(fs: typeof FileSystem): readonly string[] {
    const path = `${SOUNDS_DIRECTORY}/click.wav`;
    writeSound(fs, path, clickSamples());
    return [path];
}
