import {brokenNoise, modulatedTone} from "../digitalSound";
import type {KitPiece} from "../songArranger";
import {ELECTRONIC_KIT} from "./electronicKit";

const METALLIC_RATIO = 1.414;

export const BROKEN_KIT = {
    ...ELECTRONIC_KIT,
    crackle: {drum: (velocity, noise) => brokenNoise({fromRateHz: 14000, toRateHz: 5000, bend: 0.02, attack: 0.0005, decay: 0.014}, noise).scale(velocity), decibels: -9, pan: 0.4},
    crunch: {drum: (velocity, noise) => brokenNoise({fromRateHz: 9000, toRateHz: 700, bend: 0.05, attack: 0.0006, decay: 0.06}, noise).scale(velocity), decibels: -4, pan: -0.15},
    zap: {
        drum: velocity => modulatedTone({from: 2200, to: 180, bend: 0.03, ratio: METALLIC_RATIO, index: 4, indexDecay: 0.04, attack: 0.0008, hold: 0, decay: 0.04}).scale(velocity),
        decibels: -10, pan: -0.45,
    },
} satisfies Readonly<Record<string, KitPiece>>;
