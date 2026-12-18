import {describe, expect, test} from "../../../engine/testing/harness";
import {PointerButton} from "../../../engine/input/pointerButton";
import {BlueprintCanvasController} from "./blueprintCanvasController";
import {BlueprintEditor} from "./blueprintEditor";
import type {BlueprintPoint} from "./blueprintGeometry";
import {NODE_HEADER_HEIGHT, PIN_ROW_HEIGHT} from "./blueprintLayout";
import {commitLiteralText, editableLiteralOf, literalEditText, parsedLiteralText} from "./blueprintLiteralEdits";
import type {BlueprintLiteralTarget} from "./blueprintLiteralEdits";
import {shownLiteralValue} from "./blueprintLiteralShown";
import {DRAW_NODE_AT, GRAPH_PATH, literalsText} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";
import {BlueprintView} from "./blueprintView";
import {evenZoom, UNZOOMED} from "./blueprintZoom";

const PIXEL_SCALE = {x: 1, y: 1};
const PLAIN = {command: false, shift: false, alt: false};
const SHIFT = {command: false, shift: true, alt: false};
const LITERAL_X = 120;
const DRAG_DISTANCE = 40;
const ROW_MIDDLE = 0.5;
const ADD_B: BlueprintLiteralTarget = {nodeId: "add", pin: "b"};
const PRINT_VALUE: BlueprintLiteralTarget = {nodeId: "print", pin: "value"};
const DRAW_SOUND: BlueprintLiteralTarget = {nodeId: "draw", pin: "sound"};
const DRAW_AT = DRAW_NODE_AT;

function rowPoint(nodeAt: readonly number[], row: number): BlueprintPoint {
    return {x: nodeAt[0] + LITERAL_X, y: nodeAt[1] + NODE_HEADER_HEIGHT + (row + ROW_MIDDLE) * PIN_ROW_HEIGHT};
}

async function literalFixture() {
    const fixture = await blueprintFixture();
    await fixture.files.write(GRAPH_PATH, literalsText());
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    await editor.whenSettled();
    const host = {
        reach: {pin: 6, wire: 4}, clickSlop: 3, zoomSteps: [UNZOOMED], shownZoom: evenZoom, viewSize: () => ({width: 800, height: 600}), nowMs: () => 0,
        openPalette: () => undefined,
    };
    const canvas = new BlueprintCanvasController(editor, new BlueprintView(PIXEL_SCALE), host);
    const clickLiteral = (at: BlueprintPoint, literal: BlueprintLiteralTarget, modifiers = PLAIN): void => {
        canvas.pointerDown(at, PointerButton.Left, modifiers, literal);
        canvas.pointerUp(at);
    };
    const valuesOf = (nodeId: string) => editor.document!.nodes.find(node => node.id === nodeId)!.values;
    return {editor, canvas, clickLiteral, valuesOf};
}

