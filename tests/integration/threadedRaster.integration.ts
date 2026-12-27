import {existsSync} from "fs";
import {registerBuiltinImageDecoders} from "../../src/engine/assets/image/builtinDecoders";
import {Color} from "../../src/engine/rendering";
import {MeshRasterizer} from "../../src/engine/rendering/3d/software";
import {CellResolveTarget} from "../../src/backends/cells/3d/cellResolveTarget";
import {ScreenBuffer} from "../../src/backends/cells/screenBuffer";
import {Mesh} from "../../src/engine/rendering/3d/mesh";
import {LocalToWorld} from "../../src/engine/translation";
import {ScreenSize} from "../../src/engine/rendering/screenSize";
import {Quaternions} from "../../src/engine/math/quaternions";
import {fromFloat32Array, Vec3} from "../../src/engine/math/types/vec";
import {ViewSpaceMesh} from "../../src/engine/rendering/3d/viewSpaceMesh";
import {SceneLights, VertexLighting} from "../../src/engine/rendering/3d/lighting";
import {Texture} from "../../src/engine/rendering/3d/texture";
import {CellRenderSettings} from "../../src/backends/cells/cellRenderSettings";
import {browserWorkerFactory} from "../../src/hosts/web/worker";
import {AnsiCellEncoder, nodePlatform} from "../../src/hosts/terminal";
import type {WorkerFactory} from "../../src/engine/platform";
import {PACKED_RGB_MASK} from "../../src/engine/rendering/packedRgb";
import {expect, finishTest, skipPart} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

registerBuiltinImageDecoders();

const WIDTH = 240, HEIGHT = 64, FRAMES = 60;
const WORKERS = 3;
const BOOT_TIMEOUT_MS = 5000;
const POLL_INTERVAL_MS = 5;
const HEAVY_MESH_PATH = "./demo/3d/models/indoor_plant/indoor plant_02.obj";
const FALLBACK_MESH_PATH = "./demo/3d/models/blender_monkey/blender_monkey.obj";
const HALF_FOV_RAD = Math.PI / 6;
const CELL_ASPECT_RATIO = 2;
const SHADE_RGB = Color.hex("#f7a44f");
const ONE_SAMPLE = 1, FOUR_SAMPLES = 2;
const MESH_Z = 8;
const MESH_SCALE = 3;
const PITCH_RAD_PER_FRAME = 0.05, YAW_RAD_PER_FRAME = 0.03;
const resolveTarget = new CellResolveTarget();
const encoder = new AnsiCellEncoder();
const ROW_SEPARATOR = "\n";

const screenSize = new ScreenSize();
screenSize.x = WIDTH;
screenSize.y = HEIGHT;
const mesh = existsSync(HEAVY_MESH_PATH)
    ? Mesh.fromFile(HEAVY_MESH_PATH, nodePlatform())
    : Mesh.fromFile(FALLBACK_MESH_PATH, nodePlatform());
const invCam = LocalToWorld.invertAffine(new LocalToWorld().matrix);
const focal = HEIGHT / (Math.tan(HALF_FOV_RAD) * 2);

const sceneLights = new SceneLights();
sceneLights.beginGather();
sceneLights.addAmbient(0.1, 0.1, 0.12);
sceneLights.addDirectional(0.3, -1, 0.5, 0.9, 0.9, 0.85);
sceneLights.addPoint(2, 2, 4, 1, 0.5, 0.2, 8);
const vertexLighting = new VertexLighting();
vertexLighting.beginFrame(sceneLights, invCam);
const viewSpaceMesh = new ViewSpaceMesh();
const normalMatrix = new Float32Array(9);

const checker = Texture.fromFile("./demo/3d/models/cube/checker.png", nodePlatform());
for (const material of mesh.materials) material.diffuseTexture = checker;

interface RasterPass {
    readonly name: string;
    readonly lit: boolean;
    readonly textured: boolean;
    readonly halfBlock: boolean;
    readonly supersample: number;
}

interface ThreadConfig {
    readonly workerCount: number;
    readonly threadTriangleThreshold: number;
}

