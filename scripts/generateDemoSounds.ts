import type * as FileSystem from "fs";
import {encodeWav16} from "./wavFile";

const SAMPLE_RATE_HZ = 22050;
const TWO_PI = 2 * Math.PI;

const BEEP_FILE = "demo/audio/sounds/beep.wav";
const BEEP_SECONDS = 0.15;
const BEEP_FREQUENCY_HZ = 880;
const BEEP_AMPLITUDE = 0.5;
const BEEP_ATTACK_SECONDS = 0.005;

const HUM_FILE = "demo/audio/sounds/hum.wav";
const HUM_SECONDS = 2;
const HUM_LOW_FREQUENCY_HZ = 110;
const HUM_HIGH_FREQUENCY_HZ = 110.5;
const HUM_AMPLITUDE_PER_TONE = 0.25;

function sampleCountOf(seconds: number): number {
    return Math.round(seconds * SAMPLE_RATE_HZ);
}

function beepSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(BEEP_SECONDS));
    for (let i = 0; i < samples.length; i++) {
        const seconds = i / SAMPLE_RATE_HZ;
        const attack = Math.min(1, seconds / BEEP_ATTACK_SECONDS);
        const release = 1 - i / samples.length;
        samples[i] = BEEP_AMPLITUDE * attack * release * Math.sin(TWO_PI * BEEP_FREQUENCY_HZ * seconds);
    }
    return samples;
}

function humSamples(): Float32Array {
    const samples = new Float32Array(sampleCountOf(HUM_SECONDS));
    for (let i = 0; i < samples.length; i++) {
        const seconds = i / SAMPLE_RATE_HZ;
        samples[i] = HUM_AMPLITUDE_PER_TONE * (Math.sin(TWO_PI * HUM_LOW_FREQUENCY_HZ * seconds) + Math.sin(TWO_PI * HUM_HIGH_FREQUENCY_HZ * seconds));
    }
    return samples;
}

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync("demo/audio/sounds", {recursive: true});
fs.writeFileSync(BEEP_FILE, encodeWav16(SAMPLE_RATE_HZ, beepSamples()));
fs.writeFileSync(HUM_FILE, encodeWav16(SAMPLE_RATE_HZ, humSamples()));
console.log(`wrote ${BEEP_FILE} (${BEEP_SECONDS} s) and ${HUM_FILE} (${HUM_SECONDS} s loop), 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
