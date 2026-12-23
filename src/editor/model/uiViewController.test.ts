import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import {PointerButton} from "../../engine/input/pointerButton";
import type {Entity} from "../../engine/core";
import type {EditorRequest, EditorUiBox, EditorUiNode} from "../editorProtocol";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {editorSessionOf} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {memoryWorkspaceServices} from "./editorWorkspaceTestHarness";
import {FakeUiWorld} from "./fakeUiWorld";
import {SceneFrameListeners} from "./sceneFrameListeners";
import type {SceneViewModifiers} from "./sceneViewGestures";
import {MOVE_LABEL, RESIZE_LABEL, UiViewController} from "./uiViewController";
import type {UiViewHost} from "./uiViewController";

const PROJECT = {name: "UI fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const NO_EVENTS = {onEvent: () => () => undefined};
const PLAIN: SceneViewModifiers = {command: false, shift: false, alt: false};
const COMMAND: SceneViewModifiers = {...PLAIN, command: true};
const NOT_CANCELLED = false;
const SETTLE_TURNS = 10;
const PANEL_PX = {width: 400, height: 200};
const PX_PER_UNIT = 10;
const UNSCALED = 1;
const ZOOM_FACTOR = 2;
const HOST: Omit<UiViewHost, "panel" | "frame"> = {
    metrics: {handleReach: 4, clickSlop: 3},
    zoomAfter: (zoom, notches) => zoom * ZOOM_FACTOR ** notches,
    initialZoom: fitting => Math.min(1, fitting),
    zoomFitting: fitting => fitting,
    nowMs: () => 0,
};

const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
});

async function settle(): Promise<void> {
    for (let turn = 0; turn < SETTLE_TURNS; turn++) await nextTask();
}

function box(x: number, y: number, width: number, height: number): EditorUiBox {
    return {x, y, width, height};
}

function px(unitX: number, unitY: number): {x: number, y: number} {
    return {x: unitX * PX_PER_UNIT, y: unitY * PX_PER_UNIT};
}

function fixture() {
    const world = new FakeUiWorld();
    const panel = world.addInspected("panel", [
        {typeName: "UiOffset", fields: {x: 2, y: 1, anchorX: 0, anchorY: 0}},
        {typeName: "UiSize", fields: {widthMode: "fixed", width: 18, heightMode: "fixed", height: 6}},
        {typeName: "UiLayout", fields: {direction: "row"}},
    ]);
    const first = world.addInspected("first", [{typeName: "UiSize", fields: {widthMode: "fixed", width: 4, heightMode: "fixed", height: 2}}], panel);
    const second = world.addInspected("second", [{typeName: "UiSize", fields: {widthMode: "fit", width: 1, heightMode: "fit", height: 1}}], panel);
    const third = world.addInspected("third", [], panel);
    const flow = (entity: Entity, x: number, size?: EditorUiNode["size"]): EditorUiNode => ({entity, parent: panel, rect: box(x, 2, 4, 2), visible: box(x, 2, 4, 2), rootScale: UNSCALED, placement: "flow", ...(size === undefined ? {} : {size})});
    world.nodes = [
        {
            entity: panel, parent: null, rect: box(2, 1, 18, 6), visible: box(2, 1, 18, 6), rootScale: UNSCALED, placement: "free",
            layout: {direction: "row", paddingLeft: 1, paddingTop: 1, paddingRight: 1, paddingBottom: 1, gap: 1},
            size: {widthMode: "fixed", width: 18, heightMode: "fixed", height: 6},
            offset: {x: 2, y: 1, anchorX: 0, anchorY: 0},
        },
        flow(first, 3, {widthMode: "fixed", width: 4, heightMode: "fixed", height: 2}),
        flow(second, 8, {widthMode: "fit", width: 1, heightMode: "fit", height: 1}),
        flow(third, 13),
    ];
    const frames = new SceneFrameListeners();
    const workspace = new EditorWorkspace(editorSessionOf({client: world.client, events: NO_EVENTS}, {files: FILES, project: PROJECT}, {sceneFrames: frames}), memoryWorkspaceServices());
    const controller = new UiViewController(workspace, {...HOST, panel: () => PANEL_PX, frame: () => PANEL_PX});
    cleanups.push(() => {
        controller.dispose();
        workspace.stop();
    });
    const showFrame = (): void => frames.deliver(world.uiViewInfo());
    return {world, panel, first, second, third, workspace, controller, showFrame};
}

function lastOf<O extends EditorRequest["op"]>(world: FakeUiWorld, op: O): Extract<EditorRequest, {readonly op: O}> | undefined {
    return world.requests.filter((request): request is Extract<EditorRequest, {readonly op: O}> => request.op === op).at(-1);
}

async function click(controller: UiViewController, point: {x: number, y: number}, modifiers: SceneViewModifiers = PLAIN): Promise<void> {
    controller.pointerDown(point, PointerButton.Left, modifiers);
    controller.pointerUp(NOT_CANCELLED);
    await settle();
}

