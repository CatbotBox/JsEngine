import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import type {CommandState} from "../../model/commandRegistry";
import type {EditorWorkspace} from "../../model/editorWorkspace";

export const REFUSED_NAME_PAUSE_MS = 1_500;

const CHARACTER_LENGTH = 1;
const WRITING_KEYS: ReadonlySet<Key> = new Set([Key.Space, Key.Backspace]);
const CLOSING_KEYS: ReadonlySet<Key> = new Set([Key.Enter, Key.Escape]);
const MODIFIER_KEYS: ReadonlySet<Key> = new Set([Key.Shift, Key.Ctrl, Key.Alt, Key.Meta]);

export class RefusedRename {
    private _lastKeyMs: number | undefined;

    public begin(state: CommandState, workspaceOrNone: EditorWorkspace | undefined, nowMs: number): void {
        if (state.reason === undefined) return;
        this._lastKeyMs = nowMs;
        if (workspaceOrNone !== undefined && !workspaceOrNone.closed) workspaceOrNone.notice("warn", `${state.label}: ${state.reason}`);
    }

    public takesNameKey(event: KeyDownEvent, nowMs: number): boolean {
        if (this._lastKeyMs === undefined || MODIFIER_KEYS.has(event.key)) return false;
        const isNaming = nowMs - this._lastKeyMs <= REFUSED_NAME_PAUSE_MS && !event.ctrl && !event.meta && !event.alt;
        const writes = isNaming && (event.key.length === CHARACTER_LENGTH || WRITING_KEYS.has(event.key));
        this._lastKeyMs = writes ? nowMs : undefined;
        return writes || (isNaming && CLOSING_KEYS.has(event.key));
    }
}
