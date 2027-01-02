import {beforeEach, describe, expect, test} from "../../testing/harness";
import {ALT, attachChildren, clickAt, componentOf, createUiTestWorld, CTRL, drawnTextsOf, fixedSize, focusOn, SHIFT, spawnRoot, stepWith, tapKey, typeText, wheelAt} from "../../testing/uiTestRig";
import type {Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayout} from "../node/uiLayout";
import {UiScroll} from "../node/uiScroll";
import {UI_TEXT_AREA_SYSTEMS} from "../textArea/uiTextAreaSystem";
import {UiTextField} from "../textField/uiTextField";
import {CodeEditing} from "./codeEditing";
import {codeEditingOf, showCodeEditing} from "./codeDocument";
import {TYPESCRIPT_LANGUAGE} from "./typeScriptLanguage";
import {CodeMarkKind, defaultCodeAreaColors, UiCodeArea} from "./uiCodeArea";
import {UiCodeAreaState} from "./uiCodeAreaState";
import {UI_CODE_AREA_SYSTEMS} from "./uiCodeAreaSystem";
import {CodeTokenKind} from "./codeTokens";

const SCREEN_WIDTH = 60, SCREEN_HEIGHT = 20, VIEW_WIDTH = 40, VIEW_ROWS = 10, GUTTER = 5;
const MANY_LINES = Array.from({length: 100}, (_, line) => `const line${line} = ${line};`).join("\n");

