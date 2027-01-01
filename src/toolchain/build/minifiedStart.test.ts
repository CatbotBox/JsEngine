import {join} from "path";
import {expect, test} from "../../engine/testing/harness";
import {dataAssetText, sceneText} from "../../engine/testing/sceneDocuments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {REPO_ROOT} from "../repoPaths";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "../testing/projectFixture";

const TIMEOUT_MS = 60_000;
const SCENE_FILE = "scenes/main.scene.json", TILE_SET_FILE = "assets/cave.asset.json", EFFECT_FILE = "effects/dust.asset.json";
const ENTRY_FILE = "main.ts", BUNDLE_FILE = "main.min.js";
const PICTURE = {rows: ["#"], palette: [{char: "#", rgb: "#ffffff"}]};
const AT_THE_ORIGIN = {LocalPosition: {}, LocalToWorld: {}};
const PLAYER = `
import {App, EntityQuery} from "@jsengine/engine/core";
import {particlesOf} from "@jsengine/engine/particles";
import {TileMap} from "@jsengine/engine/tileMaps";
import {MemoryPlatform, MemoryTerminal} from "@jsengine/engine/testing";
import {installCellsBackend} from "@jsengine/backends/cells";
import {AnsiCellPresenter, nodePlatform} from "@jsengine/hosts/terminal";
import {startProject} from "./generated/game";
import {generatedCellsSchemas} from "./generated/schemas.cells";
import {generatedCellsPasses, generatedCellsSystems} from "./generated/systems.cells";

const world = new App({platform: new MemoryPlatform({fileSource: nodePlatform().files})}).createDebugWorld();
installCellsBackend(world, new AnsiCellPresenter(new MemoryTerminal({columns: 20, rows: 10})), generatedCellsPasses);
await startProject(world, {directory: process.argv[2], backendSystems: generatedCellsSystems, hostSchemas: generatedCellsSchemas});
for (let step = 0; step < 3; step++) world.step(10);
const {map} = new EntityQuery(world, [TileMap]).getSingleton({map: TileMap});
process.stdout.write(JSON.stringify([map.tileIn(0, 0)?.name, particlesOf(world).aliveCount()]), () => process.exit());
`;

test("a minified project starts a scene whose components hold data assets, and its tile map and its emitter work", async () => {
    const project = new ProjectFixture({
        [SCENE_FILE]: sceneText({name: "camera", components: {...AT_THE_ORIGIN, Camera: {}}}, {name: "level", components: {...AT_THE_ORIGIN, TileMap: {tileSet: {path: TILE_SET_FILE}, areas: [{column: 0, row: 0, rows: ["#."]}]}, TileCollider: {}}},
            {name: "dust", components: {...AT_THE_ORIGIN, ParticleEmitter: {effect: {path: EFFECT_FILE}}}}),
        [TILE_SET_FILE]: dataAssetText("TileSet", {image: PICTURE, tileWidthPx: 1, tileHeightPx: 1, tiles: [{letter: "#", name: "rock", solid: true}]}),
        [EFFECT_FILE]: dataAssetText("ParticleEffect", {layers: [{image: PICTURE, burst: 5}]}),
        [ENTRY_FILE]: PLAYER,
    }, {name: "Minified", startScene: SCENE_FILE});
    try {
        writeGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST);
        const built = await Bun.build({entrypoints: [join(project.folder, ENTRY_FILE)], target: "bun", minify: true});
        project.write(BUNDLE_FILE, await built.outputs[0].text());
        const played = Bun.spawnSync([process.execPath, join(project.folder, BUNDLE_FILE), project.folder], {cwd: REPO_ROOT, timeout: TIMEOUT_MS / 2});
        expect([played.stdout.toString(), played.stderr.toString(), played.exitCode]).toEqual([JSON.stringify(["rock", 5]), "", 0]);
    } finally {
        project.dispose();
    }
}, TIMEOUT_MS);
