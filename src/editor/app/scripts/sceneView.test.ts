import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NO_MODIFIERS} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {NULL_ENTITY} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {Color, TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiEvents, UiFocus, UiRect, UiText, UiWorldView} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {editorSessionOf} from "../../model/editorSession";
import type {AssetPlacement} from "../../model/editorWorkspace";
import {assetDragPayload} from "../../model/projectDrops";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {FAKE_SCENE_VIEW, FakeSceneWorld} from "../../model/fakeSceneWorld";
import type {OthersSelection} from "../../model/othersSelections";
import {SCENE_OVERLAY_UNITS_PER_ROW} from "../../model/sceneViewArea";
import type {CollabMember} from "../../project/collabProtocol";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {SELECTION_COLOR} from "./sceneOverlayLines";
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
const SELECTION_NAME = "selectionName";
const BEN = memberNamed(2, "Ben", Color.hex("#f76b15"));
const CLEO = memberNamed(3, "Cleo", Color.hex("#30a46c"));
const NO_CAMERA_PROBLEM = "The scene has no camera to look through";

const worlds: SceneViewTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

function memberNamed(id: number, name: string, color: Color): CollabMember {
    return {id, name, color, role: "editor", presence: {activeScene: null, selection: [], unsavedFiles: []}};
}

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
        session.sceneViews.frameInfo.deliver(editorWorld.viewInfo([...workspace.selection, ...workspace.othersSelections.all.map(({entity}) => entity)]));
        await scene.settle();
    };
    const othersSelect = (all: readonly OthersSelection[]): void => void Object.defineProperty(workspace.othersSelections, "all", {value: all, configurable: true});
    return {scene, editorWorld, box, session, frames, workspace, showFrame, othersSelect};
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

    test("shows Restart, Pause and Step in its lower right corner while a selected emitter plays, and a click there leaves the selection alone", async () => {
        const {scene, editorWorld, box, workspace, showFrame} = await opened(), row = scene.entity("sceneViewEmitters");
        const shown = (): boolean => scene.world.entityManager.isEnabled(row);
        await showFrame();
        expect(shown()).toBe(false);
        workspace.select([box]);
        workspace.emitterPreview = editorWorld.emitterPreview = {emitters: 1, paused: false};
        await scene.settle();
        const view = scene.component(scene.view, UiRect), corner = scene.component(row, UiRect);
        expect([shown(), corner.x + corner.width, corner.y + corner.height]).toEqual([true, view.x + view.width, view.y + view.height]);
        const texts = [], textOf = (name: string): string => scene.component(scene.entity(name), UiText).text;
        for (const name of ["restartParticles", "pauseParticles", "stepParticles", "pauseParticles"]) {
            await scene.click(scene.entity(name));
            texts.push(textOf("pauseParticles"));
        }
        expect([texts, editorWorld.emitterActions]).toEqual([["Pause", "Play", "Play", "Pause"], ["restart", "pause", "step", "play"]]);
        expect(workspace.selection).toEqual([box]);
        workspace.emitterPreview = {emitters: 0, paused: false};
        await scene.settle();
        expect(shown()).toBe(false);
    });

    test("shows the tiles of the selected map while the Paint tool is on, and a click on one chooses it without painting behind it", async () => {
        const {scene, editorWorld, workspace, showFrame} = await opened(), palette = scene.entity("sceneViewTiles"), rows = ["##", "##"], {entity, map} = editorWorld.addTileMap("map", rows);
        const shown = (): boolean => scene.world.entityManager.isEnabled(palette), picture = {width: 1, height: 1, rgba: new Uint8Array([255, 0, 0, 255])};
        editorWorld.paletteTiles = [{letter: "#", name: "rock", picture}, {letter: "o", name: "crate", picture}];
        workspace.select([entity]);
        await showFrame();
        expect(shown()).toBe(false);
        workspace.setTool("paint");
        await showFrame();
        await scene.settle();
        const crate = scene.entityNamed("sceneViewTiles.[o]"), backgroundOf = (name: string) => scene.component(scene.entityNamed(name), UiBox).background;
        expect([shown(), workspace.tilePaint.letter, scene.component(scene.entity("tileName"), UiText).text]).toEqual([true, "#", "rock"]);
        await scene.click(crate);
        expect([workspace.tilePaint.letter, map.areas[0].rows, workspace.selection]).toEqual(["o", rows, [entity]]);
        expect(backgroundOf("sceneViewTiles.[o]")).not.toBe(backgroundOf("sceneViewTiles.[#]"));
        await scene.click(scene.entity("paintEraser"));
        expect(workspace.tilePaint.mode).toBe("eraser");
        await scene.click(crate);
        expect(workspace.tilePaint.mode).toBe("brush");
        workspace.select([]);
        await showFrame();
        expect(shown()).toBe(false);
    });

    test("outlines the tile under the pointer while the Paint tool is on", async () => {
        const {scene, editorWorld, workspace, showFrame} = await opened(), {entity} = editorWorld.addTileMap("map", ["##", "##"]), lines = (): number => scene.component(scene.view, UiLines).count;
        workspace.select([entity]);
        workspace.setTool("paint");
        await showFrame();
        const at = scene.screenPointOf({x: 40, y: 40}), before = lines();
        await scene.frame({type: "pointerMove", ...at, ...NO_MODIFIERS, buttons: 0} as unknown as InputEvent);
        expect(lines()).toBe(before + 4);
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

    test("the others' selections are outlined in their colours, each person is named once above, and nothing stays when they select nothing", async () => {
        const {scene, editorWorld, box, session, workspace, showFrame, othersSelect} = await opened();
        const lamp = editorWorld.addInspected("lamp", [{typeName: "LocalPosition", fields: {xyz: [8, 0, 0]}}]);
        await scene.settle();
        const colors = (): readonly TextColor[] => {
            const lines = scene.component(scene.view, UiLines);
            return [...new Set(lines.colors.slice(0, lines.count))] as TextColor[];
        };
        const names = () => scene.entitiesNamed(SELECTION_NAME).map(label => ({text: scene.component(label, UiText).text, background: scene.component(label, UiBox).background, x: scene.component(label, UiRect).x - scene.component(scene.view, UiRect).x}));
        await showFrame();
        expect([colors(), names()]).toEqual([[], []]);
        othersSelect([{entity: box, members: [BEN]}, {entity: lamp, members: [CLEO, BEN]}]);
        await showFrame();
        expect(colors()).toEqual([TextColor.packedRgb(BEN.color), TextColor.packedRgb(CLEO.color)]);
        const shown = names(), at = (text: string): number => shown.find(name => name.text === text)!.x;
        expect(shown.map(({text, background}) => [text, background])).toEqual([["Ben", TextColor.packedRgb(BEN.color)], ["Cleo", TextColor.packedRgb(CLEO.color)]]);
        expect(at("Cleo")).toBeGreaterThan(at("Ben"));
        workspace.select([box]);
        await showFrame();
        expect(colors().includes(TextColor.packedRgb(BEN.color))).toBe(true);
        expect(colors().includes(SELECTION_COLOR)).toBe(true);
        workspace.select([]);
        othersSelect([{entity: box, members: [{...BEN, color: CLEO.color}]}]);
        await showFrame();
        expect(names()[0].background).toBe(TextColor.packedRgb(CLEO.color));
        session.sceneViews.frameInfo.deliver(editorWorld.viewInfo());
        await scene.settle();
        expect(colors()).toEqual([]);
        othersSelect([{entity: lamp, members: [CLEO]}]);
        await showFrame();
        expect(scene.shownTexts().filter(text => text === BEN.name || text === CLEO.name)).toEqual([CLEO.name]);
        othersSelect([]);
        await showFrame();
        expect([colors(), names().map(({text}) => text).join("")]).toEqual([[], ""]);
    });

    test("a click on somebody's name goes through it to the scene", async () => {
        const {scene, editorWorld, box, workspace, showFrame, othersSelect} = await opened();
        othersSelect([{entity: box, members: [BEN]}]);
        await showFrame();
        await scene.settle();
        const label = scene.component(scene.entityNamed(SELECTION_NAME), UiRect), area = scene.bound!.area!;
        expect(label.width).toBe(` ${BEN.name} `.length);
        const onName = {x: label.x + label.width * HALF - area.left, y: (label.y + label.height * HALF - area.top) * SCENE_OVERLAY_UNITS_PER_ROW};
        editorWorld.hits = [box];
        await scene.drag(onName, onName);
        expect([workspace.selection, scene.world.resources.getOrCreate(UiFocus).focused]).toEqual([[box], scene.view]);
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
});
