import {modulatedTone} from "../digitalSound";
import type {Voice} from "./voice";

export interface ModulatedVoiceSettings {
    readonly ratio: number;
    readonly index: number;
    readonly indexDecay: number;
    readonly attack: number;
    readonly decay: number;
    readonly bendRatio: number;
    readonly bend: number;
}

export function modulatedVoice({ratio, index, indexDecay, attack, decay, bendRatio, bend}: ModulatedVoiceSettings): Voice {
    return ({hz, holdSeconds, velocity}) => modulatedTone({
        from: hz * bendRatio, to: hz, bend, ratio, index: index * velocity, indexDecay, attack, hold: Math.max(0, holdSeconds - attack), decay,
    }).scale(velocity);
}
