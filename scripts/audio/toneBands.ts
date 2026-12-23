import {FilterMode, StateVariableFilter} from "./filters";
import type {StereoBuffer} from "./stereoBuffer";

export interface ToneBand {
    readonly mode: FilterMode;
    readonly hz: number;
    readonly resonance: number;
    readonly gain: number;
}

const PASSES_FOR_LOOP = 2;

export function addBandsToLoop(buffer: StereoBuffer, bands: readonly ToneBand[]): void {
    for (const channel of [buffer.left, buffer.right]) {
        const source = channel.slice();
        for (const {mode, hz, resonance, gain} of bands) {
            const filter = new StateVariableFilter(mode, hz, resonance), band = new Float32Array(source.length);
            for (let pass = 0; pass < PASSES_FOR_LOOP; pass++) for (let i = 0; i < source.length; i++) band[i] = filter.filter(source[i]);
            for (let i = 0; i < source.length; i++) channel[i] += gain * band[i];
        }
    }
}
