import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, drawnCommandsOf, fixedWidth, focusOn, spawnRoot, stepWith, tapKey} from "../../testing/uiTestRig";
import {createSystems} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {TextColor} from "../../rendering/textColor";
import {UiBox} from "../node/uiBox";
import {UI_DRAW_CARET, UI_DRAW_FILL, UI_DRAW_TEXT, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiFocus} from "../input/uiFocus";
import {UiTextField} from "./uiTextField";
import {UiTextFieldState} from "./uiTextFieldState";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const NARROW_WIDTH = 4;
const WIDE_WIDTH = 10;
const SELECTION = TextColor.MAGENTA;
const CARET = TextColor.YELLOW;
const PLACEHOLDER = TextColor.CYAN;
const FOREGROUND = TextColor.GREEN;

function textField(text: string, placeholder: string = ""): UiTextField {
    return Object.assign(new UiTextField(), {text, placeholder, foreground: FOREGROUND, placeholderColor: PLACEHOLDER, selectionBackground: SELECTION, caretColor: CARET});
}

function composing(text: string, caret: number = 0): InputEvent {
    return {type: "composition", text, caret};
}

function drawnIn(world: World): string[] {
    return drawnCommandsOf(world.resources.get(UiDrawList)).map(({kind, x, width, color, text}) => {
        if (kind === UI_DRAW_TEXT) return `text ${x} "${text}" ${color}`;
        if (kind === UI_DRAW_CARET) return `caret ${x} ${color}`;
        return kind === UI_DRAW_FILL ? `fill ${x} ${width} ${color}` : `kind ${kind}`;
    });
}

describe("text field drawing", () => {
    let world: World;
    let entityManager: EntityManager;

    function drawn(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return drawnIn(world);
    }

    function placed(field: UiTextField, width: number, extra: readonly Component[] = []): Entity {
        const entity = entityManager.createEntity("field", [field, fixedWidth(width), ...extra]);
        spawnRoot(entityManager, [entity], {paddingLeft: 2});
        world.step();
        return entity;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("an unfocused field draws its unfocused text from the start, and a focused one its own text", () => {
        const field = placed(textField("0.123456789"), NARROW_WIDTH);
        componentOf(entityManager, field, UiTextFieldState).unfocusedText = "0.12";
        expect(drawn()).toEqual([`text 2 "0.12" ${FOREGROUND}`]);
        focusOn(world, field);
        expect(drawn(...tapKey(Key.Home)).some(command => command.startsWith("text") && command.includes("0.1"))).toBe(true);
        world.resources.get(UiFocus).blur();
        expect(drawn()).toEqual([`text 2 "0.12" ${FOREGROUND}`]);
    });

    test("an unfocused field draws only its text, and a focused one adds the selection under the text and the caret over it", () => {
        const field = placed(textField("hello"), WIDE_WIDTH);
        expect(drawn()).toEqual([`text 2 "hello" ${FOREGROUND}`]);
        focusOn(world, field);
        expect(drawn()).toEqual([`fill 2 5 ${SELECTION}`, `text 2 "hello" ${FOREGROUND}`, `caret 7 ${CARET}`]);
        expect(drawn(...tapKey(Key.End), ...tapKey(Key.Left), ...tapKey(Key.Left))).toEqual([`text 2 "hello" ${FOREGROUND}`, `caret 5 ${CARET}`]);
    });

    test("an empty field shows its placeholder in the placeholder colour, with the caret on its first column while focused", () => {
        const field = placed(textField("", "name"), WIDE_WIDTH);
        expect(drawn()).toEqual([`text 2 "name" ${PLACEHOLDER}`]);
        focusOn(world, field);
        expect(drawn()).toEqual([`text 2 "name" ${PLACEHOLDER}`, `caret 2 ${CARET}`]);
    });

    test("the text scrolls to keep the caret in view, and the field clips to its inner rect", () => {
        const field = placed(textField("abcdefgh"), NARROW_WIDTH);
        expect(drawn()).toEqual([`text 2 "abcd" ${FOREGROUND}`]);
        focusOn(world, field);
        expect(drawn(...tapKey(Key.End))).toEqual([`text 2 "fgh" ${FOREGROUND}`, `caret 5 ${CARET}`]);
        expect(drawn(...tapKey(Key.Home))).toEqual([`text 2 "abcd" ${FOREGROUND}`, `caret 2 ${CARET}`]);
        expect(drawnCommandsOf(world.resources.get(UiDrawList)).map(({clip: [left, , right]}) => [left, right])).toEqual([[2, 6], [2, 6]]);
    });

    test("a bordered field draws its box first and its content inside the border", () => {
        const box = Object.assign(new UiBox(), {background: TextColor.BLUE, border: "single"});
        const field = placed(textField("ok"), WIDE_WIDTH, [box]);
        focusOn(world, field);
        expect(drawn().slice(2)).toEqual([`fill 3 2 ${SELECTION}`, `text 3 "ok" ${FOREGROUND}`, `caret 5 ${CARET}`]);
        const caret = drawnCommandsOf(world.resources.get(UiDrawList)).find(command => command.kind === UI_DRAW_CARET)!;
        expect([caret.y, caret.width, caret.clip[0], caret.clip[2]]).toEqual([1, 1, 3, 11]);
    });

    test("a composition draws its preedit inline at the caret in the field's colours, with the caret at the composition caret", () => {
        const field = placed(textField("hello"), WIDE_WIDTH);
        focusOn(world, field);
        drawn(...tapKey(Key.End), ...tapKey(Key.Left), ...tapKey(Key.Left));
        expect(drawn(composing("XY", 1))).toEqual([`text 2 "helXYlo" ${FOREGROUND}`, `caret 6 ${CARET}`]);
        expect(drawn(composing(""))).toEqual([`text 2 "hello" ${FOREGROUND}`, `caret 5 ${CARET}`]);
    });

    test("a composition over a selection replaces it on screen, so no selection is drawn", () => {
        const field = placed(textField("hello"), WIDE_WIDTH);
        focusOn(world, field);
        expect(drawn(composing("Z", 1))).toEqual([`text 2 "Z" ${FOREGROUND}`, `caret 3 ${CARET}`]);
    });

    test("a composition in an empty field replaces the placeholder, and a long one scrolls to keep its caret in view", () => {
        const empty = placed(textField("", "name"), WIDE_WIDTH);
        focusOn(world, empty);
        expect(drawn(composing("ka", 2))).toEqual([`text 2 "ka" ${FOREGROUND}`, `caret 4 ${CARET}`]);
        const narrow = placed(textField("abcdefgh"), NARROW_WIDTH);
        focusOn(world, narrow);
        expect(drawn(...tapKey(Key.End), composing("XYZ", 3)).slice(-2)).toEqual([`text 2 "XYZ" ${FOREGROUND}`, `caret 5 ${CARET}`]);
    });
});

describe("text field drawing without the UI input systems", () => {
    test("a display-only world draws a field's box but not its content, and creating the text field system later draws the content after it", () => {
        const {world, entityManager} = createUiTestWorld([UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT);
        entityManager.createEntity("field", [textField("hello"), fixedWidth(WIDE_WIDTH), Object.assign(new UiBox(), {background: TextColor.BLUE})]);
        world.step();
        expect(drawnIn(world)).toEqual([`fill 0 ${WIDE_WIDTH} ${TextColor.BLUE}`]);
        createSystems(world, UI_INPUT_SYSTEMS);
        world.step();
        expect(drawnIn(world)).toEqual([`fill 0 ${WIDE_WIDTH} ${TextColor.BLUE}`, `text 0 "hello" ${FOREGROUND}`]);
    });
});
