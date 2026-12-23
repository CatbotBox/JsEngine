import {FilterMode} from "../audio/filters";
import {groupedMetre} from "../audio/metre";

const STEPS_PER_BEAT = 8;

export const OCTAVE_DOWN = -12;
export const MARCH_TIME = groupedMetre(STEPS_PER_BEAT, [4, 4, 4, 4]);
export const FIELD_SOUND = {
    echo: {delaySteps: 4, feedback: 0, dampingHz: 2000},
    room: {decaySeconds: 0.18, size: 0.5, dampingHz: 2600, lowCutHz: 300, preDelaySeconds: 0.004},
    glue: {thresholdDecibels: -20, ratio: 1.8, attackSeconds: 0.03, releaseSeconds: 0.12},
    colour: [{mode: FilterMode.HighPass, hz: 900, resonance: 0.7, gain: 0.35}],
};
