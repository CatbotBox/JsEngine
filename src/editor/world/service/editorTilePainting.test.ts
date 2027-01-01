import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {Random} from "../../../engine/math/random";
import {encodePpm} from "../../../engine/assets/image/ppm";
import {createSystems} from "../../../engine/core";
import type {Entity} from "../../../engine/core";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {Camera} from "../../../engine/rendering/camera";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {SpriteCrowd} from "../../../engine/rendering/2d/spriteCrowd";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH, WorldViewRect, worldViewRectInto} from "../../../engine/rendering/screenUnits";
import {TILE_MAP_SYSTEMS, TileMap} from "../../../engine/tileMaps";
import type {TileArea} from "../../../engine/tileMaps";
import {tileRows} from "../../../engine/testing/tileRows";
import type {TileRun} from "../../../engine/tileMaps";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {CollabSession, LEFT_SESSION, LOST_SESSION} from "../../model/collabSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {GUEST_EDIT_REFUSED} from "../../model/guestAccess";
import {MOST_RUNS_PER_OPERATION, MOST_RUNS_PER_STROKE} from "../../model/tilePieces";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {RecordingEditorPrompts} from "../../model/editorWorkspaceTestHarness";
import {askAndCreateTileSet, NO_TILE_SET_TEXT, TILE_SIZE_PROBLEM} from "../../model/tileMapCreation";
import {CollabRole} from "../../project/collabProtocol";
import {CollabRoom, GUEST_EDITS_REFUSED} from "../../project/collabRoom";
import {CollabTestLink, TEST_SESSION_URL} from "../../project/collabTestLink";
import {FIRST_SCENE_VIEW} from "../../project/dockPanelIds";
import {ask, byName, disposeEditorWorlds, editorWorld, framesPass, LEVEL_PATH, savedSceneText, sleep, SPRITE_PATH, waitUntil, workspaceOver} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const TILE_SET_PATH = "assets/tiles.asset.json";
const MAP = "Map";
const MAP_X = 10, MAP_Y = 20;
const ROWS = ["##..", "#.?.", "...."];
const TILE_SET_TEXT = JSON.stringify({
    format: "jsengine-asset", version: 1, type: "TileSet",
    fields: {image: {path: SPRITE_PATH}, tileWidthPx: 1, tileHeightPx: 1, tiles: [{letter: "#", name: "rock"}, {letter: "o", name: "crate"}]},
});
const SCREEN_ROWS = 40, SCREEN_COLUMNS = SCREEN_ROWS / SCREEN_UNIT_HEIGHT_PER_WIDTH;
const QUIET_ROUNDS = 4;
const PILLARS = Array.from({length: 272}, (_, row) => (row % 4 === 0 ? "xx" : "x#").repeat(1024));
const FEWEST_PIECES = 200_000, HALF_THE_PIECES = 100_000, LARGE_TEST_MS = 30_000;
const LETTERS = ["#", "o", "."];
const SEEDS = 5, TURNS = 10;

interface Painter {
    readonly harnessed: Harnessed;
    readonly workspace: EditorWorkspace;
    readonly session: CollabSession;
    readonly link: CollabTestLink;
}

interface SharedMap {
    readonly room: CollabRoom;
    readonly files: MemoryProjectTree;
}

afterEach(disposeEditorWorlds);

function levelText(rows: readonly string[] = ROWS): string {
    return savedSceneText({name: MAP, components: {LocalPosition: {xyz: [MAP_X, MAP_Y, 0]}, LocalToWorld: {}, TileMap: {tileSet: {path: TILE_SET_PATH}, areas: [{column: 0, row: 0, rows: [...rows]}]}}});
}

function sharedMap(): SharedMap {
    const files = new MemoryProjectTree();
    files.put(PROJECT_MANIFEST_FILE, JSON.stringify({name: "Game", startScene: LEVEL_PATH}));
    files.put(TILE_SET_PATH, TILE_SET_TEXT);
    files.put(LEVEL_PATH, levelText());
    return {files, room: new CollabRoom()};
}

