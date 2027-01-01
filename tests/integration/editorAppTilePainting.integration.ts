import {readFileSync} from "fs";
import {join, resolve} from "path";
import type {ProjectServer} from "../../src/editor/desktop";
import type {Entity} from "../../src/engine/core";
import {MemoryPlatform} from "../../src/engine/testing";
import type {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {SCENE_SCREEN_HEIGHT, SCENE_SCREEN_WIDTH, SceneViewTestWorld} from "../../src/editor/app/scripts/sceneViewTestHarness";
import {overlayPointOf, projectPoint} from "../../src/editor/model/viewProjection";
import type {ScreenPoint} from "../../src/editor/model/viewProjection";
import {FIRST_SCENE_VIEW} from "../../src/editor/project/dockPanelIds";
import {copyProjectSources, createBuildingProjectServer, ServedProjectSession, withServedProject} from "../support/editorProjectServer";
import {waitUntil} from "../support/waiting";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const SOURCE_PROJECT = join(ROOT, "demo", "2d");
const FIXTURE_PREFIX = "editorAppTilePainting-";
const CAVE_SCENE = "scenes/cave.scene.json";
const ROCK = "rock";
const CRATE = "c";
const TILE_MAP = "TileMap";
const HALF_TILE = 0.5;
const LOAD_TIMEOUT_MS = 180_000;
const FRAME_TIMEOUT_MS = 30_000;
const PIXELS_PER_UNIT_X = 8;
const PIXELS_PER_UNIT_Y = 16;
const BACKEND = "pixels";

interface RockMap {
    readonly areas: readonly {readonly column: number, readonly row: number, readonly rows: readonly string[]}[];
}

class CavePainter {
    public constructor(private readonly project: EditorAppProject, private readonly scene: SceneViewTestWorld, public readonly rock: Entity) {
    }

    public async map(): Promise<RockMap> {
        const {components} = await this.project.workspace!.request({op: "getEntity", entity: this.rock});
        return components.find(({typeName}) => typeName === TILE_MAP)!.fields as unknown as RockMap;
    }

    public shown(condition: () => boolean): Promise<boolean> {
        return waitUntil(() => {
            this.scene.world.step();
            return condition();
        }, FRAME_TIMEOUT_MS);
    }

    public overTile(column: number, row: number): ScreenPoint {
        const {info, scale} = this.scene.bound!.controller.overlay()!, map = info.tileMaps!.find(({entity}) => entity === this.rock)!;
        return overlayPointOf(scale, projectPoint(info.worldToScreen, [map.left + (column + HALF_TILE) * map.tileWidth, map.top + (row + HALF_TILE) * map.tileHeight, 0]));
    }

    public async drag(from: readonly [number, number], to: readonly [number, number]): Promise<void> {
        await this.scene.drag(this.overTile(...from), this.overTile(...to));
        await this.project.workspace!.run(() => Promise.resolve());
        await this.project.workspace!.run(() => Promise.resolve());
    }
}

async function verifyPainting(server: ProjectServer, folder: string): Promise<void> {
    const scene = new SceneViewTestWorld(new MemoryPlatform()), {project} = scene;
    const served = new ServedProjectSession(server, folder, BACKEND, project), {session} = served;
    await session.open();
    const isOpen = await waitUntil(() => project.workspace !== undefined && project.workspace.entities.length > 0, LOAD_TIMEOUT_MS);
    expect(isOpen, `the 2D demo opens in the editor (${JSON.stringify(served.lines)})`);
    if (!isOpen) return;
    const workspace = project.workspace!;
    await workspace.scenes.openScene(CAVE_SCENE);
    await scene.settle();
    session.sceneViews.framesOf(FIRST_SCENE_VIEW)!.show(SCENE_SCREEN_WIDTH * PIXELS_PER_UNIT_X, SCENE_SCREEN_HEIGHT * PIXELS_PER_UNIT_Y);
    const {entities} = await workspace.request({op: "listEntities"}), rock = entities.find(({name}) => name === ROCK)!.entity, painter = new CavePainter(project, scene, rock);
    workspace.select([rock]);
    const isReady = await painter.shown(() => project.commands.tools.tools.paint.stateAlone().enabled);
    project.commands.tools.tools.paint.runAlone();
    const isPaletteShown = await painter.shown(() => workspace.tilePaint.tiles.length > 0 && scene.bound?.controller.overlay()?.info.tileMaps?.[0]?.entity === rock);
    expect(isReady && isPaletteShown && workspace.tilePaint.tiles.every(({picture}) => picture !== undefined), `selecting the cave's rock offers the Paint tool and its palette has a picture of each tile (${workspace.tilePaint.tiles.map(({name}) => name).join(", ")})`);
    const before = await painter.map();
    workspace.tilePaint.choose(CRATE);
    await painter.drag([3, 4], [6, 4]);
    const painted = await painter.map();
    expect(painted.areas[0].rows[4].slice(3, 7) === CRATE.repeat(4) && workspace.undo.undoLabel === "Paint Tiles", `a stroke over four tiles paints them (${painted.areas[0].rows[4]}, undo: ${workspace.undo.undoLabel})`);
    project.commands.tiles.rectangle.runAlone();
    await painter.drag([1, 2], [-2, 3]);
    const grown = await painter.map();
    const left = grown.areas.find(({column}) => column === -2);
    expect(grown.areas.length === 2 && left?.row === 2 && left.rows.join() === "cc,cc" && grown.areas.at(-1)!.rows[2].startsWith("cc"), `a rectangle past the left edge adds its tiles there and moves none (${JSON.stringify(left)})`);
    await workspace.undoLast();
    await workspace.undoLast();
    const undone = await painter.map();
    expect(JSON.stringify(undone) === JSON.stringify(before), "two undos give back the cave as it was");
    await workspace.redoLast();
    await workspace.scenes.save();
    const saved = JSON.parse(readFileSync(join(folder, CAVE_SCENE), "utf8")) as {readonly entities: readonly {readonly name: string, readonly components: Record<string, RockMap>}[]};
    const savedRows = saved.entities.find(({name}) => name === ROCK)!.components[TILE_MAP].areas;
    expect(JSON.stringify(savedRows) === JSON.stringify(painted.areas), "redoing the stroke and saving writes its tiles to the scene file");
    expect(served.problems().length === 0, `no errors (${JSON.stringify(served.problems())})`);
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: FIXTURE_PREFIX, label: "editor app tile painting", fill: folder => copyProjectSources(SOURCE_PROJECT, folder)}, createBuildingProjectServer(), verifyPainting);
    finishTest("editor app tile painting");
}

void main();
