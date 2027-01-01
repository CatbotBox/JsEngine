import {MS_PER_SECOND} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText} from "@jsengine/engine/ui";
import type {MarbleConfig, MarbleState} from "../generated/resources";
import {secondsText} from "./levels";

const NO_BEST_MS = 0;
const TIED_MS = 0;
const NO_TEXT = "";
const SMALLEST_TENTHS_DELTA_MS = 50;
const SMALLEST_SHOWN_DELTA_MS = 5;
const HUNDREDTHS_DECIMALS = 2;

function deltaMsOf(state: MarbleState): number {
    const deltaMs = state.elapsedMs - state.previousBestMs;
    return Math.abs(deltaMs) < SMALLEST_SHOWN_DELTA_MS ? TIED_MS : deltaMs;
}

function deltaSecondsText(ms: number): string {
    return ms < SMALLEST_TENTHS_DELTA_MS ? (ms / MS_PER_SECOND).toFixed(HUNDREDTHS_DECIMALS) : secondsText(ms);
}

export function bestDeltaTextOf(config: MarbleConfig, state: MarbleState): string {
    if (state.previousBestMs <= NO_BEST_MS) return NO_TEXT;
    const deltaMs = deltaMsOf(state), race = config.ghostRace;
    if (deltaMs === TIED_MS) return config.results.bestTiedText;
    const delta = formatHudText(deltaMs < TIED_MS ? race.aheadText : race.behindText, {time: deltaSecondsText(Math.abs(deltaMs))});
    return formatHudText(config.results.bestDeltaText, {delta});
}

export function bestDeltaColorOf(config: MarbleConfig, state: MarbleState): TextColor {
    return deltaMsOf(state) <= TIED_MS ? config.ghostRace.aheadColor : config.ghostRace.behindColor;
}