interface PainterOptions {
    readonly role?: CollabRole;
    readonly grantedRole?: CollabRole;
    readonly prompts?: RecordingEditorPrompts;
}

async function opened({files, room}: SharedMap, name: string, {role = CollabRole.Editor, grantedRole = role, prompts = new RecordingEditorPrompts()}: PainterOptions = {}): Promise<Painter> {
    const harnessed = editorWorld(world => {
        createSystems(world, TILE_MAP_SYSTEMS);
        world.entityManager.createEntity("Camera", [new Camera(), new LocalPosition(MAP_X, MAP_Y, 0), new LocalToWorld(), Object.assign(new ScreenSize(), {x: SCREEN_COLUMNS, y: SCREEN_ROWS})]);
    }, {
        gameplaySystems: TILE_MAP_SYSTEMS, files: {[TILE_SET_PATH]: TILE_SET_TEXT}, readProjectText: path => files.readText(path),
    });
    const link = new CollabTestLink(room, {role: grantedRole});
    let session: CollabSession | undefined;
    const workspace = workspaceOver(harnessed, {files, startScene: LEVEL_PATH, prompts}, {
        role, collaboration: {attach: owner => session = new CollabSession(owner, {transport: link, url: () => TEST_SESSION_URL, name})},
    });
    await session!.whenConnected();
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    return {harnessed, workspace, session: session!, link};
}

async function mapOf({harnessed}: Painter): Promise<Entity> {
    return byName((await ask(harnessed, {op: "listEntities"})).entities, MAP)!.entity;
}

async function savedMap(painter: Painter): Promise<Record<string, unknown>> {
    return (await ask(painter.harnessed, {op: "getEntity", entity: await mapOf(painter)})).components.find(({typeName}) => typeName === "TileMap")!.fields;
}

async function tilesOf(painter: Painter, columns = ROWS[0].length, rows = ROWS.length, firstColumn = 0, firstRow = 0): Promise<readonly string[]> {
    const map = Object.assign(new TileMap(), {areas: (await savedMap(painter)).areas as TileArea[]});
    return tileRows(map, columns, rows, firstColumn, firstRow);
}

async function paint(painter: Painter, runs: readonly TileRun[], stroke?: string): Promise<void> {
    await painter.workspace.paintTiles({entity: await mapOf(painter), runs}, "Paint Tiles", stroke);
}

async function quiet(...painters: readonly Painter[]): Promise<void> {
    for (let rounds = 0; rounds < QUIET_ROUNDS;) {
        await sleep(1);
        for (const {workspace} of painters) await workspace.run(async () => undefined);
        rounds = painters.every(({session}) => session.idle) ? rounds + 1 : 0;
    }
}

