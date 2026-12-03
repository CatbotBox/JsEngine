import {beforeEach, describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiContentBox} from "../node/uiContentBox";
import {UI_DRAW_CARET, UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_TEXT, UI_DRAW_WIDTH, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayout} from "../node/uiLayout";
import {UiSize} from "../node/uiSize";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import {UiTextField} from "../textField/uiTextField";
import type {ShownFieldState} from "../textField/uiTextFieldShown";
import {UiTextArea} from "./uiTextArea";
import {emitTextArea} from "./uiTextAreaDraw";
import {UI_TEXT_AREA_SYSTEMS} from "./uiTextAreaSystems";

const CONTENT_LEFT = 10;
const CONTENT_TOP = 2;
const CONTENT_WIDTH = 4;
const CONTENT_ROWS = 2;
const SELECTION = TextColor.MAGENTA;
const PLACEHOLDER = TextColor.CYAN;
const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const AREA_WIDTH = 10;

interface DrawnCommand {
    readonly kind: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly glyphs: string;
}

function contentBox(): UiContentBox {
    return Object.assign(new UiContentBox(), {left: CONTENT_LEFT, top: CONTENT_TOP, width: CONTENT_WIDTH, height: CONTENT_ROWS});
}

function stateOf(text: string, anchorIndex: number, caretIndex: number): ShownFieldState {
    return {caretIndex, anchorIndex, scrollUnits: 0, syncedText: text, preedit: "", preeditCaret: 0};
}

function commandsOf(list: UiDrawList): DrawnCommand[] {
    const commands: DrawnCommand[] = [];
    for (let command = 0; command < list.count; command++) {
        const base = command * UI_DRAW_FLOATS, start = list.glyphStarts[command];
        const glyphs = String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command]));
        commands.push({kind: list.kinds[command], x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], width: list.geometry[base + UI_DRAW_WIDTH], glyphs});
    }
    return commands;
}

function drawn(text: string, state: ShownFieldState, scrollRows: number = 0, scrollUnits: number = 0, stateBits: number = UI_STATE_FOCUSED, placeholder: string = ""): DrawnCommand[] {
    const list = new UiDrawList();
    list.textMetrics = FAKE_TEXT_METRICS;
    const field = Object.assign(new UiTextField(), {text, placeholder, selectionBackground: SELECTION, placeholderColor: PLACEHOLDER});
    emitTextArea(list, field, state, {scrollRows, scrollUnits}, stateBits, contentBox());
    return commandsOf(list);
}

function runs(commands: readonly DrawnCommand[]): [number, number, string][] {
    return commands.filter(command => command.kind === UI_DRAW_FONT_TEXT).map(command => [command.x, command.y, command.glyphs]);
}

describe("text area drawing", () => {
    test("each visible line draws on its own row, scrolled rows and columns are skipped", () => {
        const text = "ab\ncd\nef";
        expect(runs(drawn(text, stateOf(text, 0, 0)))).toEqual([[CONTENT_LEFT, CONTENT_TOP, "ab"], [CONTENT_LEFT, CONTENT_TOP + 1, "cd"]]);
        expect(runs(drawn(text, stateOf(text, 0, 0), 1))).toEqual([[CONTENT_LEFT, CONTENT_TOP, "cd"], [CONTENT_LEFT, CONTENT_TOP + 1, "ef"]]);
        const wide = "abcdef\nghijkl\nmn";
        expect(runs(drawn(wide, stateOf(wide, 0, 0), 1, 2))).toEqual([[CONTENT_LEFT, CONTENT_TOP, "ijkl"]]);
    });

    test("a selection across lines fills each line's part, a selected line break as one space wide", () => {
        const text = "ab\ncd";
        const fills = drawn(text, stateOf(text, 1, 4)).filter(command => command.kind === UI_DRAW_FILL).map(command => [command.x, command.y, command.width]);
        expect(fills).toEqual([[CONTENT_LEFT + 1, CONTENT_TOP, 2], [CONTENT_LEFT, CONTENT_TOP + 1, 1]]);
        expect(drawn(text, stateOf(text, 1, 4), 0, 0, NO_UI_STATE).some(command => command.kind === UI_DRAW_FILL)).toBe(false);
    });

    test("the caret sits on its line after the advances before it, and hides when its line is scrolled away", () => {
        const text = "a\nWb\nc";
        const caret = drawn(text, stateOf(text, 3, 3)).find(command => command.kind === UI_DRAW_CARET)!;
        expect([caret.x, caret.y]).toEqual([CONTENT_LEFT + WIDE_ADVANCE, CONTENT_TOP + 1]);
        expect(drawn(text, stateOf(text, 0, 0), 1).some(command => command.kind === UI_DRAW_CARET)).toBe(false);
    });

    test("an empty text area shows its placeholder on the first row and the caret at its start", () => {
        const commands = drawn("", stateOf("", 0, 0), 0, 0, UI_STATE_FOCUSED, "tip");
        expect(runs(commands)).toEqual([[CONTENT_LEFT, CONTENT_TOP, "tip"]]);
        expect(commands.find(command => command.kind === UI_DRAW_CARET)!.x).toBe(CONTENT_LEFT);
    });
});

describe("text areas in the draw list", () => {
    let world: World;
    let entityManager: EntityManager;

    function component<T extends Component>(entity: Entity, ctor: new () => T): T {
        return entityManager.getComponent<T>(entity, ctor)!;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_TEXT_AREA_SYSTEMS]);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        Object.assign(component(camera, ScreenSize), {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
    });

    test("a text area draws its lines in place of the single-line field run, and a text field beside it still draws as one", () => {
        const size = (rows: number) => Object.assign(new UiSize(), {widthMode: "fixed", width: AREA_WIDTH, heightMode: "fixed", height: rows});
        const notes = entityManager.createEntity("notes", [new UiTextArea(), Object.assign(new UiTextField(), {text: "ab\ncd"}), size(CONTENT_ROWS)]);
        const name = entityManager.createEntity("name", [Object.assign(new UiTextField(), {text: "xy"}), size(1)]);
        const root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"})]);
        entityManager.addComponent(root, new Children(notes, name));
        entityManager.addComponent(notes, new Parent(root));
        entityManager.addComponent(name, new Parent(root));
        world.resources.getOrCreate(UiFocus).focus(notes);
        world.step();
        world.step();
        const texts = commandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === UI_DRAW_TEXT && command.glyphs.length > 0);
        expect(texts.map(command => [command.y, command.glyphs])).toEqual([[0, "ab"], [1, "cd"], [CONTENT_ROWS, "xy"]]);
    });
});
