import type {InputEvent, KeyDownEvent} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import type {UiClipboard} from "../../engine/ui/input/uiClipboard";
import type {UiClipboardHost} from "../../engine/ui/node/uiHost";
import type {ProjectWorldTextInput} from "./projectWorldTextInput";

export interface ClipboardRelayFrame {
    readonly forwarded: readonly InputEvent[];
    readonly textInputOrNone: ProjectWorldTextInput | undefined;
    readonly hostOrNone: UiClipboardHost | undefined;
    readonly clipboard: UiClipboard;
}

const CUT: InputEvent = {type: "clipboard", command: "cut"};

function isClipboardChord(event: KeyDownEvent): boolean {
    return event.ctrl && !event.shift && !event.alt && !event.meta;
}

function write(frame: ClipboardRelayFrame, text: string): void {
    frame.clipboard.text = text;
    frame.hostOrNone?.writeText?.(text);
}

function relayChord(key: Key, textInput: ProjectWorldTextInput, frame: ClipboardRelayFrame, out: InputEvent[]): void {
    const selected = textInput.copyText;
    switch (key) {
        case Key.C:
            if (selected.length > 0) write(frame, selected);
            return;
        case Key.X:
            if (selected.length === 0) return;
            write(frame, selected);
            out.push(CUT);
            return;
        case Key.V:
            if (textInput.caretRect !== null) out.push({type: "paste", text: frame.clipboard.text});
            return;
    }
}

export function withClipboardCommands(frame: ClipboardRelayFrame): readonly InputEvent[] {
    const textInput = frame.textInputOrNone;
    if (textInput === undefined || frame.hostOrNone?.nativeEvents === true) return frame.forwarded;
    const out: InputEvent[] = [];
    for (const event of frame.forwarded) {
        out.push(event);
        if (event.type === "keyDown" && isClipboardChord(event)) relayChord(event.key, textInput, frame, out);
    }
    return out;
}
