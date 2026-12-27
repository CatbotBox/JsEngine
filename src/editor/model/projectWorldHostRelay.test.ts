import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryUiHost} from "../../engine/testing/memoryUiHost";
import {UiHost} from "../../engine/ui/node/uiHost";
import type {UiTextInputState} from "../../engine/ui/node/uiHost";
import {CELL_SCREEN_UNIT} from "./projectWorldFrames";
import {projectViewArea} from "./projectViewPointer";
import type {ScreenBox} from "./projectViewPointer";
import {ProjectWorldHostRelay} from "./projectWorldHostRelay";
import {ProjectWorldTextInput} from "./projectWorldTextInput";

const VIEW: ScreenBox = {left: 10, top: 5, right: 50, bottom: 25};
const AREA = projectViewArea(VIEW, VIEW, {kind: "cells", columns: 40, rows: 20}, CELL_SCREEN_UNIT);
const NESTED_CARET = {x: 3, y: 1, width: 1, height: 1};
const MAPPED_CARET: UiTextInputState = {caretRect: {x: 13, y: 6, width: 1, height: 1}};
const OWN_CARET: UiTextInputState = {caretRect: {x: 1, y: 1, width: 1, height: 1}};
const NATIVE_CLIPBOARD_EVENTS = {nativeClipboardEvents: true};
const FOCUSED = true;
const UNFOCUSED = false;

describe("ProjectWorldHostRelay (the app's UI host shared with the project's focused text field)", () => {
    let memory: MemoryUiHost;
    let relay: ProjectWorldHostRelay;
    let host: UiHost;
    let nested: ProjectWorldTextInput;

    function relayFrame(focused: boolean): void {
        relay.relay({focused, areaOrNone: AREA, textInputOrNone: nested});
    }

    beforeEach(() => {
        memory = new MemoryUiHost(NATIVE_CLIPBOARD_EVENTS);
        relay = new ProjectWorldHostRelay();
        host = relay.relayedHost(new UiHost(memory));
        nested = new ProjectWorldTextInput();
        nested.copyText = "nested";
        nested.caretRect = NESTED_CARET;
    });

    test("the relayed host keeps the outer host's clipboard kind, writes, their answers and pointer shapes", async () => {
        expect(relay.relayedHost(host)).toBe(host);
        expect(host.clipboard?.nativeEvents).toBe(true);
        expect(host.showsPointerShape).toBe(true);
        expect(await host.clipboard?.writeText?.("written")).toBe(true);
        expect(memory.writtenTexts).toEqual(["written"]);
        const bare = new ProjectWorldHostRelay().relayedHost(new UiHost());
        expect([bare.clipboard, bare.textInput, bare.showsPointerShape]).toEqual([undefined, undefined, false]);
    });

    test("while the view has focus the host shows the project's copy text and its caret mapped onto the app's screen", () => {
        relayFrame(FOCUSED);
        expect(memory.copyTexts).toEqual(["nested"]);
        expect(memory.textInputStates).toEqual([MAPPED_CARET]);
        relayFrame(FOCUSED);
        expect(memory.textInputStates).toEqual([MAPPED_CARET]);
        nested.caretRect = null;
        relayFrame(FOCUSED);
        expect(memory.textInputStates).toEqual([MAPPED_CARET, null]);
    });

    test("the app's own pushes wait while the view has focus and come back when it loses it", () => {
        relayFrame(FOCUSED);
        host.clipboard?.setCopyText?.("own");
        host.textInput?.setActive(OWN_CARET);
        expect(memory.copyTexts).toEqual(["nested"]);
        expect(memory.textInputStates).toEqual([MAPPED_CARET]);
        relayFrame(UNFOCUSED);
        expect(memory.copyTexts).toEqual(["nested", "own"]);
        expect(memory.textInputStates).toEqual([MAPPED_CARET, OWN_CARET]);
        host.textInput?.setActive(null);
        expect(memory.textInputStates).toEqual([MAPPED_CARET, OWN_CARET, null]);
    });

    test("no project world shows the app's own state, and restoring the outer host clears the project's", () => {
        relay.relay({focused: FOCUSED, areaOrNone: AREA, textInputOrNone: undefined});
        expect(memory.copyTexts).toEqual([]);
        relayFrame(FOCUSED);
        const outer = relay.restoredHost(host);
        expect(outer).not.toBe(host);
        expect(outer.clipboard).toBe(memory.clipboard);
        expect(memory.copyTexts).toEqual(["nested", ""]);
        expect(memory.textInputStates).toEqual([MAPPED_CARET, null]);
        expect(relay.restoredHost(outer)).toBe(outer);
    });
});
