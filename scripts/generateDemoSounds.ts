import type * as FileSystem from "fs";
import {SAMPLE_RATE_HZ, sampleCountOf, TWO_PI, writeSound} from "./audio/soundSynth";
import {SWARM_SONGS} from "./swarm/music";
import {SWARM_SOUNDS} from "./swarm/sounds";
import {MARBLE_SONGS} from "./marble/music";
import {MARBLE_SOUNDS} from "./marble/sounds";
import {shopkeeperSongs} from "./shopkeeper/music";
import {recordingsFolder} from "./shopkeeper/recordingsFolder";
import {shopkeeperSounds} from "./shopkeeper/sounds";
import {TANKS_SONGS} from "./tanks/music";
import {TANKS_SOUNDS} from "./tanks/sounds";
import {UNDERWORKS_SOUNDS} from "./underworks/sounds";
import {writeWidgetsSounds} from "./widgets/sounds";
import {writeDemoSounds} from "./audio/demoSounds";
import {mp3EncoderIsInstalled} from "./audio/encodedAudio";
import {Recordings} from "./audio/recordings";

const FIRST_ARGUMENT = 2;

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

function writeAudioDemoSounds(): readonly string[] {
    writeSound(fs, BEEP_FILE, beepSamples());
    writeSound(fs, HUM_FILE, humSamples());
    return [BEEP_FILE, HUM_FILE];
}

function writeShopkeeperSounds(): readonly string[] {
    const recordings = new Recordings(fs, recordingsFolder());
    return writeDemoSounds(fs, {directory: "demo/shopkeeper/sounds", songs: shopkeeperSongs(recordings), sounds: shopkeeperSounds(recordings)});
}

const WRITERS: Readonly<Record<string, () => readonly string[]>> = {
    audio: writeAudioDemoSounds,
    widgets: () => writeWidgetsSounds(fs),
    swarm: () => writeDemoSounds(fs, {directory: "demo/swarm/sounds", songs: SWARM_SONGS, sounds: SWARM_SOUNDS}),
    tanks: () => writeDemoSounds(fs, {directory: "demo/tanks/sounds", songs: TANKS_SONGS, sounds: TANKS_SOUNDS}),
    marble: () => writeDemoSounds(fs, {directory: "demo/marble/sounds", songs: MARBLE_SONGS, sounds: MARBLE_SOUNDS}),
    underworks: () => writeDemoSounds(fs, {directory: "demo/underworks/sounds", songs: [], sounds: UNDERWORKS_SOUNDS}),
    shopkeeper: writeShopkeeperSounds,
};

const demosAsked = process.argv.slice(FIRST_ARGUMENT);
const unknownDemo = demosAsked.find(name => WRITERS[name] === undefined);
if (unknownDemo !== undefined) {
    console.error(`"${unknownDemo}" is not a demo with generated sounds: use ${Object.keys(WRITERS).join(", ")}, or no name for all of them`);
    process.exit(1);
}
if (!mp3EncoderIsInstalled()) {
    console.error("the music is stored as MP3, so this needs ffmpeg with the libmp3lame encoder on the PATH");
    process.exit(1);
}
for (const demo of demosAsked.length === 0 ? Object.keys(WRITERS) : demosAsked) console.log(`wrote ${WRITERS[demo]().join(", ")}`);
