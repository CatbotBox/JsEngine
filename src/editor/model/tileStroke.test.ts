import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import {PointerButton} from "../../engine/input/pointerButton";
import {MOST_TILES_GROWN_TO} from "../../engine/tileMaps/tilePainting";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {CollabRole} from "../project/collabProtocol";
import {editorSessionOf} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {memoryWorkspaceServices} from "./editorWorkspaceTestHarness";
import {FAKE_SCENE_VIEW, FAKE_SCREEN_HEIGHT, FAKE_SCREEN_WIDTH, FakeSceneWorld} from "./fakeSceneWorld";
import {GUEST_EDIT_REFUSED} from "./guestAccess";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {SceneFrameListeners} from "./sceneFrameListeners";
import {SCREEN_UNIT_GIZMO_METRICS} from "./sceneViewArea";
import {SceneViewController} from "./sceneViewController";
import type {SceneViewModifiers} from "./sceneViewGestures";
import {paintProblem, SELECT_TILE_MAP_REASON} from "./tilePaint";
import type {PaintMode} from "./tilePaint";
import {MAP_LIMIT_REACHED, NO_TILE_CHOSEN, STROKE_TOO_SCATTERED} from "./tileStroke";
import type {ScreenPoint} from "./viewProjection";

const FILES = {rootLabel: "fixture", list: () => Promise.resolve([])} as unknown as ProjectFileSystem;
const PLAIN: SceneViewModifiers = {command: false, shift: false, alt: false};
const ALT: SceneViewModifiers = {...PLAIN, alt: true};
const SCALE = {originLeftPx: 0, originTopPx: 0, pxPerUnitX: 1, pxPerUnitY: 2};
const NOT_CANCELLED = false;
const SETTLE_TURNS = 20;
const TILE_MIDDLE = 0.5;
const ROWS = ["####", "#..#", "#..#", "####"];
const PILLARS = Array.from({length: 272}, (_, row) => (row % 4 === 0 ? ".." : ".#").repeat(1024));
const TILES = [{letter: "#", name: "rock"}, {letter: "o", name: "crate"}];

const cleanups: (() => void)[] = [];

afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
});

async function settle(): Promise<void> {
    for (let turn = 0; turn < SETTLE_TURNS; turn++) await nextTask();
}

function overTile(column: number, row: number): ScreenPoint {
    return {x: column + TILE_MIDDLE + FAKE_SCREEN_WIDTH / 2, y: row + TILE_MIDDLE + FAKE_SCREEN_HEIGHT};
}

async function painting(mode: PaintMode, role: CollabRole = CollabRole.Editor, tiles = TILES) {
    const world = new FakeSceneWorld(), {entity, map} = world.addTileMap("map", ROWS), frames = new SceneFrameListeners();
    world.paletteTiles = tiles;
    const workspace = new EditorWorkspace(editorSessionOf({client: world.client, events: {onEvent: () => () => undefined}}, {files: FILES, project: {name: "Tiles", startScene: null}}, {sceneFrames: frames, role}), memoryWorkspaceServices());
    const controller = new SceneViewController(workspace, {view: FAKE_SCENE_VIEW, metrics: SCREEN_UNIT_GIZMO_METRICS, storage: new MemoryEditorStorage(), overlayScale: () => SCALE, nowMs: () => 0});
    cleanups.push(() => {
        controller.dispose();
        workspace.stop();
    });
    workspace.select([entity]);
    workspace.refresh.start();
    workspace.setTool("paint");
    frames.deliver(world.viewInfo([entity]));
    await settle();
    workspace.tilePaint.setMode(mode);
    const drag = async (...places: readonly (readonly [number, number])[]): Promise<void> => {
        places.forEach(([column, row], index) => index === 0 ? controller.pointerDown(overTile(column, row), PointerButton.Left, PLAIN) : controller.pointerMove(overTile(column, row), PLAIN));
        controller.pointerUp(NOT_CANCELLED);
        await settle();
    };
    return {world, entity, map, workspace, controller, drag};
}

