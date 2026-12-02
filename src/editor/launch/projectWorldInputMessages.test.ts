import {describe, expect, test} from "../../engine/testing/harness";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {PointerButton} from "../../engine/input/pointerButton";
import {isPageToWorldMessage, isWorldToPageMessage} from "../../hosts/web/worldWorkerProtocol";
import type {ScreenUnitMessage} from "../../hosts/web/worldWorkerProtocol";
import {inputEventsMessage, screenUnitMessageOf} from "../model/projectWorldInputMessages";

const PRESS: InputEvent = {type: "pointerDown", button: PointerButton.Left, x: -1.5, y: 2.25, ...NO_MODIFIERS};
const SCREEN_UNIT: ScreenUnitMessage = {type: "screenUnit", pixelsPerScreenUnitX: 2, pixelsPerScreenUnitY: 4};

describe("the editor app's input messages against the web world worker protocol", () => {
    test("the input the app forwards is an inputEvents message a world worker accepts", () => {
        expect(isPageToWorldMessage(inputEventsMessage([PRESS, {type: "focus", focused: false}]))).toBe(true);
    });

    test("the app reads the screen unit a world worker reports", () => {
        expect(isWorldToPageMessage(SCREEN_UNIT)).toBe(true);
        expect(screenUnitMessageOf(SCREEN_UNIT)).toEqual({x: 2, y: 4});
        expect(screenUnitMessageOf({type: "status", text: "Starting..."})).toBeUndefined();
    });
});
