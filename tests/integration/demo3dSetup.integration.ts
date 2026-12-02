import {readFileSync} from "fs";
import {join, posix, resolve} from "path";
import {App, EntityQuery} from "../../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {PreloadedFileSource, projectFilePreload} from "../../src/hosts/web/worker";
import type {FileSource, FileStat} from "../../src/engine/platform";
import type {FetchedFile} from "../../src/hosts/web/worker";
import {Input} from "../../src/engine/input";
import {Ansi, AnsiCellPresenter} from "../../src/hosts/terminal";
import {TerminalInput} from "../../src/hosts/terminalInput";
import {Camera} from "../../src/engine/rendering";
import {FieldOfView, LIGHT_KIND_RECT, LIGHT_KIND_SPHERE, LIGHT_KIND_SPOT, LIGHT_KIND_TUBE, MeshRenderStats, SceneLights} from "../../src/engine/rendering/3d";
import {LocalRotation} from "../../src/engine/translation";
import {Vec} from "../../src/engine/math/types/vec";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {inflate, meshCachePathFor} from "../../src/engine/rendering/3d";
import {joinPath, normalizePath} from "../../src/engine/platform";
import {TerminalScreen} from "../support/terminalScreen";
import {buildProjectAssetManifest, projectAssetRegistry} from "../../src/toolchain/build/projectAssets";
import {nodePlatform} from "../../src/hosts/terminal";
import {DEMO_3D_PROJECT, startCellsDemo} from "../support/demoProjects";
import {BYTES_PER_MB} from "../../src/engine/math/units";

const ROOT = resolve(__dirname, "..", "..");
const FRAMES = 30;
const FRAME_MS = 1000 / 60;
const CTRL_C = "\x03";
const ARROW_RIGHT = "\x1b[C";
const LEFT_DRAG_10_CELLS_RIGHT = "\x1b[<0;10;10M\x1b[<32;20;10M\x1b[<0;20;10m";
const WHEEL_UP = "\x1b[<64;20;10M";
const FOV_WHEEL_STEP = 1.05;
const FOV_TOLERANCE_DEG = 1e-4;
const SIZE = {columns: 120, rows: 40};
const FIRST_SPAWN_FRAME = 5;
const SPAWN_EVERY = 4;
const KEY_RELEASE_WAIT_MS = 150;
const PROMPT_ROWS = 1;
const MIN_SCENE_CELL_DIVISOR = 50;
const SHOWCASE_LIGHT_KEY = ";";
const SHOWCASE_SETTLE_STEPS = 2;
const SHOWCASE_CYCLE: readonly string[] = ["spot", "sphere", "tube", "rect", "hemisphere", "none"];
const SHOWCASE_KIND_NAMES: ReadonlyMap<number, string> = new Map([
    [LIGHT_KIND_SPOT, "spot"], [LIGHT_KIND_SPHERE, "sphere"], [LIGHT_KIND_TUBE, "tube"], [LIGHT_KIND_RECT, "rect"],
]);

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

async function fetchFromDisk(url: string): Promise<FetchedFile> {
    let bytes: Uint8Array;
    try {
        bytes = new Uint8Array(readFileSync(join(ROOT, decodeURI(url))));
    } catch {
        return {ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0)};
    }
    return {ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer};
}

function siteMeshCachePathFor(siteObjPath: string): string {
    return joinPath(DEMO_3D_PROJECT.directory, meshCachePathFor(posix.relative(DEMO_3D_PROJECT.directory, siteObjPath)));
}

class WatchedFiles implements FileSource {
    public readonly read = new Set<string>();

    public constructor(private readonly files: PreloadedFileSource) {
    }

    public readBytes(path: string): Uint8Array {
        this.read.add(normalizePath(path));
        return this.files.readBytes(path);
    }

    public readText(path: string): string {
        this.read.add(normalizePath(path));
        return this.files.readText(path);
    }

    public exists(path: string): boolean {
        return this.files.exists(path);
    }

    public stat(path: string): FileStat {
        return this.files.stat(path);
    }
}

let sharedBuffersAllocated = 0;
const RealSharedArrayBuffer = globalThis.SharedArrayBuffer;
(globalThis as {SharedArrayBuffer: unknown}).SharedArrayBuffer = new Proxy(RealSharedArrayBuffer, {
    construct(target, args) {
        sharedBuffersAllocated++;
        return Reflect.construct(target, args);
    },
});

