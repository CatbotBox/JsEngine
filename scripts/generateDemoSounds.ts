import type * as FileSystem from "fs";
import {SAMPLE_RATE_HZ, sampleCountOf, TWO_PI, writeSound} from "./audio/soundSynth";
import {writeSwarmSounds} from "./swarm/sounds";
import {writeSwarmMusic} from "./swarm/music";
import {writeMarbleSounds} from "./marble/sounds";
import {writeMarbleMusic} from "./marble/music";
import {writeShopkeeperSounds} from "./shopkeeper/sounds";
import {writeShopkeeperMusic} from "./shopkeeper/music";
import {writeTanksSounds} from "./tanks/sounds";
import {writeTanksMusic} from "./tanks/music";
import {writeWidgetsSounds} from "./widgets/sounds";
import {MUSIC_SAMPLE_RATE_HZ} from "./audio/chipSynth";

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
writeSound(fs, BEEP_FILE, beepSamples());
writeSound(fs, HUM_FILE, humSamples());
console.log(`wrote ${BEEP_FILE} (${BEEP_SECONDS} s) and ${HUM_FILE} (${HUM_SECONDS} s loop), 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
const swarmFiles = writeSwarmSounds(fs);
console.log(`wrote ${swarmFiles.join(", ")}, 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
const swarmMusicFiles = writeSwarmMusic(fs);
console.log(`wrote ${swarmMusicFiles.join(", ")}, 8-bit mono loops at ${MUSIC_SAMPLE_RATE_HZ} Hz`);
const marbleFiles = writeMarbleSounds(fs);
console.log(`wrote ${marbleFiles.join(", ")}, 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
const marbleMusicFiles = writeMarbleMusic(fs);
console.log(`wrote ${marbleMusicFiles.join(", ")}, 8-bit mono loops at ${MUSIC_SAMPLE_RATE_HZ} Hz`);
const shopkeeperFiles = writeShopkeeperSounds(fs);
console.log(`wrote ${shopkeeperFiles.join(", ")}, 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
const shopkeeperMusicFiles = writeShopkeeperMusic(fs);
console.log(`wrote ${shopkeeperMusicFiles.join(", ")}, 8-bit mono loops at ${MUSIC_SAMPLE_RATE_HZ} Hz`);
const tanksFiles = writeTanksSounds(fs);
console.log(`wrote ${tanksFiles.join(", ")}, 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
const tanksMusicFiles = writeTanksMusic(fs);
console.log(`wrote ${tanksMusicFiles.join(", ")}, 8-bit mono at ${MUSIC_SAMPLE_RATE_HZ} Hz`);
const widgetsFiles = writeWidgetsSounds(fs);
console.log(`wrote ${widgetsFiles.join(", ")}, 16-bit mono at ${SAMPLE_RATE_HZ} Hz`);
