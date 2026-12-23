import {FilterMode} from "../audio/filters";
import {FIELD_FIFE, LOW_TROMBONES, TUBA} from "../audio/instruments/fieldMusic";
import {FIELD_DRUMS} from "../audio/kits/fieldDrums";
import type {Song} from "../audio/songMaster";
import {drums, melody, times} from "../audio/songParts";
import {FIFE_ASSAULT, FIFE_CALL, FIFE_CHARGE, FIFE_FAR, FIFE_VICTORY, LOW_ASSAULT, LOW_BREAKTHROUGH, LOW_CHARGE, LOW_HUSH, LOW_ORDERS, LOW_VICTORY} from "./battleTunes";
import {OPEN_FIELD} from "./firingRange";
import {
    ADVANCE, ADVANCE_PUSH, ADVANCE_ROLL, ASSAULT, ASSAULT_PUSH, ASSAULT_RUN, CADENCE, CADENCE_PUSH, CADENCE_RUN, CADENCE_STOP, CHARGE, CHARGE_RUN, HALT, HUSH, HUSH_ANSWER, HUSH_SWELL,
    TENOR_ANSWER, TENOR_CALL, TENOR_RUN, TENOR_STOP,
} from "./marchDrums";
import {FIELD_SOUND, MARCH_TIME, OCTAVE_DOWN} from "./marchSound";

const LOW_BRASS = {
    trombones: {voice: LOW_TROMBONES, level: -5, room: 0.22, pan: -0.25, looseSeconds: 0.006},
    tuba: {voice: TUBA, level: -9, room: 0.05, pan: 0.15, looseSeconds: 0.005},
    fife: {voice: FIELD_FIFE, level: -12, room: 0.45, pan: 0.35, looseSeconds: 0.007, lowCutHz: 500},
};

export const BATTLE_SONG: Song = {
    ...FIELD_SOUND,
    file: "musicBattle",
    beatsPerMinute: 108,
    seed: 20261301,
    metre: MARCH_TIME,
    tracks: LOW_BRASS,
    kit: FIELD_DRUMS,
    drumLevel: 0,
    drumRoom: 0.3,
    reflections: OPEN_FIELD,
    sections: [
        {chords: times(4, "Cm"), parts: [drums([CADENCE, CADENCE_PUSH, CADENCE_RUN, CADENCE_STOP])]},
        {
            chords: times(8, "Cm"),
            parts: [melody("trombones", LOW_ORDERS), melody("tuba", LOW_ORDERS, {transposeSemitones: OCTAVE_DOWN}), drums([ADVANCE, ADVANCE_PUSH, ADVANCE, ADVANCE_ROLL, ADVANCE, ADVANCE_PUSH, ADVANCE_PUSH, ADVANCE_ROLL])],
        },
        {chords: times(4, "Cm"), parts: [melody("fife", FIFE_CALL), drums([TENOR_CALL, TENOR_ANSWER, TENOR_RUN, TENOR_STOP])]},
        {
            chords: times(8, "Cm"),
            parts: [melody("trombones", LOW_CHARGE), melody("tuba", LOW_CHARGE, {transposeSemitones: OCTAVE_DOWN}), melody("fife", FIFE_CHARGE), drums([CHARGE, CHARGE, CHARGE, CHARGE_RUN, CHARGE, CHARGE, CHARGE_RUN, HALT])],
        },
        {chords: times(8, "Cm"), parts: [melody("tuba", LOW_HUSH), melody("fife", FIFE_FAR, {decibels: -5}), drums([HUSH, HUSH_ANSWER, HUSH, HUSH_ANSWER, HUSH, HUSH_ANSWER, HUSH, HUSH_SWELL])]},
        {
            chords: times(8, "Eb"),
            parts: [melody("trombones", LOW_VICTORY), melody("tuba", LOW_VICTORY, {transposeSemitones: OCTAVE_DOWN}), melody("fife", FIFE_VICTORY), drums([CHARGE, CHARGE, CHARGE, CHARGE_RUN, CHARGE, CHARGE, CHARGE_RUN, HALT])],
        },
        {chords: times(4, "Cm"), parts: [drums([TENOR_CALL, TENOR_ANSWER, TENOR_RUN, TENOR_STOP])]},
    ],
    loudness: -17,
};

export const BATTLE_INTENSE_SONG: Song = {
    ...FIELD_SOUND,
    file: "musicBattleIntense",
    beatsPerMinute: 126,
    seed: 20261304,
    metre: MARCH_TIME,
    tracks: LOW_BRASS,
    kit: FIELD_DRUMS,
    drumLevel: 1,
    drumRoom: 0.26,
    reflections: OPEN_FIELD,
    sections: [
        {chords: times(4, "Cm"), parts: [drums([ASSAULT, ASSAULT, ASSAULT, ASSAULT_RUN])]},
        {chords: times(8, "Cm"), parts: [melody("trombones", LOW_ASSAULT), melody("tuba", LOW_ASSAULT, {transposeSemitones: OCTAVE_DOWN}), drums([ASSAULT, ASSAULT_PUSH, ASSAULT, ASSAULT_RUN])]},
        {
            chords: times(8, "Cm"),
            parts: [melody("trombones", LOW_ASSAULT), melody("tuba", LOW_ASSAULT, {transposeSemitones: OCTAVE_DOWN}), melody("fife", FIFE_ASSAULT), drums([ASSAULT_PUSH, ASSAULT, ASSAULT_PUSH, ASSAULT_RUN])],
        },
        {chords: times(4, "Cm"), parts: [drums([TENOR_RUN, ASSAULT_RUN, TENOR_RUN, CADENCE_RUN]), melody("tuba", LOW_HUSH)]},
        {
            chords: times(8, "Ab"),
            parts: [melody("trombones", LOW_BREAKTHROUGH), melody("tuba", LOW_BREAKTHROUGH, {transposeSemitones: OCTAVE_DOWN}), melody("fife", FIFE_CHARGE.slice(4), {decibels: 1}), drums([CHARGE, ASSAULT_PUSH, CHARGE, ASSAULT_RUN])],
        },
        {chords: times(4, "Cm"), parts: [drums([ASSAULT, ASSAULT_PUSH, CADENCE_RUN, HALT]), melody("trombones", LOW_ASSAULT, {decibels: -2})]},
    ],
    colour: [{mode: FilterMode.HighPass, hz: 900, resonance: 0.7, gain: 0.4}],
    loudness: -16.5,
};