describe("a tile map while editing", () => {
    test("is drawn before Play, can be clicked on its tiles and is outlined whole", async () => {
        const painter = await opened(sharedMap(), "Ada"), {harnessed} = painter, map = await mapOf(painter), drawn: (readonly number[])[] = [];
        await framesPass(harnessed);
        const view = worldViewRectInto(new WorldViewRect(), MAP_X, MAP_Y, SCREEN_COLUMNS, SCREEN_ROWS);
        harnessed.world.resources.tryGet(SpriteCrowd)?.paintInto({drawObject: (_, x, y) => drawn.push([x + view.xMin, y + view.yMin])}, view);
        expect(drawn).toEqual([[MAP_X, MAP_Y]]);
        const info = await ask(harnessed, {op: "getViewInfo", view: FIRST_SCENE_VIEW, entities: [map]});
        expect([info.bounds[0].min, info.bounds[0].max]).toEqual([[MAP_X, MAP_Y, 0], [MAP_X + 3, MAP_Y + 2, 0]]);
        expect(info.tileMaps).toEqual([{entity: map, left: MAP_X, top: MAP_Y, tileWidth: 1, tileHeight: 1, look: 1}]);
        const pickedAt = async (column: number, row: number): Promise<readonly Entity[]> => (await ask(harnessed, {op: "pickEntities", view: FIRST_SCENE_VIEW, x: (column + 0.5 + MAP_X - view.xMin), y: (row + 0.5 + MAP_Y - view.yMin) / SCREEN_UNIT_HEIGHT_PER_WIDTH})).entities;
        expect([await pickedAt(0, 0), await pickedAt(3, 0), await pickedAt(0, 2)]).toEqual([[map], [], []]);
    });

    test("tells its palette with a picture of each tile", async () => {
        const painter = await opened(sharedMap(), "Ada"), {tiles} = await ask(painter.harnessed, {op: "getTilePalette", entity: await mapOf(painter)});
        expect(tiles.map(({letter, name, picture}) => [letter, name, picture?.width, picture?.rgba.length])).toEqual([["#", "rock", 1, 4], ["o", "crate", 1, 4]]);
    });
});

describe("painting tiles", () => {
    test("a stroke is one step to undo and redo, with unknown letters", async () => {
        const painter = await opened(sharedMap(), "Ada"), {workspace} = painter;
        await paint(painter, [{column: 2, row: 1, length: 1, letter: "o"}], "stroke");
        await paint(painter, [{column: -1, row: 1, length: 3, letter: "o"}], "stroke");
        workspace.endGesture("stroke");
        const painted = [".##..", "oooo.", "....."];
        expect([await tilesOf(painter, 5, 3, -1), workspace.undo.depth]).toEqual([painted, 1]);
        await workspace.undoLast();
        expect([await tilesOf(painter), await tilesOf(painter, 5, 3, -1)]).toEqual([ROWS, ROWS.map(row => `.${row}`)]);
        await workspace.redoLast();
        expect(await tilesOf(painter, 5, 3, -1)).toEqual(painted);
    });

    test("a stroke that changes nothing makes no step and is not shared", async () => {
        const shared = sharedMap(), painter = await opened(shared, "Ada");
        await paint(painter, [{column: 0, row: 0, length: 2, letter: "#"}, {column: 9, row: 9, length: 2, letter: "."}]);
        expect([painter.workspace.undo.canUndo, shared.room.loggedOperationCount(LEVEL_PATH)]).toEqual([false, 0]);
    });

    test("a guest's painting is refused in the window, and by the room when the window lets it through", async () => {
        const shared = sharedMap(), ada = await opened(shared, "Ada"), guest = await opened(shared, "Gil", {role: CollabRole.Guest}), run = {column: 0, row: 0, length: 1, letter: "o"};
        await paint(guest, [run]);
        expect([await tilesOf(guest), guest.workspace.status.text]).toEqual([ROWS, GUEST_EDIT_REFUSED]);
        const sly = await opened(shared, "Sly", {grantedRole: CollabRole.Guest});
        await paint(sly, [run]);
        await quiet(ada, guest);
        expect([await tilesOf(ada), await tilesOf(guest), shared.room.loggedOperationCount(LEVEL_PATH)]).toEqual([ROWS, ROWS, 0]);
        expect(sly.workspace.consoleLog.entries.some(({text}) => text.includes(GUEST_EDITS_REFUSED))).toBe(true);
    });
});

