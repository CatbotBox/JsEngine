import {describe, expect, test} from "../../../engine/testing/harness";
import {PointerButton} from "../../../engine/input/pointerButton";
import {BlueprintCanvasController, MOVE_NODES_LABEL} from "./blueprintCanvasController";
import type {BlueprintPaletteRequest} from "./blueprintCanvasController";
import {BlueprintEditor} from "./blueprintEditor";
import type {BlueprintPoint} from "./blueprintGeometry";
import {addNodes} from "./blueprintGraphActions";
import {linksOf} from "./blueprintGraphJson";
import {GRAPH_PATH} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";
import {BlueprintView} from "./blueprintView";
import {evenZoom, UNZOOMED} from "./blueprintZoom";

const PIXEL_SCALE = {x: 1, y: 1};
const PLAIN = {command: false, shift: false, alt: false};
const SHIFT = {command: false, shift: true, alt: false};
const TICK_THEN: BlueprintPoint = {x: 200, y: 34};
const PRINT_VALUE: BlueprintPoint = {x: 240, y: 54};
const ADD_A: BlueprintPoint = {x: 0, y: 194};
const AMOUNT_VALUE: BlueprintPoint = {x: 210, y: 354};
const EMPTY: BlueprintPoint = {x: 1000, y: 1000};
const ZOOM_STEPS = [0.5, UNZOOMED, 2];

async function canvasFixture() {
    const fixture = await blueprintFixture();
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    await editor.whenSettled();
    const palettes: BlueprintPaletteRequest[] = [];
    const clock = {nowMs: 0};
    const host = {
        reach: {pin: 6, wire: 4}, clickSlop: 3, zoomSteps: ZOOM_STEPS, shownZoom: evenZoom, viewSize: () => ({width: 800, height: 600}), nowMs: () => clock.nowMs,
        openPalette: (request: BlueprintPaletteRequest) => void palettes.push(request),
    };
    const canvas = new BlueprintCanvasController(editor, new BlueprintView(PIXEL_SCALE), host);
    const drag = (from: BlueprintPoint, to: BlueprintPoint, button: PointerButton = PointerButton.Left, modifiers = PLAIN): void => {
        canvas.pointerDown(from, button, modifiers);
        canvas.pointerMove({x: (from.x + to.x) / 2, y: (from.y + to.y) / 2});
        canvas.pointerUp(to);
    };
    const click = (at: BlueprintPoint, modifiers = PLAIN): void => drag(at, at, PointerButton.Left, modifiers);
    return {...fixture, editor, canvas, palettes, drag, click, clock};
}

