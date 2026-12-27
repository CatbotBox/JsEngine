import type {World} from "../../core";
import {isNameMenuOpen} from "./nameMenuState";

export const NameMenuPhase = {
    Closed: "closed",
    Open: "open",
    JustClosed: "justClosed",
} as const;

export type NameMenuPhase = typeof NameMenuPhase[keyof typeof NameMenuPhase];

export class NameMenuWatch {
    private _wasOpen = false;

    public phaseIn(world: World): NameMenuPhase {
        const open = isNameMenuOpen(world), justClosed = this._wasOpen && !open;
        this._wasOpen = open;
        if (justClosed) return NameMenuPhase.JustClosed;
        return open ? NameMenuPhase.Open : NameMenuPhase.Closed;
    }
}