describe("UiCodeArea", () => {
    let world: World;
    let entityManager: EntityManager;
    let area: Entity, view: Entity;

    function show(text: string): void {
        const field = Object.assign(new UiTextField(), {text, selectOnFocus: false});
        area = entityManager.createEntity("code", [Object.assign(new UiCodeArea(), {language: TYPESCRIPT_LANGUAGE}), field]);
        view = entityManager.createEntity("view", [Object.assign(new UiScroll(), {horizontalScrollEnabled: true}), Object.assign(new UiLayout(), {align: "start"}), fixedSize(VIEW_WIDTH, VIEW_ROWS)]);
        attachChildren(entityManager, view, [area]);
        spawnRoot(entityManager, [view]);
        world.step();
        world.step();
        focusOn(world, area);
    }

    function press(...events: readonly InputEvent[]): string {
        stepWith(world, events);
        world.step();
        return componentOf(entityManager, area, UiTextField).text;
    }

    function editing(): CodeEditing {
        return codeEditingOf(world, area)!;
    }

    function caretAt(index: number): void {
        editing().placeCaretAt(index, false);
        world.step();
    }

    function drawn(): string[] {
        return drawnTextsOf(world.resources.get(UiDrawList)).map(({x, y, text}) => `${x},${y} ${text}`);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_TEXT_AREA_SYSTEMS, ...UI_CODE_AREA_SYSTEMS, UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("Enter keeps the line's indent and adds one behind an opening bracket", () => {
        show("if (a) {}");
        caretAt(8);
        expect(press(...tapKey(Key.Enter))).toBe("if (a) {\n    \n}");
        expect(press(...typeText("b"))).toBe("if (a) {\n    b\n}");
        expect(press(...tapKey(Key.Enter), ...typeText("c"))).toBe("if (a) {\n    b\n    c\n}");
    });

    test("Tab indents and keeps the focus, Shift+Tab takes the indent back", () => {
        show("a\nb");
        caretAt(0);
        expect(press(...tapKey(Key.Tab))).toBe("    a\nb");
        expect(world.resources.get(UiFocus).focused).toBe(area);
        expect(press(...tapKey(Key.Tab, SHIFT))).toBe("a\nb");
        editing().selectAll();
        expect(press(...tapKey(Key.Tab))).toBe("    a\n    b");
    });

    test("typing in the frame of a Tab lands behind the indent", () => {
        show("");
        expect(press(...tapKey(Key.Tab), ...typeText("x"))).toBe("    x");
    });

    test("Escape keeps what was typed", () => {
        show("a");
        caretAt(1);
        press(...typeText("b"));
        expect(press(...tapKey(Key.Escape))).toBe("ab");
    });

    test("a slash with Ctrl comments the line out and in again", () => {
        show("  a");
        expect(press(...tapKey(Key.Slash, CTRL))).toBe("  // a");
        expect(press(...tapKey(Key.Slash, CTRL))).toBe("  a");
    });

    test("keys with Alt are left to others", () => {
        show("a\nb");
        caretAt(0);
        press(...tapKey(Key.Down, ALT));
        expect(editing().caret).toBe(0);
    });

    test("moving down a page scrolls the caret's line into view, moving up keeps the column", () => {
        show(MANY_LINES);
        caretAt(3);
        press(...tapKey(Key.PageDown), ...tapKey(Key.PageDown));
        const {scrollY} = componentOf(entityManager, view, UiScroll), {line, column} = componentOf(entityManager, area, UiCodeAreaState).layout.placeOf(editing().caret);
        expect(column).toBe(3);
        expect(line).toBeGreaterThan(VIEW_ROWS);
        expect(line + 1).toBeGreaterThan(scrollY);
        expect(line).toBeLessThan(scrollY + VIEW_ROWS);
    });

    test("the wheel scrolls without the caret and only shown lines are drawn", () => {
        show(MANY_LINES);
        caretAt(0);
        stepWith(world, [wheelAt(10, 5, -10)]);
        world.step();
        const {scrollY} = componentOf(entityManager, view, UiScroll);
        expect(scrollY).toBeGreaterThan(0);
        expect(drawn().some(text => text.endsWith(" line0"))).toBe(false);
        expect(drawn().some(text => text.endsWith(` line${Math.floor(scrollY) + 1}`))).toBe(true);
        expect(drawn().some(text => text.endsWith(" line60"))).toBe(false);
    });

    test("a click places the caret behind the line numbers", () => {
        show("first\nsecond");
        press(...clickAt(GUTTER + 3, 1.5));
        expect(editing().caret).toBe(6 + 3);
    });

    test("words are drawn in the colours of their kind beside the line number", () => {
        show("const a = 1;");
        const texts = drawnTextsOf(world.resources.get(UiDrawList));
        expect(texts.find(({text}) => text === "const")?.color).toBe(defaultCodeAreaColors().tokens[CodeTokenKind.Keyword]);
        expect(texts.find(({text}) => text === "const")?.x).toBe(GUTTER);
        expect(texts.some(({text, x}) => text === "1" && x < GUTTER)).toBe(true);
    });

    test("a mark shows its message behind the line", () => {
        show("let a = b;");
        componentOf(entityManager, area, UiCodeArea).marks = [{line: 0, column: 8, kind: CodeMarkKind.Error, message: "no b"}];
        world.step();
        expect(drawnTextsOf(world.resources.get(UiDrawList)).find(({text}) => text === "no b")?.color).toBe(defaultCodeAreaColors().error);
    });

    test("matching brackets are found across lines, but not in strings", () => {
        show("f({\n  a: \"}\",\n});");
        caretAt(2);
        expect(componentOf(entityManager, area, UiCodeAreaState).brackets).toEqual([{start: 1, end: 2}, {start: 15, end: 16}]);
        caretAt(3);
        expect(componentOf(entityManager, area, UiCodeAreaState).brackets).toEqual([{start: 2, end: 3}, {start: 14, end: 15}]);
    });

    test("another file's editing brings its own text, caret and undo", () => {
        show("one");
        caretAt(3);
        press(...typeText("!"));
        const first = editing(), second = new CodeEditing();
        second.reset("two");
        showCodeEditing(world, area, second);
        world.step();
        expect(press(...typeText("?"))).toBe("two?");
        expect(press(...tapKey(Key.Z, CTRL))).toBe("two");
        expect(press(...tapKey(Key.Z, CTRL))).toBe("two");
        showCodeEditing(world, area, first);
        expect(press()).toBe("one!");
        expect(press(...tapKey(Key.Z, CTRL))).toBe("one");
    });
});
