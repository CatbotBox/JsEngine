import {describe, expect, test} from "../../engine/testing/harness";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {PointerButton} from "../../engine/input/pointerButton";
import {isPageToWorldMessage, isWorldToPageMessage} from "../../hosts/web/worldWorkerProtocol";
import type {ClipboardTextMessage, ScreenUnitMessage, TextInputStateMessage} from "../../hosts/web/worldWorkerProtocol";
import {inputEventsMessage, screenUnitMessageOf} from "../model/projectWorldInputMessages";
import {clipboardTextMessageOf, ProjectWorldTextInput, textInputStateMessageOf} from "../model/projectWorldTextInput";

const PRESS: InputEvent = {type: "pointerDown", button: PointerButton.Left, x: -1.5, y: 2.25, ...NO_MODIFIERS};
const SCREEN_UNIT: ScreenUnitMessage = {type: "screenUnit", pixelsPerScreenUnitX: 2, pixelsPerScreenUnitY: 4};
const COPY_TEXT: ClipboardTextMessage = {type: "clipboardText", text: "selected"};
const CARET_RECT = {x: 3.5, y: 2, width: 0.25, height: 1};
const CARET_SHOWN: TextInputStateMessage = {type: "textInputState", caretRect: CARET_RECT};
const CARET_HIDDEN: TextInputStateMessage = {type: "textInputState", caretRect: null};

describe("the editor app's input messages against the web world worker protocol", () => {
    test("the input the app forwards is an inputEvents message a world worker accepts", () => {
        expect(isPageToWorldMessage(inputEventsMessage([PRESS, {type: "focus", focused: false}]))).toBe(true);
    });

    test("the app reads the screen unit a world worker reports", () => {
        expect(isWorldToPageMessage(SCREEN_UNIT)).toBe(true);
        expect(screenUnitMessageOf(SCREEN_UNIT)).toEqual({x: 2, y: 4});
        expect(screenUnitMessageOf({type: "status", text: "Starting..."})).toBeUndefined();
    });

    test("the app reads the copy text and the caret a world worker posts for its focused text field", () => {
        for (const message of [COPY_TEXT, CARET_SHOWN, CARET_HIDDEN]) expect(isWorldToPageMessage(message)).toBe(true);
        expect(clipboardTextMessageOf(COPY_TEXT)).toBe("selected");
        expect(textInputStateMessageOf(CARET_SHOWN)).toEqual({caretRect: CARET_RECT});
        expect(textInputStateMessageOf(CARET_HIDDEN)).toEqual({caretRect: null});
        expect(clipboardTextMessageOf(CARET_SHOWN)).toBeUndefined();
        expect(textInputStateMessageOf(COPY_TEXT)).toBeUndefined();
    });

    test("messages the protocol rejects leave the text input state alone", () => {
        const malformed = [
            {type: "clipboardText", text: 1},
            {type: "textInputState", caretRect: {...CARET_RECT, width: -1}},
            {type: "textInputState", caretRect: {...CARET_RECT, x: Number.NaN}},
            {type: "textInputState"},
        ];
        const textInput = new ProjectWorldTextInput();
        for (const message of malformed) {
            expect(isWorldToPageMessage(message)).toBe(false);
            expect(textInput.receive(message)).toBe(false);
        }
        expect([textInput.copyText, textInput.caretRect]).toEqual(["", null]);
        expect(textInput.receive(COPY_TEXT) && textInput.receive(CARET_SHOWN)).toBe(true);
        expect([textInput.copyText, textInput.caretRect]).toEqual(["selected", CARET_RECT]);
        expect(textInput.receive(SCREEN_UNIT)).toBe(false);
    });
});
