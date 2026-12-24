import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import {PointerButton} from "../../engine/input/pointerButton";
import type {EditorRequest} from "../editorProtocol";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {editorSessionOf} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import type {AssetPlacement} from "./editorWorkspace";
import {memoryWorkspaceServices} from "./editorWorkspaceTestHarness";
import {FAKE_SCENE_VIEW, FakeSceneWorld} from "./fakeSceneWorld";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {SceneFrameListeners} from "./sceneFrameListeners";
import {SCREEN_UNIT_GIZMO_METRICS} from "./sceneViewArea";
import {SceneViewController} from "./sceneViewController";
import type {SceneViewModifiers} from "./sceneViewGestures";

const PROJECT = {name: "Scene fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const NO_EVENTS = {onEvent: () => () => undefined};
const ISO_SCALE = {originLeftPx: 0, originTopPx: 0, pxPerUnitX: 1, pxPerUnitY: 2};
const PLAIN: SceneViewModifiers = {command: false, shift: false, alt: false};
const COMMAND: SceneViewModifiers = {...PLAIN, command: true};
const SHIFT: SceneViewModifiers = {...PLAIN, shift: true};
const NOT_CANCELLED = false;
const SETTLE_TURNS = 10;
const CLOSE_DIGITS = 6;
const ARROW_GRAB = {x: 15, y: 10};
const DROPPED_ASSET = "prefabs/box.prefab.json";

const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
});

async function settle(): Promise<void> {
    for (let turn = 0; turn < SETTLE_TURNS; turn++) await nextTask();
}

function fixture() {
    const world = new FakeSceneWorld();
    const box = world.addInspected("box", [{typeName: "LocalPosition", fields: {xyz: [0, 0, 0]}}]);
    const other = world.addInspected("other", [{typeName: "LocalPosition", fields: {xyz: [4, 0, 0]}}]);
    const frames = new SceneFrameListeners();
    const workspace = new EditorWorkspace(editorSessionOf({client: world.client, events: NO_EVENTS}, {files: FILES, project: PROJECT}, {sceneFrames: frames}), memoryWorkspaceServices());
    const controller = new SceneViewController(workspace, {view: FAKE_SCENE_VIEW, metrics: SCREEN_UNIT_GIZMO_METRICS, storage: new MemoryEditorStorage(), overlayScale: () => ISO_SCALE, nowMs: () => 0});
    cleanups.push(() => {
        controller.dispose();
        workspace.stop();
    });
    const showFrame = (): void => frames.deliver(world.viewInfo(workspace.selection));
    return {world, box, other, workspace, controller, showFrame};
}

function lastOf<O extends EditorRequest["op"]>(world: FakeSceneWorld, op: O): Extract<EditorRequest, {readonly op: O}> | undefined {
    return world.requests.filter((request): request is Extract<EditorRequest, {readonly op: O}> => request.op === op).at(-1);
}

async function click(controller: SceneViewController, point: {x: number, y: number}, modifiers: SceneViewModifiers = PLAIN): Promise<void> {
    controller.pointerDown(point, PointerButton.Left, modifiers);
    controller.pointerUp(NOT_CANCELLED);
    await settle();
}

describe("the shared Scene view controller", () => {
    test("a click picks at the clicked screen unit, Ctrl toggles, Shift adds and a click on nothing clears", async () => {
        const {world, box, other, workspace, controller, showFrame} = fixture();
        showFrame();
        world.hits = [other];
        await click(controller, {x: 25, y: 6});
        const pick = lastOf(world, "pickEntities");
        expect([pick?.x, pick?.y, pick?.view]).toEqual([25, 3, FAKE_SCENE_VIEW]);
        expect(workspace.selection).toEqual([other]);
        world.hits = [box];
        await click(controller, {x: 2, y: 2}, COMMAND);
        expect(workspace.selection).toEqual([other, box]);
        world.hits = [other];
        await click(controller, {x: 30, y: 2}, SHIFT);
        expect(workspace.selection).toEqual([box, other]);
        world.hits = [];
        await click(controller, {x: 30, y: 30});
        expect(workspace.selection).toEqual([]);
    });

    test("dragging the X arrow moves the selection live as one undo step, Ctrl snapping it to the move step", async () => {
        const {world, box, workspace, controller, showFrame} = fixture();
        workspace.select([box]);
        showFrame();
        expect(controller.overlay()?.handles.map(handle => handle.kind)).toEqual(["moveAxis", "moveAxis"]);
        controller.pointerMove(ARROW_GRAB, PLAIN);
        expect(controller.overlay()?.highlighted?.kind).toBe("moveAxis");
        controller.pointerDown(ARROW_GRAB, PointerButton.Left, PLAIN);
        controller.pointerMove({x: ARROW_GRAB.x + 1.5, y: ARROW_GRAB.y}, PLAIN);
        await settle();
        expect((world.fieldOf(box, "LocalPosition", "xyz") as number[])[0]).toBeCloseTo(1.5, CLOSE_DIGITS);
        controller.pointerMove({x: ARROW_GRAB.x + 2.6, y: ARROW_GRAB.y + 1}, COMMAND);
        controller.pointerUp(NOT_CANCELLED);
        await settle();
        expect([world.fieldOf(box, "LocalPosition", "xyz"), workspace.undo.undoLabel]).toEqual([[3, 0, 0], "Move"]);
        await workspace.undoLast();
        expect([world.fieldOf(box, "LocalPosition", "xyz"), workspace.undo.canUndo]).toEqual([[0, 0, 0], false]);
    });

    test("a world that draws no frames is asked for the selection's bounds and for those of the others' selections, while framing looks at the own selection only", async () => {
        const {world, box, other, workspace, controller} = fixture();
        Object.defineProperty(workspace.othersSelections, "entities", {value: [other]});
        workspace.select([box]);
        controller.tick(0);
        await settle();
        expect(lastOf(world, "getViewInfo")?.entities).toEqual([box, other]);
        await controller.focusSelection();
        expect(lastOf(world, "getViewInfo")?.entities).toEqual([box]);
    });

    test("a right drag pans the 2D camera and sends it to the world; the wheel only dollies a 3D camera", async () => {
        const {world, controller, showFrame} = fixture();
        showFrame();
        controller.pointerDown({x: 10, y: 10}, PointerButton.Right, PLAIN);
        controller.pointerMove({x: 14, y: 10}, PLAIN);
        controller.pointerUp(NOT_CANCELLED);
        await settle();
        expect(lastOf(world, "setEditorCamera")?.position).toEqual([-4, 0, 0]);
        const sent = world.requests.length;
        controller.wheel(1);
        await settle();
        expect(world.requests.length).toBe(sent);
    });

    test("an asset dropped on the view is instantiated on the view plane under the pointer", async () => {
        const {workspace, controller, showFrame} = fixture();
        showFrame();
        const placements: AssetPlacement[] = [];
        workspace.instantiateAsset = (_path: string, placement: AssetPlacement) => {
            placements.push(placement);
            return Promise.resolve();
        };
        expect(controller.accepts(DROPPED_ASSET)).toBe(true);
        expect(controller.accepts("scripts/game.ts")).toBe(false);
        await controller.dropAsset(DROPPED_ASSET, {x: 24, y: 20});
        expect(placements.map(placement => placement.position)).toEqual([[4, 0, 0]]);
    });
});
