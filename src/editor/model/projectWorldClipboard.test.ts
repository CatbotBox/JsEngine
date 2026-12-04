import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryUiHost} from "../../engine/testing/memoryUiHost";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent, Modifiers} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {UiClipboard} from "../../engine/ui/input/uiClipboard";
import {withClipboardCommands} from "./projectWorldClipboard";
import {ProjectWorldTextInput} from "./projectWorldTextInput";

const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const CTRL_SHIFT: Modifiers = {...CTRL, shift: true};
const CARET = {x: 0, y: 0, width: 1, height: 1};
const CUT: InputEvent = {type: "clipboard", command: "cut"};

function key(pressed: Key, modifiers: Modifiers = CTRL): InputEvent {
    return {type: "keyDown", key: pressed, repeat: false, ...modifiers};
}

describe("withClipboardCommands (a terminal-style host's clipboard keys for the project's text field)", () => {
    let terminal: MemoryUiHost;
    let clipboard: UiClipboard;
    let nested: ProjectWorldTextInput;

    function relayed(forwarded: readonly InputEvent[], host: MemoryUiHost = terminal): readonly InputEvent[] {
        return withClipboardCommands({forwarded, textInputOrNone: nested, hostOrNone: host.clipboard, clipboard});
    }

    beforeEach(() => {
        terminal = new MemoryUiHost();
        clipboard = new UiClipboard();
        nested = new ProjectWorldTextInput();
        nested.copyText = "picked";
        nested.caretRect = CARET;
    });

    test("Ctrl+C writes the project's selection to the app's clipboard and the host", () => {
        expect(relayed([key(Key.C)])).toEqual([key(Key.C)]);
        expect(clipboard.text).toBe("picked");
        expect(terminal.writtenTexts).toEqual(["picked"]);
    });

    test("Ctrl+X writes the selection and then tells the project to cut it", () => {
        expect(relayed([key(Key.X)])).toEqual([key(Key.X), CUT]);
        expect(terminal.writtenTexts).toEqual(["picked"]);
    });

    test("Ctrl+V pastes the app's clipboard into the project's focused field", () => {
        clipboard.text = "from the app";
        expect(relayed([key(Key.V)])).toEqual([key(Key.V), {type: "paste", text: "from the app"}]);
    });

    test("nothing selected copies and cuts nothing, no focused field gets no paste, other chords pass as they are", () => {
        nested.copyText = "";
        nested.caretRect = null;
        const keys = [key(Key.C), key(Key.X), key(Key.V), key(Key.C, CTRL_SHIFT), key(Key.C, NO_MODIFIERS)];
        expect(relayed(keys)).toEqual(keys);
        expect(terminal.writtenTexts).toEqual([]);
        expect(clipboard.text).toBe("");
    });

    test("a host with native clipboard events, or no project world, gets the keys unchanged", () => {
        const forwarded = [key(Key.C), key(Key.V)];
        expect(relayed(forwarded, new MemoryUiHost({nativeClipboardEvents: true}))).toBe(forwarded);
        expect(withClipboardCommands({forwarded, textInputOrNone: undefined, hostOrNone: terminal.clipboard, clipboard})).toBe(forwarded);
        expect(terminal.writtenTexts).toEqual([]);
    });
});
