import {Resource} from "../../core";
import type {World} from "../../core";

export const MenuCue = {
    Move: "move",
    Confirm: "confirm",
    Back: "back",
    Denied: "denied",
    None: "none",
} as const;

export type MenuCue = typeof MenuCue[keyof typeof MenuCue];

const NO_CUES: readonly MenuCue[] = [];
const FIRST_CUE = 0;

export class MenuCues extends Resource {
    private readonly _waiting: MenuCue[] = [];

    public add(cue: MenuCue): void {
        this._waiting.push(cue);
    }

    public take(): readonly MenuCue[] {
        return this._waiting.length === 0 ? NO_CUES : this._waiting.splice(FIRST_CUE);
    }
}

export function cueMenu(world: World, cue: MenuCue): void {
    if (cue !== MenuCue.None) world.resources.tryGet(MenuCues)?.add(cue);
}