async function drag(controller: UiViewController, from: {x: number, y: number}, to: {x: number, y: number}): Promise<void> {
    controller.pointerDown(from, PointerButton.Left, PLAIN);
    controller.pointerMove(to);
    await settle();
    controller.pointerUp(NOT_CANCELLED);
    await settle();
}

describe("the shared UI view controller", () => {
    test("a click picks the topmost node at the clicked screen unit, repeats cycle down the stack, Ctrl toggles and empty space clears", async () => {
        const {world, panel, first, second, workspace, controller, showFrame} = fixture();
        showFrame();
        await click(controller, {x: 45, y: 25});
        expect([lastOf(world, "pickUiNodes")?.x, lastOf(world, "pickUiNodes")?.y]).toEqual([4.5, 2.5]);
        expect(workspace.selection).toEqual([first]);
        await click(controller, {x: 45, y: 25});
        expect(workspace.selection).toEqual([panel]);
        await click(controller, px(9, 3), COMMAND);
        expect(workspace.selection).toEqual([panel, second]);
        await click(controller, px(39, 19));
        expect(workspace.selection).toEqual([]);
    });

    test("the selection shows its parent's content box and the gaps between its flow siblings, with eight handles on the primary", async () => {
        const {second, workspace, controller, showFrame} = fixture();
        workspace.select([second]);
        showFrame();
        const overlay = controller.overlay()!;
        expect(overlay.selected).toEqual([{entity: second, rect: box(80, 20, 40, 20), primary: true}]);
        expect(overlay.parent?.content).toEqual(box(30, 20, 160, 40));
        expect(overlay.parent?.gaps).toEqual([box(70, 20, 10, 40), box(120, 20, 10, 40)]);
        expect(overlay.handles.length).toBe(8);
        expect(overlay.own).toBeUndefined();
    });

    test("dragging a free node moves its UiOffset by whole units as one undo step", async () => {
        const {world, panel, workspace, controller, showFrame} = fixture();
        workspace.select([panel]);
        showFrame();
        await drag(controller, {x: 100, y: 50}, {x: 131, y: 72});
        expect([world.fieldOf(panel, "UiOffset", "x"), world.fieldOf(panel, "UiOffset", "y"), workspace.undo.undoLabel]).toEqual([5, 3, MOVE_LABEL]);
        await workspace.undoLast();
        expect([world.fieldOf(panel, "UiOffset", "x"), world.fieldOf(panel, "UiOffset", "y"), workspace.undo.canUndo]).toEqual([2, 1, false]);
    });

    test("an edge handle sets a fixed size, adding UiSize where the node has none, each drag one undo step", async () => {
        const {world, second, third, workspace, controller, showFrame} = fixture();
        workspace.select([second]);
        showFrame();
        await drag(controller, px(12, 3), {x: 141, y: 30});
        expect([world.fieldOf(second, "UiSize", "widthMode"), world.fieldOf(second, "UiSize", "width"), world.fieldOf(second, "UiSize", "heightMode")]).toEqual(["fixed", 6, "fit"]);
        expect(workspace.undo.undoLabel).toBe(RESIZE_LABEL);
        await workspace.undoLast();
        expect([world.fieldOf(second, "UiSize", "widthMode"), world.fieldOf(second, "UiSize", "width")]).toEqual(["fit", 1]);

        workspace.select([third]);
        showFrame();
        await drag(controller, px(17, 4), {x: 190, y: 50});
        expect([world.fieldOf(third, "UiSize", "widthMode"), world.fieldOf(third, "UiSize", "width"), world.fieldOf(third, "UiSize", "height")]).toEqual(["fixed", 6, 3]);
        await workspace.undoLast();
        expect(world.hasComponentOf(third, "UiSize")).toBe(false);
    });

    test("dragging a flow child shows where it would drop and reorders it among its siblings on release", async () => {
        const {world, panel, first, second, third, workspace, controller, showFrame} = fixture();
        workspace.select([first]);
        showFrame();
        controller.pointerDown({x: 40, y: 30}, PointerButton.Left, PLAIN);
        controller.pointerMove({x: 115, y: 30});
        expect(controller.overlay()?.dropIndicator).toEqual({from: {x: 125, y: 20}, to: {x: 125, y: 60}});
        controller.pointerUp(NOT_CANCELLED);
        await settle();
        expect(world.childrenOf(panel)).toEqual([second, first, third]);
        await workspace.undoLast();
        expect(world.childrenOf(panel)).toEqual([first, second, third]);
    });

    test("a right drag pans the screen and the wheel zooms about the pointer", () => {
        const {controller, showFrame} = fixture();
        showFrame();
        controller.pointerDown({x: 10, y: 10}, PointerButton.Right, PLAIN);
        controller.pointerMove({x: 30, y: 20});
        controller.pointerUp(NOT_CANCELLED);
        expect(controller.placement()).toEqual({left: 20, top: 10, width: 400, height: 200, zoom: 1});
        controller.wheel(1, {x: 220, y: 110});
        expect(controller.placement()).toEqual({left: 20 - 200, top: 10 - 100, width: 800, height: 400, zoom: ZOOM_FACTOR});
    });
});
