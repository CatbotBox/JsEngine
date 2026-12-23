import {FilterMode} from "../audio/filters";
import {groupedMetre} from "../audio/metre";

const STEPS_PER_BEAT = 4;

export const OCTAVE_DOWN = -12;
export const LUTE_CENTRE_MIDI = 62;
export const STRUM_SECONDS = 0.016;
export const WALTZ_TIME = groupedMetre(STEPS_PER_BEAT, [4, 4, 4]);
export const SHOP_ROOM = {decaySeconds: 0.32, size: 0.5, dampingHz: 3200, lowCutHz: 180, preDelaySeconds: 0.003};
export const PARLOUR_SOUND = {
    echo: {delaySteps: 4, feedback: 0, dampingHz: 2000},
    room: {...SHOP_ROOM, decaySeconds: 0.42},
    glue: {thresholdDecibels: -16, ratio: 1.4, attackSeconds: 0.04, releaseSeconds: 0.25},
    colour: [{mode: FilterMode.BandPass, hz: 420, resonance: 0.6, gain: 0.25}],
};
