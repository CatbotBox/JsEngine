import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";

export function isPlainEscape(event: KeyDownEvent): boolean {
    return event.key === Key.Escape && !event.ctrl && !event.alt && !event.shift && !event.meta;
}