describe("the blueprint canvas controller", () => {
    test("a click selects a node, Shift+click toggles one in or out, and a click on empty space clears", async () => {
        const {editor, click} = await canvasFixture();
        click({x: 300, y: 10});
        click({x: 50, y: 10}, SHIFT);
        expect(editor.selection.nodes).toEqual(["print", "tick"]);
        click({x: 300, y: 10}, SHIFT);
        expect(editor.selection.nodes).toEqual(["tick"]);
        click(EMPTY);
        expect(editor.selection.nodes).toEqual([]);
    });

    test("dragging a selected node moves the whole selection as one undo step", async () => {
        const {editor, canvas, click, drag} = await canvasFixture();
        click({x: 300, y: 10});
        click({x: 50, y: 10}, SHIFT);
        drag({x: 300, y: 10}, {x: 330, y: 50});
        expect([editor.document?.nodes.map(node => node.at).slice(0, 2), editor.undo.depth, editor.undo.undoLabel, canvas.busy]).toEqual([[[30, 40], [270, 40]], 1, MOVE_NODES_LABEL, false]);
        await editor.undo.undo();
        expect(editor.document?.nodes[1].at).toEqual([240, 0]);
    });

    test("dragging on empty space draws a marquee that selects what it touches, and Shift adds to the selection", async () => {
        const {editor, canvas, click, drag} = await canvasFixture();
        canvas.pointerDown({x: -20, y: 150}, PointerButton.Left, PLAIN);
        canvas.pointerMove({x: 20, y: 400});
        expect([canvas.marquee, editor.selection.nodes]).toEqual([{x: -20, y: 150, width: 40, height: 250}, ["add", "amount"]]);
        canvas.pointerUp({x: 20, y: 400});
        click({x: 300, y: 10});
        drag({x: -20, y: -20}, {x: 20, y: 20}, PointerButton.Left, SHIFT);
        expect([editor.selection.nodes, editor.undo.depth]).toEqual([["print", "tick"], 0]);
    });

    test("a middle or right drag pans without editing, and a right click opens the palette where it was", async () => {
        const {editor, canvas, palettes, drag} = await canvasFixture();
        drag({x: 100, y: 100}, {x: 60, y: 80}, PointerButton.Middle);
        expect([canvas.view.origin, editor.undo.depth]).toEqual([{x: 40, y: 20}, 0]);
        drag({x: 10, y: 10}, {x: 10, y: 10}, PointerButton.Right);
        expect(palettes).toEqual([{at: {x: 50, y: 30}, target: undefined}]);
    });

    test("a wire dragged from an output connects to a compatible input, replacing that input's old link", async () => {
        const {editor, canvas, drag} = await canvasFixture();
        canvas.pointerDown(AMOUNT_VALUE, PointerButton.Left, PLAIN);
        canvas.pointerMove({x: 230, y: 200});
        const wire = canvas.pendingWire;
        expect([wire?.from.end, wire?.points.xs[0], wire?.points.ys[0], wire?.points.xs.at(-1)]).toEqual([{nodeId: "amount", pin: "value"}, AMOUNT_VALUE.x, AMOUNT_VALUE.y, 230]);
        canvas.pointerUp(PRINT_VALUE);
        expect([linksOf(editor.state!), editor.undo.undoLabel, canvas.pendingWire]).toEqual([[["tick.then", "print.in"], ["amount.value", "print.value"]], "Connect", undefined]);
        drag(TICK_THEN, ADD_A);
        expect([linksOf(editor.state!).length, editor.undo.depth, canvas.status]).toEqual([2, 1, "add.a takes number, and tick.then gives execution"]);
    });

    test("dragging from a linked input picks its link up: dropped on another input it moves there in one undo step", async () => {
        const {editor, scheduler, drag} = await canvasFixture();
        addNodes(editor, [{type: "math.add", at: [500, 160], values: {}}]);
        scheduler.runAll();
        await editor.whenSettled();
        const depth = editor.undo.depth;
        drag(PRINT_VALUE, {x: 500, y: 194});
        expect([linksOf(editor.state!), editor.undo.depth - depth]).toEqual([[["tick.then", "print.in"], ["add.value", "add1.a"]], 1]);
        await editor.undo.undo();
        expect(linksOf(editor.state!)).toEqual([["tick.then", "print.in"], ["add.value", "print.value"]]);
    });

    test("a wire dropped on empty space opens the palette for its pin", async () => {
        const {canvas, palettes, drag} = await canvasFixture();
        drag(PRINT_VALUE, EMPTY);
        expect(palettes.map(request => [request.at, request.target?.end, request.target?.pin.direction])).toEqual([[EMPTY, {nodeId: "add", pin: "value"}, "out"]]);
        canvas.pointerDown(TICK_THEN, PointerButton.Left, PLAIN);
        canvas.pointerMove(EMPTY);
        expect([canvas.keyDown("Escape"), canvas.busy, canvas.pendingWire]).toEqual([true, false, undefined]);
    });

    test("a click on a wire selects it and Delete removes it; with nodes selected Delete removes them and their links", async () => {
        const {editor, canvas, click} = await canvasFixture();
        click({x: 220, y: 37});
        expect(editor.selection.link).toEqual(["tick.then", "print.in"]);
        expect([canvas.keyDown("Delete"), linksOf(editor.state!)]).toEqual([true, [["add.value", "print.value"]]]);
        click({x: 300, y: 10});
        expect([canvas.keyDown("Backspace"), editor.document?.nodes.map(node => node.id), linksOf(editor.state!)]).toEqual([true, ["tick", "add", "amount"], []]);
    });

    test("zoomed out, clicks, node drags, marquees and wires hit what is drawn there, and drags move nodes in graph units", async () => {
        const {editor, canvas, click, drag} = await canvasFixture();
        canvas.zoom.wheel(-1, {x: 0, y: 0});
        expect([canvas.view.zoom, canvas.view.origin, canvas.view.toUi({x: 300, y: 10})]).toEqual([0.5, {x: 0, y: 0}, {x: 150, y: 5}]);
        click({x: 150, y: 5});
        expect(editor.selection.nodes).toEqual(["print"]);
        drag({x: 150, y: 5}, {x: 165, y: 25});
        expect(editor.document?.nodes.find(node => node.id === "print")?.at).toEqual([270, 40]);
        canvas.pointerDown({x: -10, y: 75}, PointerButton.Left, PLAIN);
        canvas.pointerMove({x: 10, y: 200});
        expect([canvas.marquee, editor.selection.nodes]).toEqual([{x: -20, y: 150, width: 40, height: 250}, ["add", "amount"]]);
        canvas.pointerUp({x: 10, y: 200});
        await editor.undo.undo();
        drag({x: AMOUNT_VALUE.x / 2 + 2, y: AMOUNT_VALUE.y / 2}, {x: PRINT_VALUE.x / 2, y: PRINT_VALUE.y / 2 + 2});
        expect(linksOf(editor.state!)).toEqual([["tick.then", "print.in"], ["amount.value", "print.value"]]);
    });

    test("the wheel zooms one step per whole notch about the pointer, keeping the graph point under it, and stops at the last step", async () => {
        const {canvas} = await canvasFixture();
        const pointer = {x: 120, y: 80}, under = canvas.view.toGraph(pointer);
        canvas.zoom.wheel(0.5, pointer);
        expect(canvas.view.zoom).toBe(UNZOOMED);
        canvas.zoom.wheel(0.5, pointer);
        expect([canvas.view.zoom, canvas.view.scale, canvas.view.toGraph(pointer)]).toEqual([2, {x: 2, y: 2}, under]);
        canvas.zoom.wheel(3, pointer);
        expect([canvas.view.zoom, canvas.zoom.canStep(1), canvas.zoom.canStep(-1), canvas.view.toGraph(pointer)]).toEqual([2, false, true, under]);
    });

    test("a zoom during a node drag keeps the grabbed point of the node under the pointer", async () => {
        const {editor, canvas} = await canvasFixture();
        canvas.pointerDown({x: 300, y: 10}, PointerButton.Left, PLAIN);
        canvas.pointerMove({x: 310, y: 10});
        canvas.zoom.step(1);
        canvas.pointerMove({x: 310, y: 10});
        canvas.pointerUp({x: 310, y: 10});
        const grabbed = canvas.view.toGraph({x: 310, y: 10});
        expect(editor.document?.nodes.find(node => node.id === "print")?.at).toEqual([240 + grabbed.x - 300, grabbed.y - 10]);
    });

    test("Frame All picks the closest zoom up to unzoomed at which every node fits and centres them", async () => {
        const {canvas} = await canvasFixture();
        canvas.zoom.step(1);
        canvas.frameAll();
        expect([canvas.view.zoom, canvas.view.centreOf({width: 800, height: 600})]).toEqual([UNZOOMED, {x: 220, y: 196}]);
    });

    test("framing centres the selection, or every node when nothing is selected", async () => {
        const {editor, canvas, click} = await canvasFixture();
        click({x: 300, y: 10});
        canvas.frame();
        expect(canvas.view.centreOf({width: 800, height: 600})).toEqual({x: 340, y: 36});
        editor.select({nodes: [], link: undefined});
        canvas.frame();
        expect(canvas.view.centreOf({width: 800, height: 600})).toEqual({x: 220, y: 196});
    });
});
