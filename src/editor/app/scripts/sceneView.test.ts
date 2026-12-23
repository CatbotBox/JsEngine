import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {NULL_ENTITY} from "@jsengine/engine/core";
import {UiEvents, UiFocus, UiRect, UiText, UiWorldView} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {editorSessionOf} from "../../model/editorSession";
import type {AssetPlacement} from "../../model/editorWorkspace";
import {assetDragPayload} from "../../model/projectDrops";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {FAKE_SCENE_VIEW, FakeSceneWorld} from "../../model/fakeSceneWorld";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {EditorAppSceneDrops} from "./sceneViewDrops";
import {SCENE_SCREEN_HEIGHT, SCENE_SCREEN_WIDTH, SceneViewTestWorld} from "./sceneViewTestHarness";

const PROJECT = {name: "Scene fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const PROJECT_PIXEL_SCALE = 3;
const PIXELS_PER_SCREEN_UNIT_X = 8, PIXELS_PER_SCREEN_UNIT_Y = 16;
const ARROW_GRAB = {x: 15, y: 10};
const CTRL = {...NO_MODIFIERS, ctrl: true};
const PREFAB = "prefabs/box.prefab.json";
const SCRIPT = "scripts/game.ts";
const NO_CAMERA_PROBLEM = "The scene has no camera to look through";

const worlds: SceneViewTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

async function opened(viewProblemOrNone?: string) {
    const scene = new SceneViewTestWorld(new MemoryPlatform());
    worlds.push(scene);
    const editorWorld = new FakeSceneWorld();
    editorWorld.viewProblemOrNone = viewProblemOrNone;
    const box = editorWorld.addInspected("box", [{typeName: "LocalPosition", fields: {xyz: [0, 0, 0]}}]);
    const session = new FakeProjectWorldSession("pixels");
    session.editorSession = editorSessionOf({client: editorWorld.client, events: scene.project.workspaceHost.events}, {files: FILES, project: PROJECT}, {sceneFrames: session.sceneViews.frameInfo});
    scene.project.session = session;
    scene.project.worldChanged("started");
    await scene.settle();
    const frames = session.sceneViews.framesOf(FAKE_SCENE_VIEW)!;
    frames.receive({frame: {}, screenUnit: {x: PIXELS_PER_SCREEN_UNIT_X, y: PIXELS_PER_SCREEN_UNIT_Y}, release: () => undefined});
    frames.show(SCENE_SCREEN_WIDTH * PIXELS_PER_SCREEN_UNIT_X, SCENE_SCREEN_HEIGHT * PIXELS_PER_SCREEN_UNIT_Y);
    await scene.settle();
    const workspace = scene.project.workspace!;
    const showFrame = async (): Promise<void> => {
        session.sceneViews.frameInfo.deliver(editorWorld.viewInfo(workspace.selection));
        await scene.settle();
    };
    return {scene, editorWorld, box, session, frames, workspace, showFrame};
}

describe("the editor app's Scene view", () => {
    test("shows the project's Scene view frames and lays out its area over them", async () => {
        const {scene, frames} = await opened();
        expect(scene.component(scene.view, UiWorldView).source).toBe(frames);
        expect(scene.bound?.area).not.toBeUndefined();
        expect(scene.bound?.controller.active).toBe(true);
    });

    test("says at its bottom edge why it can't show the scene, until a frame arrives", async () => {
        const {scene, showFrame} = await opened(NO_CAMERA_PROBLEM);
        const shown = (): boolean => scene.world.entityManager.isEnabled(scene.problem);
        const view = scene.component(scene.view, UiRect), problem = scene.component(scene.problem, UiRect);
        expect([shown(), scene.component(scene.problem, UiText).text]).toEqual([true, NO_CAMERA_PROBLEM]);
        expect([problem.x, problem.y + problem.height]).toEqual([view.x, view.y + view.height]);
        await showFrame();
        expect(shown()).toBe(false);
    });

    test("draws at the project's pixel scale", async () => {
        const {scene, session} = await opened();
        session.pixelScale = PROJECT_PIXEL_SCALE;
        await scene.settle();
        expect(scene.component(scene.view, UiWorldView).pixelScale).toBe(PROJECT_PIXEL_SCALE);
    });

    test("a click picks the entity under the pointer and focuses the view; a click on nothing clears", async () => {
        const {scene, editorWorld, box, workspace, showFrame} = await opened();
        await showFrame();
        editorWorld.hits = [box];
        await scene.drag({x: 25, y: 6}, {x: 25, y: 6});
        expect(workspace.selection).toEqual([box]);
        expect(scene.world.resources.getOrCreate(UiFocus).focused).toBe(scene.view);
        const pick = editorWorld.requests.filter(request => request.op === "pickEntities").at(-1);
        expect(pick).toEqual({op: "pickEntities", x: 25, y: 3, view: FAKE_SCENE_VIEW});
        editorWorld.hits = [];
        await scene.drag({x: 30, y: 30}, {x: 30, y: 30});
        expect(workspace.selection).toEqual([]);
    });

    test("dragging the move arrow through the panel's input moves the selection, draws the gizmo, and undoes in one step", async () => {
        const {scene, editorWorld, box, workspace, showFrame} = await opened();
        workspace.select([box]);
        await showFrame();
        expect(scene.component(scene.view, UiLines).count).toBeGreaterThan(0);
        await scene.drag(ARROW_GRAB, {x: ARROW_GRAB.x + 2.6, y: ARROW_GRAB.y}, CTRL);
        await scene.settle();
        expect([editorWorld.fieldOf(box, "LocalPosition", "xyz"), workspace.undo.undoLabel]).toEqual([[3, 0, 0], "Move"]);
        await workspace.undoLast();
        expect([editorWorld.fieldOf(box, "LocalPosition", "xyz"), workspace.undo.canUndo]).toEqual([[0, 0, 0], false]);
    });

    test("a prefab dropped from the Project panel is instantiated on the view plane under the pointer; a script is refused", async () => {
        const {scene, workspace, showFrame} = await opened();
        await showFrame();
        const placements: AssetPlacement[] = [];
        workspace.instantiateAsset = (_path: string, placement: AssetPlacement) => {
            placements.push(placement);
            return Promise.resolve();
        };
        const drops = new EditorAppSceneDrops(scene.world, () => scene.project);
        workspace.drag = assetDragPayload([SCRIPT], SCRIPT, "code");
        expect(drops.acceptsDrop(scene.view)).toBe(false);
        workspace.drag = assetDragPayload([PREFAB], PREFAB, "prefab");
        expect(drops.acceptsDrop(scene.view)).toBe(true);
        scene.world.resources.getOrCreate(UiEvents).emit("drop", scene.view, NULL_ENTITY, 0, 0);
        drops.deliver(scene.screenPointOf({x: 24, y: 20}));
        expect([placements.map(placement => placement.position), workspace.drag]).toEqual([[[4, 0, 0]], undefined]);
    });

    test("a right drag pans the editor camera", async () => {
        const {scene, editorWorld, showFrame} = await opened();
        await showFrame();
        await scene.drag({x: 10, y: 10}, {x: 14, y: 10}, NO_MODIFIERS, PointerButton.Right);
        const camera = editorWorld.requests.filter(request => request.op === "setEditorCamera").at(-1);
        expect(camera?.op === "setEditorCamera" ? camera.position : undefined).toEqual([-4, 0, 0]);
    });
});
