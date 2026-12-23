import type {DrumBeat} from "../audio/songParts";

export const BUILD: DrumBeat = {kick: "X...X...X...X...", snare: "........x...x...", hat: "2.2.3.3.4.4.5.5."};
export const ROLL: DrumBeat = {kick: "X...X...X...X...", snare: "3.3.4.4.45556789", hat: "xxxxxxxxxxxxxxxx"};
export const DRIVE_BASS = "r-o-r-o-r-o-r-o-";
export const GALLOP_BASS = "r-rro-rrr-rro-rr";
export const BREAK_ARP = "0234543202345432";
export const HANGAR = {decaySeconds: 1.2, size: 0.9, dampingHz: 6000, lowCutHz: 260, preDelaySeconds: 0.01};
export const GLUE = {thresholdDecibels: -22, ratio: 2, attackSeconds: 0.02, releaseSeconds: 0.16};
export const PUMP = {depth: 0.55, recoverSeconds: 0.09};
