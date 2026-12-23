import {FIELD_FIFE, LOW_TROMBONES, TUBA} from "../audio/instruments/fieldMusic";
import {FIELD_DRUMS} from "../audio/kits/fieldDrums";
import type {Song} from "../audio/songMaster";
import {drums, melody, times} from "../audio/songParts";
import {OPEN_FIELD} from "./firingRange";
import {FIELD_SOUND, MARCH_TIME, OCTAVE_DOWN} from "./marchSound";

const STING_SOUND = {
    ...FIELD_SOUND,
    metre: MARCH_TIME,
    tracks: {
        trombones: {voice: LOW_TROMBONES, level: -4, room: 0.3, pan: -0.25, looseSeconds: 0.005},
        tuba: {voice: TUBA, level: -8, room: 0.06, pan: 0.15},
        fife: {voice: FIELD_FIFE, level: -10, room: 0.5, pan: 0.35, looseSeconds: 0.005, lowCutHz: 500},
    },
    kit: FIELD_DRUMS,
    drumRoom: 0.35,
    reflections: OPEN_FIELD,
};
const SILENT_BAR = ". . . . . . . . . . . . . . . .";
const CLEAR_ROOTS = ["C3 - . . C3 - . . C3 - . . G2 - . .", "C3 - - - - - - - - - - - - - . .", SILENT_BAR, SILENT_BAR];
const LOST_STEPS = ["Eb3 - - - - - . . D3 - - - - - . .", "C3 - - - - - . . Ab2 - - - - - . .", "G2 - - - - - - - - - - - - - . .", "C3 - - - - - - - - - - - - - . .", SILENT_BAR];

export const STAGE_CLEAR_STING: Song = {
    ...STING_SOUND,
    file: "musicStageClear",
    beatsPerMinute: 108,
    seed: 20261306,
    drumLevel: -1,
    sections: [
        {
            chords: times(4, "C"),
            parts: [
                melody("trombones", ["C3+G3 - . . C3+G3 - . . C3+G3 - . . D3+B3 - . .", "E3+C4 - - - - - - - - - - - - - . .", SILENT_BAR, SILENT_BAR]), melody("tuba", CLEAR_ROOTS, {transposeSemitones: OCTAVE_DOWN}),
                melody("fife", ["G5 - . . G5 - A5 - B5 - C6 - D6 - B5 -", "C6 - E6 - G6 - - - - - - - - - . .", SILENT_BAR, SILENT_BAR]),
                drums([{snare: "X.g.X.g.X.X.XXXX", great: "X...X...X...X..."}, {snare: "X...............", great: "X.......g.......", plate: "X..............."}, {}, {}]),
            ],
        },
    ],
    loudness: -15.5,
    endingFadeSeconds: 0.5,
};

export const GAME_OVER_STING: Song = {
    ...STING_SOUND,
    file: "musicGameOver",
    beatsPerMinute: 84,
    seed: 20261307,
    drumLevel: -3,
    sections: [
        {
            chords: times(5, "Cm"),
            parts: [
                melody("trombones", LOST_STEPS), melody("tuba", LOST_STEPS, {transposeSemitones: OCTAVE_DOWN}),
                drums([{great: "X.......X.......", snare: "x.......x......."}, {great: "X.......X.......", snare: "x.......x......."}, {buzz: "5.4.3.3.2.2.....", great: "X..............."}, {great: "X...............", tenorD: "x..............."}, {}]),
            ],
        },
    ],
    loudness: -16,
    endingFadeSeconds: 0.7,
};
