import type {DebugWorld} from "../../../src/engine/core";
import {Input} from "../../../src/engine/input";

const WINDOWED = false;
const FIXED = false;

export const BROWSER_PAGE = true;
export const DESKTOP_WINDOW = false;

export function reportHostWindow(world: DebugWorld, fullscreenNeedsPlayerAction: boolean): void {
    world.resources.getOrCreate(Input).enqueue({type: "windowState", fullscreen: WINDOWED, fullscreenSwitchable: FIXED, fullscreenNeedsPlayerAction});
}
