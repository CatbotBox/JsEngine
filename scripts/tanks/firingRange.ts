import type {Reflection} from "../audio/reflections";
import type {StruckModes} from "../audio/struckModes";

export const OPEN_FIELD: readonly Reflection[] = [
    {seconds: 0.083, gain: 0.3, dampingHz: 1900, pan: -0.6},
    {seconds: 0.171, gain: 0.24, dampingHz: 1200, pan: 0.6},
    {seconds: 0.306, gain: 0.17, dampingHz: 750, pan: -0.3},
    {seconds: 0.478, gain: 0.1, dampingHz: 480, pan: 0.3},
];
export const BARRACKS_WALL: readonly Reflection[] = [{seconds: 0.061, gain: 0.32, dampingHz: 2400, pan: 0.5}, {seconds: 0.128, gain: 0.16, dampingHz: 1500, pan: -0.5}];
export const HULL: StruckModes = {count: 34, lowestHz: 170, highestHz: 5200, decaySeconds: 0.2, highDecaySeconds: 0.035, tiltDecibelsPerOctave: -2.5, width: 0.4};
export const SWITCH_STEEL: StruckModes = {count: 12, lowestHz: 620, highestHz: 6800, decaySeconds: 0.013, highDecaySeconds: 0.004, tiltDecibelsPerOctave: -0.5, width: 0};
export const LEVER_STEEL: StruckModes = {count: 20, lowestHz: 310, highestHz: 6200, decaySeconds: 0.05, highDecaySeconds: 0.012, tiltDecibelsPerOctave: -1.5, width: 0};