const THREADED: ThreadConfig = {workerCount: WORKERS, threadTriangleThreshold: 1};
const SINGLE_THREADED: ThreadConfig = {workerCount: 0, threadTriangleThreshold: Number.MAX_SAFE_INTEGER};
const PASSES: readonly RasterPass[] = [
    {name: "unlit", lit: false, textured: false, halfBlock: false, supersample: ONE_SAMPLE},
    {name: "lit", lit: true, textured: false, halfBlock: false, supersample: ONE_SAMPLE},
    {name: "lit and textured", lit: true, textured: true, halfBlock: false, supersample: FOUR_SAMPLES},
    {name: "lit and textured in half blocks", lit: true, textured: true, halfBlock: true, supersample: FOUR_SAMPLES},
];
const FULL_PASS = PASSES[PASSES.length - 1];

function renderFrame(rasterizer: MeshRasterizer, frame: number, pass: RasterPass, threads: ThreadConfig): string {
    const transform = new LocalToWorld();
    const quat = Quaternions.eulerToQuat(Vec3.alloc(frame * PITCH_RAD_PER_FRAME, frame * YAW_RAD_PER_FRAME, 0));
    LocalToWorld.fromTRS(transform.matrix, Vec3.alloc(0, 0, MESH_Z), quat, Vec3.alloc(MESH_SCALE, MESH_SCALE, MESH_SCALE));
    const modelView = LocalToWorld.mul(invCam, transform.matrix) as unknown as Float32Array;

    const buffer = new ScreenBuffer();
    buffer.beginFrame({screenSize}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
    resolveTarget.begin(buffer, {colorQuantMask: PACKED_RGB_MASK});
    rasterizer.beginFrame(resolveTarget, WIDTH, HEIGHT, {
        maxDepthFade: 15,
        colorQuantMask: PACKED_RGB_MASK,
        supersample: pass.supersample,
        workerCount: threads.workerCount,
        threadTriangleThreshold: threads.threadTriangleThreshold,
        threadAreaThreshold: Number.POSITIVE_INFINITY,
        textures: pass.textured,
        halfBlock: pass.halfBlock,
    });
    if (pass.lit) {
        const viewMesh = viewSpaceMesh.transformFrom(mesh, modelView, LocalToWorld.normalMatrix3(fromFloat32Array<16>(modelView), normalMatrix));
        rasterizer.addViewSpaceMesh(mesh, viewMesh, focal, CELL_ASPECT_RATIO, Color.WHITE, vertexLighting.shade(viewMesh, SHADE_RGB));
    } else {
        rasterizer.addMesh(mesh, modelView, focal, CELL_ASPECT_RATIO, Color.WHITE);
    }
    rasterizer.endFrame();
    return encoder.encodeRows(buffer.toCellFrame()).join(ROW_SEPARATOR);
}

function renderedFrames(rasterizer: MeshRasterizer, pass: RasterPass, threads: ThreadConfig): string[] {
    return Array.from({length: FRAMES}, (_, frame) => renderFrame(rasterizer, frame, pass, threads));
}

async function expectThreadedEqualsSingleThreaded(workersName: string, workers: WorkerFactory, pass: RasterPass): Promise<void> {
    const label = `${workersName}, ${pass.name}`, threaded = new MeshRasterizer(workers);
    renderFrame(threaded, 0, pass, THREADED);
    const booted = await waitUntil(() => threaded.activeWorkerCount === WORKERS, BOOT_TIMEOUT_MS, {pollIntervalMs: POLL_INTERVAL_MS});
    expect(booted, `${label}: ${WORKERS} raster workers booted`);
    const threadedFrames = renderedFrames(threaded, pass, THREADED);
    expect(threaded.activeWorkerCount === WORKERS, `${label}: the workers rasterized every frame, without falling back to this thread`);
    threaded.dispose();
    const expected = renderedFrames(new MeshRasterizer(), pass, SINGLE_THREADED);
    const identical = threadedFrames.filter((text, frame) => text === expected[frame]).length;
    expect(identical === FRAMES, `${label}: threaded frames equal the single-threaded ones (${identical}/${FRAMES})`);
}

async function main(): Promise<void> {
    for (const pass of PASSES) await expectThreadedEqualsSingleThreaded("terminal workers", nodePlatform().workers!, pass);
    if (typeof (globalThis as {Worker?: unknown}).Worker !== "function") skipPart("browser worker factory", "this runtime has no Web Worker global");
    else await expectThreadedEqualsSingleThreaded("browser workers", browserWorkerFactory(), FULL_PASS);
    finishTest("threaded raster");
}

void main();