async function main(): Promise<void> {
    const errors: string[] = [];
    const errorRecorder: Console = Object.create(originalConsole);
    errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
    consoleOverride.addConsoleEventListener(errorRecorder);

    const manifest = buildProjectAssetManifest(ROOT, DEMO_3D_PROJECT.directory, nodePlatform(), await projectAssetRegistry(join(ROOT, DEMO_3D_PROJECT.directory)));
    const preloaded = new PreloadedFileSource({fetch: fetchFromDisk});
    await preloaded.preload(manifest.files);
    await preloaded.ensureLoaded(manifest.files.map(file => file.path));
    const files = new WatchedFiles(preloaded);
    let inflateCalls = 0;
    const platform = new MemoryPlatform({
        fileSource: files,
        inflate: bytes => {
            inflateCalls++;
            return inflate(bytes);
        },
    });

    const statOnly = manifest.files.filter(file => file.statOnly === true).map(file => file.path);
    const cached = manifest.prefabs.filter(model => model.meshes.some(mesh => manifest.files.some(file => file.path === siteMeshCachePathFor(mesh))));
    const fetchedBytes = manifest.files.reduce((sum, file) => sum + (file.statOnly === true ? 0 : file.size), 0);
    const lazy = manifest.files.filter(file => file.lazy === true).map(file => file.path);
    log(`manifest: ${manifest.prefabs.length} models, ${manifest.files.length} files, ${(fetchedBytes / BYTES_PER_MB).toFixed(1)} MB preloaded, stat-only: ${statOnly.join(", ")}, lazy: ${lazy.join(", ") || "none"}`);

    const terminal = new TerminalScreen(SIZE.columns, SIZE.rows);
    const gameTerminal = new MemoryTerminal(SIZE);
    const world = new App({platform}).createDebugWorld();
    const presenter = new AnsiCellPresenter(gameTerminal);
    const terminalInput = new TerminalInput({
        terminal: gameTerminal,
        platform,
        sink: world.resources.getOrCreate(Input),
        mouse: true,
        hideCursor: true,
    }).start();
    const loadStart = performance.now();
    await startCellsDemo(world, presenter, DEMO_3D_PROJECT, {preload: projectFilePreload(preloaded, DEMO_3D_PROJECT.directory)});
    log(`models loaded in ${(performance.now() - loadStart).toFixed(0)} ms`);

    expect(gameTerminal.started && gameTerminal.text().includes("\x1b[?1003h\x1b[?1006h\x1b[?1016$p\x1b[16t\x1b[?25l"), "the launch wiring started terminal input with the mouse on and the cursor hidden");
    expect(platform.workers === undefined, "the platform offers no workers, as in the browser");

    const stats = world.resources.tryGet(MeshRenderStats);
    let framesWritten = 0;
    let maxTriangles = 0;
    let maxSceneCells = 0;
    let spawned = 0;
    for (let frame = 0; frame < FRAMES; frame++) {
        if (frame >= FIRST_SPAWN_FRAME && (frame - FIRST_SPAWN_FRAME) % SPAWN_EVERY === 0 && spawned < manifest.prefabs.length - 1) {
            await sleep(KEY_RELEASE_WAIT_MS);
            gameTerminal.feed("n");
            gameTerminal.feed(" ");
            spawned++;
        }
        gameTerminal.feed(ARROW_RIGHT);
        const before = gameTerminal.length;
        world.step(FRAME_MS);
        platform.advance(FRAME_MS);
        const written = gameTerminal.text().slice(before);
        terminal.write(written);
        if (written.length > 0) framesWritten++;
        maxTriangles = Math.max(maxTriangles, stats?.trianglesDrawn ?? 0);
        maxSceneCells = Math.max(maxSceneCells, terminal.truecolorCells());
    }

    const screen = Ansi.strip(gameTerminal.text());
    const frameCells = SIZE.columns * (SIZE.rows - PROMPT_ROWS);
    expect(framesWritten > FRAMES / 2, `frames written (${framesWritten}/${FRAMES})`);
    expect(maxTriangles > 0, `the 3D pass drew triangles (up to ${maxTriangles} in one frame)`);
    expect(maxSceneCells > frameCells / MIN_SCENE_CELL_DIVISOR, `scene cells painted in 24-bit colour (up to ${maxSceneCells}/${frameCells})`);
    expect(screen.includes("FPS:"), "the FPS label rendered");
    expect(screen.includes("Next: "), "the spawn preview rendered");
    expect(world.enabledEntityCount > 0 && spawned === manifest.prefabs.length - 1, `every model was spawned once (${spawned + 1} models)`);
    expect(cached.length > 0, `models with a mesh cache: ${cached.map(model => model.name).join(", ")}`);
    for (const model of cached) {
        const objPaths = model.meshes.map(normalizePath);
        const hit = objPaths.every(objPath => files.read.has(siteMeshCachePathFor(objPath)) && !files.read.has(objPath));
        expect(hit, `${model.name} loaded from its mesh cache, its obj never read`);
    }
    const pngs = manifest.files.filter(file => file.path.toLowerCase().endsWith(".png"));
    expect(pngs.length === 0 || inflateCalls >= pngs.length, `PNG textures inflated by the hand-written inflate (${inflateCalls} call(s), ${pngs.length} PNG(s))`);
    expect(sharedBuffersAllocated === 0, `no SharedArrayBuffer allocated: the raster stayed single-threaded (${sharedBuffersAllocated})`);
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);

    const lights = world.resources.get(SceneLights);
    const sceneLightKinds = Array.from(lights.kind.subarray(0, lights.count));
    const showcase: string[] = [];
    for (let press = 0; press < SHOWCASE_CYCLE.length; press++) {
        await sleep(KEY_RELEASE_WAIT_MS);
        gameTerminal.feed(SHOWCASE_LIGHT_KEY);
        for (let step = 0; step < SHOWCASE_SETTLE_STEPS; step++) world.step(FRAME_MS);
        const added = Array.from(lights.kind.subarray(0, lights.count)).filter(kind => !sceneLightKinds.includes(kind));
        showcase.push(lights.hasHemisphere ? "hemisphere" : added.map(kind => SHOWCASE_KIND_NAMES.get(kind) ?? String(kind)).join("+") || "none");
    }
    expect(showcase.join(",") === SHOWCASE_CYCLE.join(","), `the showcase light key cycles ${showcase.join(" -> ")}`);
    expect(errors.length === 0, `no errors logged while cycling showcase lights${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);

    const cameraQuery = new EntityQuery(world, [Camera, FieldOfView, LocalRotation]);
    const cameraView = () => {
        const {fov, rotation} = cameraQuery.getSingleton({fov: FieldOfView, rotation: LocalRotation});
        return {degrees: fov.degrees, yaw: Vec.y(rotation.xyzw)};
    };
    const beforeLook = cameraView();
    gameTerminal.feed(LEFT_DRAG_10_CELLS_RIGHT + WHEEL_UP);
    world.step(FRAME_MS);
    const afterLook = cameraView();
    expect(afterLook.yaw !== beforeLook.yaw, `a left drag turned the camera (yaw quaternion ${beforeLook.yaw.toFixed(3)} -> ${afterLook.yaw.toFixed(3)})`);
    expect(Math.abs(afterLook.degrees - beforeLook.degrees / FOV_WHEEL_STEP) < FOV_TOLERANCE_DEG, `the wheel zoomed in one step (${beforeLook.degrees.toFixed(2)} -> ${afterLook.degrees.toFixed(2)} degrees)`);

    gameTerminal.feed(CTRL_C);
    expect(platform.quitCount === 0, "Ctrl+C waits for the next frame's input");
    world.step(FRAME_MS);
    expect(platform.quitCount === 1, "Ctrl+C stopped the world and quit the platform");
    expect(errors.length === 0, `no errors logged while quitting${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    const altScreenExits = gameTerminal.text().split(Ansi.modes.altScreenExit).length - 1;
    expect(altScreenExits === 1, `stopping the world restored the presenter's screen once (${altScreenExits})`);

    terminalInput.stop();
    expect(!gameTerminal.started && gameTerminal.text().endsWith("\x1b[?1003l\x1b[?1006l\x1b[?1016l\x1b[?25h"), "stopping terminal input restored the mouse mode and the cursor");
    consoleOverride.removeConsoleEventListener(errorRecorder);
    (globalThis as {SharedArrayBuffer: unknown}).SharedArrayBuffer = RealSharedArrayBuffer;

    if (failures > 0) {
        console.error(`${failures} 3D demo smoke-test failures`);
        process.exit(1);
    }
    log("3D demo smoke test OK");
}

void main();