describe("the Paint tool", () => {
    test("needs a tile map to be selected, and shows its tiles with the first one chosen", async () => {
        const {workspace} = await painting("brush");
        expect([paintProblem(workspace), workspace.tilePaint.tiles, workspace.tilePaint.letter]).toEqual([undefined, TILES, "#"]);
        workspace.select([]);
        await settle();
        expect(paintProblem(workspace)).toBe(SELECT_TILE_MAP_REASON);
    });

    test("a fast brush stroke leaves no gaps and is one step", async () => {
        const {map, workspace, drag} = await painting("brush");
        workspace.tilePaint.choose("o");
        await drag([0, 0], [3, 3], [3, 0]);
        expect([map.rows, workspace.undo.depth, workspace.undo.undoLabel]).toEqual([["o##o", "#o.o", "#.oo", "###o"], 1, "Paint Tiles"]);
        await drag([0, 1]);
        expect(workspace.undo.depth).toBe(2);
        await workspace.undoLast();
        await workspace.undoLast();
        expect(map.rows).toEqual(ROWS);
    });

    test("the eraser takes tiles away and never enlarges the map, and choosing a tile goes back to the brush", async () => {
        const {map, workspace, drag} = await painting("eraser");
        await drag([-3, 0], [9, 0]);
        expect([map.rows, map.firstColumn]).toEqual([["....", "#..#", "#..#", "####"], 0]);
        workspace.tilePaint.choose("o");
        expect(workspace.tilePaint.mode).toBe("brush");
    });

    test("a rectangle is outlined while it is dragged and painted when it is let go, past the edge too", async () => {
        const {map, controller, workspace} = await painting("rectangle");
        workspace.tilePaint.choose("o");
        controller.pointerDown(overTile(4, 1), PointerButton.Left, PLAIN);
        controller.pointerMove(overTile(2, 0), PLAIN);
        await settle();
        const outlined = controller.overlay()?.outlinedTiles;
        expect([map.rows, outlined?.corner, outlined?.opposite]).toEqual([ROWS, {column: 4, row: 1}, {column: 2, row: 0}]);
        controller.pointerUp(NOT_CANCELLED);
        await settle();
        expect(map.rows).toEqual(["##ooo", "#.ooo", "#..#.", "####."]);
    });

    test("filling replaces the connected tiles in one step and does nothing outside the map", async () => {
        const {map, workspace, drag} = await painting("fill");
        workspace.tilePaint.choose("o");
        await drag([1, 1]);
        await drag([7, 7]);
        expect([map.rows, workspace.undo.depth]).toEqual([["####", "#oo#", "#oo#", "####"], 1]);
    });

    test("Alt+click picks up the tile under the pointer, and an empty place leaves the choice as it is", async () => {
        const {map, workspace, controller} = await painting("brush");
        workspace.tilePaint.choose("o");
        for (const [column, row, letter] of [[1, 1, "o"], [0, 0, "#"]] as const) {
            controller.pointerDown(overTile(column, row), PointerButton.Left, ALT);
            controller.pointerUp(NOT_CANCELLED);
            await settle();
            expect(workspace.tilePaint.letter).toBe(letter);
        }
        expect(map.rows).toEqual(ROWS);
    });

    test("tells once per stroke that a map may not grow further", async () => {
        const {map, workspace, drag} = await painting("brush");
        await drag([0, 0], [MOST_TILES_GROWN_TO, 0]);
        expect([map.columns, workspace.consoleLog.entries.filter(({text}) => text === MAP_LIMIT_REACHED).length]).toEqual([4, 1]);
    });

    test("a guest and an empty tile set get told why nothing is painted", async () => {
        const guest = await painting("brush", CollabRole.Guest);
        await guest.drag([1, 1]);
        expect([guest.map.rows, guest.workspace.status.text]).toEqual([ROWS, GUEST_EDIT_REFUSED]);
        const empty = await painting("brush", CollabRole.Editor, []);
        await empty.drag([1, 1]);
        expect([empty.map.rows, empty.workspace.status.text]).toEqual([ROWS, NO_TILE_CHOSEN]);
    });

    test("a fill of very many pieces is painted", async () => {
        const {map, workspace, drag} = await painting("fill");
        map.rows = PILLARS;
        workspace.tilePaint.choose("o");
        await drag([0, 0]);
        expect([map.rows[1].startsWith("o#o#"), map.rows.at(-1)!.endsWith("o#"), workspace.undo.depth]).toEqual([true, true, 1]);
    });

    test("a stroke that would change too many separate pieces changes nothing and says why", async () => {
        const {map, workspace, drag} = await painting("rectangle"), rows = Array.from({length: 1024}, () => ".#".repeat(512));
        map.rows = rows;
        workspace.tilePaint.choose("o");
        await drag([0, 0], [1023, 1023]);
        expect([map.rows.join() === rows.join(), workspace.status.text, workspace.undo.depth]).toEqual([true, STROKE_TOO_SCATTERED, 0]);
    });

    test("a fill whose request fails after the button is up ends its stroke, so that the next one is a step of its own", async () => {
        const {world, workspace, controller, drag} = await painting("fill"), ended: string[] = [], endGesture = workspace.endGesture.bind(workspace);
        workspace.endGesture = key => {
            ended.push(key);
            endGesture(key);
        };
        world.failsToConnectTiles = true;
        controller.pointerDown(overTile(1, 1), PointerButton.Left, PLAIN);
        controller.pointerUp(NOT_CANCELLED);
        expect(ended.length).toBe(0);
        await settle();
        expect(ended.length).toBe(1);
        world.failsToConnectTiles = false;
        await drag([1, 1]);
        expect([ended.length, workspace.undo.depth]).toEqual([2, 1]);
    });
});