describe("two people painting one map", () => {
    test("both keep their tiles, and undo takes back only what nobody has painted over since", async () => {
        const shared = sharedMap(), ada = await opened(shared, "Ada"), ben = await opened(shared, "Ben");
        await paint(ada, [{column: 0, row: 2, length: 6, letter: "#"}]);
        await quiet(ada, ben);
        await paint(ben, [{column: 1, row: 2, length: 1, letter: "o"}, {column: 4, row: 2, length: 1, letter: "o"}]);
        await quiet(ada, ben);
        expect(await tilesOf(ada, 6)).toEqual(["##....", "#.?...", "#o##o#"]);
        await ada.workspace.undoLast();
        await quiet(ada, ben);
        expect([await tilesOf(ada, 5), await tilesOf(ben, 5)]).toEqual([["##...", "#.?..", ".o..o"], ["##...", "#.?..", ".o..o"]]);
    });

    test("whoever joins later gets every unsaved tile", async () => {
        const shared = sharedMap(), ada = await opened(shared, "Ada");
        await paint(ada, [{column: -2, row: -1, length: 1, letter: "o"}]);
        const ben = await opened(shared, "Ben");
        await quiet(ada, ben);
        expect(await savedMap(ben)).toEqual(await savedMap(ada));
    });

    test("a fill of very many pieces reaches the others and whoever joins later in messages of bounded size, is one step to undo, and is taken back whole when it is too scattered", async () => {
        const shared = sharedMap(), ada = await opened(shared, "Ada"), ben = await opened(shared, "Ben"), entity = await mapOf(ada);
        await ada.workspace.setFields([{entity, typeName: "TileMap", key: "areas", before: [], after: [{column: 0, row: 0, rows: PILLARS}], entityShape: false}], "Edit rows");
        await quiet(ada, ben);
        const fill = async (mostReplaced: number) => {
            const {spans} = await ada.workspace.request({op: "getConnectedTiles", entity, column: 0, row: 0});
            return {pieces: spans.length, painted: await ada.workspace.paintTiles({entity, runs: spans.map(span => ({...span, letter: "o"})), mostReplaced}, "Fill Tiles")};
        };
        const logged = shared.room.loggedOperationCount(LEVEL_PATH), refused = await fill(HALF_THE_PIECES);
        await quiet(ada, ben);
        expect([refused.painted?.isRefused, shared.room.loggedOperationCount(LEVEL_PATH) - logged, ada.workspace.undo.undoLabel]).toEqual([true, 0, "Edit rows"]);
        expect(await tilesOf(ada, 2048, 272)).toEqual(PILLARS);
        const {pieces, painted} = await fill(MOST_RUNS_PER_STROKE), filled = PILLARS.map(row => row.replaceAll("x", "o"));
        expect([pieces >= FEWEST_PIECES, painted?.replaced.length]).toEqual([true, pieces]);
        const late = await opened(shared, "Cleo");
        await quiet(ada, ben, late);
        for (const painter of [ada, ben, late]) expect((await tilesOf(painter, 2048, 272)).join() === filled.join()).toBe(true);
        expect(shared.room.loggedOperationCount(LEVEL_PATH) - logged).toBe(Math.ceil(pieces / MOST_RUNS_PER_OPERATION));
        await ada.workspace.undoLast();
        await quiet(ada, ben, late);
        for (const painter of [ada, ben, late]) expect((await tilesOf(painter, 2048, 272)).join() === PILLARS.join()).toBe(true);
        for (const {workspace} of [ada, ben, late]) expect(workspace.consoleLog.entries.filter(({text}) => text.startsWith(LOST_SESSION) || text.startsWith(LEFT_SESSION))).toEqual([]);
    }, LARGE_TEST_MS);

    test("when the project server starts again, the tiles both had painted and those painted since are all kept", async () => {
        const shared = sharedMap(), ada = await opened(shared, "Ada"), ben = await opened(shared, "Ben");
        await paint(ada, [{column: 0, row: 2, length: 2, letter: "o"}]);
        await paint(ben, [{column: 5, row: 0, length: 1, letter: "o"}]);
        await quiet(ada, ben);
        const room = new CollabRoom();
        ben.link.unreachable = true;
        for (const {link} of [ada, ben]) {
            link.room = room;
            link.drop();
        }
        await waitUntil(() => room.memberCount === 1);
        await paint(ada, [{column: 1, row: 2, length: 1, letter: "#"}]);
        await paint(ben, [{column: 3, row: 2, length: 1, letter: "#"}]);
        ben.link.unreachable = false;
        await waitUntil(() => room.memberCount === 2);
        await quiet(ada, ben);
        const all = ["##...o", "#.?...", "o#.#.."];
        expect([await tilesOf(ada, 6), await tilesOf(ben, 6)]).toEqual([all, all]);
    });

    test("they end up with the same map whatever crosses on the way: strokes, undo, growing and a new text of the whole map", async () => {
        for (let seed = 1; seed <= SEEDS; seed++) {
            const shared = sharedMap(), painters = [await opened(shared, "Ada"), await opened(shared, "Ben")], dice = new Random(seed), below = (end: number): number => Math.floor(dice.next() * end);
            for (let turn = 0; turn < TURNS; turn++) {
                for (const {link} of painters) link.holdWhatTheRoomSends();
                for (const painter of painters) {
                    for (let edits = below(3); edits >= 0; edits--) {
                        const chosen = below(10), entity = await mapOf(painter);
                        if (chosen < 6) await paint(painter, [{column: below(9) - 3, row: below(6) - 2, length: 1 + below(4), letter: LETTERS[below(LETTERS.length)]}]);
                        else if (chosen < 8) await painter.workspace.undoLast();
                        else if (chosen < 9) await painter.workspace.redoLast();
                        else await painter.workspace.setFields([{entity, typeName: "TileMap", key: "areas", before: [], after: [{column: below(5) - 2, row: below(3), rows: ["#".repeat(1 + below(5)), "oo"]}], entityShape: false}], "Edit rows");
                    }
                }
                for (const {link} of painters) link.releaseWhatTheRoomSent();
                await quiet(...painters);
                const [first, second] = await Promise.all(painters.map(savedMap));
                expect({seed, turn, map: second}).toEqual({seed, turn, map: first});
            }
            disposeEditorWorlds();
        }
    });
});

