import type {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, KeyDownEvent, KeyUpEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import type {UiKeyboardTaker} from "../input/uiKeyHandlers";
import {isPlainEscape} from "../input/uiEscape";
import type {UiBindButton} from "./uiBindButton";
import type {UiCapturedKey} from "./uiCapturedInput";

const TAKEN = true;
const NOT_TAKEN = false;

function isModifierKey(key: Key): boolean {
    return key === Key.Ctrl || key === Key.Alt || key === Key.Shift || key === Key.Meta;
}

export class UiKeyListener implements UiKeyboardTaker {
    private _takesKeys = false;
    private _escapeCancels = false;
    private _heldModifier: Key | undefined;
    private _captured: UiCapturedKey | undefined;
    private _cancelled = false;

    public get captured(): UiCapturedKey | undefined {
        return this._captured;
    }

    public get cancelled(): boolean {
        return this._cancelled;
    }

    public begin({takesKeys, escapeCancels}: Readonly<UiBindButton>): void {
        this._takesKeys = takesKeys;
        this._escapeCancels = escapeCancels;
        this._heldModifier = undefined;
        this._captured = undefined;
        this._cancelled = false;
    }

    public take(event: InputEvent, input: Input): boolean {
        switch (event.type) {
            case "keyDown":
                if (!event.repeat && !this.finished) this.down(event);
                return TAKEN;
            case "keyUp":
                if (input.releasedByFocusLoss(event)) this._heldModifier = undefined;
                else if (!this.finished) this.up(event);
                return TAKEN;
            case "text":
            case "paste":
            case "clipboard":
            case "composition":
                return TAKEN;
            default:
                return NOT_TAKEN;
        }
    }

    private get finished(): boolean {
        return this._cancelled || this._captured !== undefined;
    }

    private down(event: KeyDownEvent): void {
        if (this._escapeCancels && isPlainEscape(event)) this._cancelled = true;
        else if (!this._takesKeys) return;
        else if (isModifierKey(event.key)) this._heldModifier = event.key;
        else this._captured = {kind: "key", key: event.key, ctrl: event.ctrl, alt: event.alt, shift: event.shift, meta: event.meta};
    }

    private up(event: KeyUpEvent): void {
        if (event.key === this._heldModifier) this._captured = {kind: "key", key: event.key, ...NO_MODIFIERS};
    }
}
