import type {World} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import {raceGhostRunOf} from "./ghostRun";
import {secondsText} from "./levels";
import {loadedSettingsOf} from "./progress";
import {BannerTone} from "../generated/config";
import type {MarbleConfig, MarbleState} from "../generated/config";

const NO_GHOST_MS = 0;

export function racingGhost(world: World, state: MarbleState): boolean {
    return state.ghostTimeMs > NO_GHOST_MS && loadedSettingsOf(world).showGhost;
}

export function splitText(config: MarbleConfig, splitMs: number): string {
    const race = config.ghostRace;
    return formatHudText(splitMs <= NO_GHOST_MS ? race.aheadText : race.behindText, {time: secondsText(Math.abs(splitMs))});
}

function showSplit(state: MarbleState, config: MarbleConfig, text: string, splitMs: number): void {
    state.bannerText = text;
    state.bannerTone = splitMs <= NO_GHOST_MS ? BannerTone.Ahead : BannerTone.Behind;
    state.bannerRemainingMs = config.bannerMs;
}

export function showCheckpointSplit(world: World, state: MarbleState, config: MarbleConfig, checkpointName: string): void {
    const run = raceGhostRunOf(world);
    if (!run.recorder.noteSplit(checkpointName, state.elapsedMs) || !racingGhost(world, state)) return;
    const ghostMs = run.racedOrUndefined?.splits.get(checkpointName);
    if (ghostMs === undefined) return;
    const splitMs = state.elapsedMs - ghostMs;
    showSplit(state, config, formatHudText(config.ghostRace.checkpointSplitText, {banner: state.bannerText, split: splitText(config, splitMs)}), splitMs);
}

export function showFinishSplit(world: World, state: MarbleState, config: MarbleConfig): void {
    if (!racingGhost(world, state)) return;
    const splitMs = state.elapsedMs - state.ghostTimeMs;
    showSplit(state, config, formatHudText(config.ghostRace.finishSplitText, {split: splitText(config, splitMs)}), splitMs);
}

export function ghostResultText(world: World, state: MarbleState, config: MarbleConfig): string | undefined {
    if (!racingGhost(world, state)) return undefined;
    const race = config.ghostRace, marginMs = state.ghostTimeMs - state.elapsedMs;
    const text = marginMs > NO_GHOST_MS ? race.beatenText : marginMs < NO_GHOST_MS ? race.notBeatenText : race.tiedText;
    return formatHudText(text, {time: secondsText(state.ghostTimeMs), margin: secondsText(Math.abs(marginMs))});
}