describe("making tile sets and maps", () => {
    test("a picture becomes a tile set of the asked tile size, in one step", async () => {
        const shared = sharedMap(), prompts = new RecordingEditorPrompts(), {workspace} = await opened(shared, "Ada", {prompts});
        await shared.files.remove(TILE_SET_PATH);
        shared.files.put("sprites/cave.ppm", encodePpm(4, 2, new Uint8Array(4 * 2 * 4).fill(255)));
        await workspace.createTileMap();
        expect(workspace.status.text).toBe(NO_TILE_SET_TEXT);
        prompts.textAnswer = "2";
        const path = await askAndCreateTileSet(workspace, "sprites/cave.ppm");
        expect([path, prompts.askedTexts[0].validate!("5")]).toEqual(["sprites/caveTiles.asset.json", TILE_SIZE_PROBLEM]);
        const {fields} = JSON.parse(await shared.files.readText(path!)) as {readonly fields: Record<string, unknown>};
        expect([fields.image, fields.tileWidthPx, (fields.tiles as {readonly letter: string}[]).map(({letter}) => letter)]).toEqual([{path: "sprites/cave.ppm"}, 2, ["A", "B"]]);
        await workspace.undoLast();
        expect(await workspace.assetChoices("TileSet")).toEqual([]);
    });

    test("a new map takes the only tile set, is empty and selected, and can be undone", async () => {
        const painter = await opened(sharedMap(), "Ada"), {workspace, harnessed} = painter;
        await workspace.createTileMap();
        const {components} = await ask(harnessed, {op: "getEntity", entity: workspace.primary!}), {tileSet, areas} = components.find(({typeName}) => typeName === "TileMap")!.fields;
        expect([tileSet, areas]).toEqual([{path: TILE_SET_PATH}, []]);
        await workspace.undoLast();
        expect((await ask(harnessed, {op: "listEntities"})).entities.map(({name}) => name)).toEqual([MAP]);
    });
});