describe("blueprint literal edits", () => {
    test("typed text becomes a value of the pin's type, or nothing when it does not fit", () => {
        expect([
            parsedLiteralText("number", " 2.5 "), parsedLiteralText("number", ""), parsedLiteralText("number", "two"),
            parsedLiteralText("integer", "3"), parsedLiteralText("integer", "3.5"),
            parsedLiteralText("vec2", "1, 2"), parsedLiteralText("vec2", "(1 -2)"), parsedLiteralText("vec2", "1"), parsedLiteralText("vec3", "[1,2,3]"),
            parsedLiteralText("string", " spaced "), parsedLiteralText("boolean", "true"), parsedLiteralText("audioClip", "a.wav"),
        ]).toEqual([2.5, undefined, undefined, 3, undefined, [1, 2], [1, -2], undefined, [1, 2, 3], " spaced ", undefined, undefined]);
    });

    test("a value is edited as plain text, and an unset pin shows its fallback or its type's default", () => {
        expect([literalEditText([1, 2.5]), literalEditText("hi"), literalEditText(0.25), literalEditText(null)]).toEqual(["1, 2.5", "hi", "0.25", ""]);
        expect([shownLiteralValue("number", 4, 0), shownLiteralValue("number", undefined, 1), shownLiteralValue("vec2", undefined, undefined), shownLiteralValue("boolean", undefined, undefined)])
            .toEqual([4, 1, [0, 0], false]);
        expect([shownLiteralValue("entity", undefined, undefined), shownLiteralValue("audioClip", undefined, undefined), shownLiteralValue("any", undefined, undefined)]).toEqual([null, null, ""]);
    });

    test("clicking an unlinked input's value selects its node and opens its text edit, an asset's value opens its pick, and a linked or an exec input opens nothing", async () => {
        const {editor, canvas, clickLiteral} = await literalFixture();
        clickLiteral(rowPoint([0, 160], 1), ADD_B);
        expect([editor.selection.nodes, canvas.literal?.target, canvas.literal?.value, canvas.pickedLiteral]).toEqual([["add"], ADD_B, 0, undefined]);
        canvas.closeLiteral(DRAW_SOUND);
        expect(canvas.literal?.target).toEqual(ADD_B);
        canvas.closeLiteral(ADD_B);
        clickLiteral({x: 300, y: 54}, PRINT_VALUE);
        expect([canvas.literal, canvas.pickedLiteral]).toEqual([undefined, undefined]);
        clickLiteral(rowPoint(DRAW_AT, 5), DRAW_SOUND);
        expect([canvas.literal, canvas.pickedLiteral?.target, canvas.pickedLiteral?.value]).toEqual([undefined, DRAW_SOUND, null]);
        canvas.closeLiteral(DRAW_SOUND);
        clickLiteral(rowPoint(DRAW_AT, 0), {nodeId: "draw", pin: "in"});
        expect([editor.selection.nodes, canvas.literal, canvas.pickedLiteral]).toEqual([["draw"], undefined, undefined]);
        expect(editableLiteralOf(editor, PRINT_VALUE)).toBeUndefined();
    });

    test("Shift+click and a drag that starts on a value keep their selection and move meanings", async () => {
        const {editor, canvas, clickLiteral} = await literalFixture();
        clickLiteral(rowPoint([0, 160], 1), ADD_B, SHIFT);
        expect([editor.selection.nodes, canvas.literal]).toEqual([["add"], undefined]);
        const start = rowPoint([0, 160], 1);
        canvas.pointerDown(start, PointerButton.Left, PLAIN, ADD_B);
        canvas.pointerMove({x: start.x + DRAG_DISTANCE, y: start.y});
        canvas.pointerUp({x: start.x + DRAG_DISTANCE, y: start.y});
        expect([editor.document!.nodes.find(node => node.id === "add")!.at, canvas.literal]).toEqual([[DRAG_DISTANCE, 160], undefined]);
    });

    test("committed text sets the value as one undo step, the same value changes nothing, and text that does not fit is refused", async () => {
        const {editor, valuesOf} = await literalFixture();
        const before = editor.undo.depth;
        expect(commitLiteralText(editor, ADD_B, "9")).toEqual({kind: "set"});
        expect(commitLiteralText(editor, ADD_B, " 9 ")).toEqual({kind: "unchanged"});
        expect(commitLiteralText(editor, ADD_B, "nine")).toEqual({kind: "refused", reason: "b takes a finite number"});
        expect(commitLiteralText(editor, {nodeId: "draw", pin: "at"}, "3, 4")).toEqual({kind: "set"});
        expect(commitLiteralText(editor, PRINT_VALUE, "1")).toEqual({kind: "gone"});
        expect([valuesOf("add"), valuesOf("draw"), editor.undo.depth - before]).toEqual([{a: 2, b: 9}, {at: [3, 4]}, 2]);
    });

    test("clicking a boolean value toggles it at once, one undo step per click, without opening a text edit", async () => {
        const {editor, canvas, clickLiteral, valuesOf} = await literalFixture();
        const before = editor.undo.depth, visible = {nodeId: "draw", pin: "visible"};
        clickLiteral(rowPoint(DRAW_AT, 1), visible);
        expect([valuesOf("draw"), canvas.literal]).toEqual([{visible: true}, undefined]);
        clickLiteral(rowPoint(DRAW_AT, 1), visible);
        expect([valuesOf("draw"), editor.undo.depth - before]).toEqual([{visible: false}, 2]);
    });
});
