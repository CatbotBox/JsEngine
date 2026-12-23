import {FilterMode} from "../audio/filters";

export const OPEN_AIR = {decaySeconds: 2.9, size: 1.6, dampingHz: 9000, lowCutHz: 600, preDelaySeconds: 0.045};
export const SMALL_AIR = {decaySeconds: 1.3, size: 1.4, dampingHz: 9000, lowCutHz: 700, preDelaySeconds: 0.03};
export const AIRY_SOUND = {
    kit: {},
    drumLevel: 0,
    drumRoom: 0.2,
    echo: {delaySteps: 7, feedback: 0.3, dampingHz: 7000},
    room: OPEN_AIR,
    glue: {thresholdDecibels: -10, ratio: 1, attackSeconds: 0.03, releaseSeconds: 0.2},
    colour: [{mode: FilterMode.HighPass, hz: 3500, resonance: 0.7, gain: 0.6}],
    loudness: -19,
};
