import {SoundShape} from "../audio/sound";
import type {Drawing, Sound} from "../audio/sound";
import {gateClose, sweeperHit, switchOn, switchTick} from "./hazardSounds";
import {bump, conveyor, fall, jump, jumpLanding, roll} from "./motionSounds";
import {boost, bumper, gem} from "./pieceSounds";
import {checkpoint, goal, medalWon, menuBack, menuConfirm, menuDenied, menuMove, newBest} from "./resultSounds";

function effect(file: string, loudness: number, draw: () => Drawing): Sound {
    return {file, shape: SoundShape.Mono, loudness, draw};
}

function loop(file: string, loudness: number, draw: () => Drawing): Sound {
    return {file, shape: SoundShape.MonoLoop, loudness, draw};
}

export const MARBLE_SOUNDS: readonly Sound[] = [
    effect("checkpoint", -17, checkpoint),
    effect("goal", -14.5, goal),
    effect("fall", -17, fall),
    effect("bump", -21.5, () => bump({seed: 1301, wood: "D5", glass: "A6"})),
    effect("bump2", -21.5, () => bump({seed: 1309, wood: "E5", glass: "B6"})),
    effect("bump3", -21.5, () => bump({seed: 1310, wood: "B4", glass: "F#6"})),
    loop("roll", -20, roll),
    effect("menuMove", -26, menuMove),
    effect("menuConfirm", -21, menuConfirm),
    effect("menuBack", -22, menuBack),
    effect("menuDenied", -21, menuDenied),
    effect("gem", -17, () => gem({seconds: 1.5, seed: 1302, notes: ["B6", "F#7", "D#8"]})),
    effect("gem2", -17, () => gem({seconds: 1.1, seed: 1322, notes: ["B6", "G#7", "D#8"]})),
    effect("gem3", -17, () => gem({seconds: 1.1, seed: 1323, notes: ["B6", "F#7", "B7"]})),
    effect("bumper", -19, bumper),
    effect("boost", -18, boost),
    effect("switchOn", -18, switchOn),
    effect("switchTick", -26, () => switchTick({seed: 1332, velocity: 0.8})),
    effect("switchTick2", -26, () => switchTick({seed: 1335, velocity: 0.55})),
    effect("switchTick3", -26, () => switchTick({seed: 1336, velocity: 1})),
    effect("gateClose", -17.5, gateClose),
    effect("sweeperHit", -17.5, sweeperHit),
    effect("medalWon", -15, medalWon),
    effect("newBest", -16.5, newBest),
    effect("jump", -19, jump),
    effect("jumpLanding", -20, jumpLanding),
    loop("conveyor", -18, conveyor),
];
