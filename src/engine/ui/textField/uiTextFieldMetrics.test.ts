import {describe, expect, test} from "../../testing/harness";
import {FAKE_TEXT_METRICS, NARROW_ADVANCE, PLAIN_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {TextColor} from "../../rendering/textColor";
import {UiContentBox} from "../node/uiContentBox";
import {UI_DRAW_CARET, UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_WIDTH, UI_DRAW_X, UiDrawList} from "../node/uiDrawList";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import {UiTextField} from "./uiTextField";
import {emitTextField} from "./uiTextFieldDraw";
import type {DrawnFieldState} from "./uiTextFieldDraw";

const CONTENT_LEFT = 10;
const CONTENT_TOP = 2;
const CONTENT_WIDTH = 4;
const SELECTION = TextColor.MAGENTA;

interface DrawnCommand {
    readonly kind: number;
    readonly x: number;
    readonly width: number;
    readonly glyphs: string;
}

function contentBox(): UiContentBox {
    return Object.assign(new UiContentBox(), {left: CONTENT_LEFT, top: CONTENT_TOP, width: CONTENT_WIDTH, height: 1});
}

function stateOf(text: string, caretIndex: number, anchorIndex: number, scrollUnits: number, preedit: string = "", preeditCaret: number = 0): DrawnFieldState {
    return {caretIndex, anchorIndex, scrollUnits, syncedText: text, preedit, preeditCaret};
}

function drawn(text: string, state: DrawnFieldState, stateBits: number = UI_STATE_FOCUSED): DrawnCommand[] {
    const list = new UiDrawList();
    list.textMetrics = FAKE_TEXT_METRICS;
    const field = Object.assign(new UiTextField(), {text, selectionBackground: SELECTION});
    emitTextField(list, field, state, stateBits, contentBox());
    const commands: DrawnCommand[] = [];
    for (let command = 0; command < list.count; command++) {
        const base = command * UI_DRAW_FLOATS, start = list.glyphStarts[command];
        const glyphs = String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command]));
        commands.push({kind: list.kinds[command], x: list.geometry[base + UI_DRAW_X], width: list.geometry[base + UI_DRAW_WIDTH], glyphs});
    }
    return commands;
}

describe("text field drawing under proportional metrics", () => {
    test("the selection spans the advances between anchor and caret and the caret sits after the advances before it", () => {
        const commands = drawn("iWa", stateOf("iWa", 2, 0, 0));
        const selection = commands.find(command => command.kind === UI_DRAW_FILL)!;
        expect([selection.x, selection.width]).toEqual([CONTENT_LEFT, NARROW_ADVANCE + WIDE_ADVANCE]);
        const caret = commands.find(command => command.kind === UI_DRAW_CARET)!;
        expect(caret.x).toBe(CONTENT_LEFT + NARROW_ADVANCE + WIDE_ADVANCE);
        const run = commands.find(command => command.glyphs.length > 0)!;
        expect([run.x, run.width, run.glyphs]).toEqual([CONTENT_LEFT, NARROW_ADVANCE + WIDE_ADVANCE + PLAIN_ADVANCE, "iWa"]);
    });

    test("a fractional scroll keeps a glyph cut by the left edge in the run, starting before the content box", () => {
        const commands = drawn("WWWW", stateOf("WWWW", 4, 4, 2));
        const run = commands.find(command => command.glyphs.length > 0)!;
        expect([run.x, run.glyphs]).toEqual([CONTENT_LEFT + WIDE_ADVANCE - 2, "WWW"]);
        expect(commands.find(command => command.kind === UI_DRAW_CARET)).toBeUndefined();
    });

    test("a glyph cut by the right edge is drawn as font text and left to the content box clip", () => {
        const run = drawn("WWWW", stateOf("WWWW", 0, 0, 0)).find(command => command.glyphs.length > 0)!;
        expect([run.kind, run.x, run.width, run.glyphs]).toEqual([UI_DRAW_FONT_TEXT, CONTENT_LEFT, "WWW".length * WIDE_ADVANCE, "WWW"]);
    });

    test("a composition moves the caret by the advances of the preedit before its caret", () => {
        const commands = drawn("ab", stateOf("ab", 1, 1, 0, "Wi", 1));
        const caret = commands.find(command => command.kind === UI_DRAW_CARET)!;
        expect(caret.x).toBe(CONTENT_LEFT + PLAIN_ADVANCE + WIDE_ADVANCE);
        expect(commands.find(command => command.glyphs.length > 0)!.glyphs).toBe("aWib");
    });

    test("an unfocused field draws no caret and no selection", () => {
        const kinds = drawn("iWa", stateOf("iWa", 2, 0, 0), NO_UI_STATE).map(command => command.kind);
        expect([kinds.includes(UI_DRAW_CARET), kinds.includes(UI_DRAW_FILL)]).toEqual([false, false]);
    });
});
