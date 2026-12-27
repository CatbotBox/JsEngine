import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {DebugWorld, World} from "../../engine/core";
import {RootSystemGroup} from "../../engine/core/rootSystemGroup";
import {asFloat32Array, Vec} from "../../engine/math/types/vec";
import {Color} from "../../engine/rendering/color";
import {Camera} from "../../engine/rendering/camera";
import {Mesh} from "../../engine/rendering/3d/mesh";
import {Material} from "../../engine/rendering/3d/material";
import {MeshCrowd} from "../../engine/rendering/3d/meshCrowd";
import {RenderMesh} from "../../engine/rendering/3d/renderMesh";
import {FaceCulling} from "../../engine/rendering/3d/faceCulling";
import {FieldOfView} from "../../engine/rendering/3d/fieldOfView";
import {MeshRenderSettings} from "../../engine/rendering/3d/meshRenderSettings";
import {MeshRenderStats} from "../../engine/rendering/3d/meshRenderStats";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {MeshPixelPassSettings} from "../pixels/3d/meshPixelPassSettings";
import {MeshPixelPassSystem} from "../pixels/3d/meshPixelPassSystem";
import {PixelPresenterResource, PixelRenderTargets} from "../pixels/pixelPresenterResource";
import {PixelRenderSettings} from "../pixels/pixelRenderSettings";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuMeshPassSystem} from "./gpuMeshPassSystem";
import {GpuMeshPassSettings, LINEAR_TEXTURE_FILTERING, MULTISAMPLE_COUNT, NEAREST_TEXTURE_FILTERING, SINGLE_SAMPLE_COUNT} from "./gpuMeshPassSettings";
import {clearColorOf} from "./gpuFrame";
import {INSTANCE_FLOATS, INSTANCE_PARAMS_OFFSET} from "./gpuInstanceBatcher";
import {FRAME_TIME_OFFSET, FRAME_UNIFORM_FLOATS} from "./gpuCamera";
import {GpuShaderLibrary} from "./gpuShaderLibrary";
import {GpuSurfaceShader, LIT_SURFACE_SHADER, SURFACE_SHADER_PARAMS} from "./gpuSurfaceShader";
import {MATERIAL_BIND_GROUP, MATERIAL_SAMPLER_BINDING, MATERIAL_TEXTURED_OFFSET, MATERIAL_UNTEXTURED, SURFACE_FUNCTION_SIGNATURE} from "./shaders/basicLitShader";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeRenderPass, FakeGpuTexture, FakeGpuTextureView} from "./testing/fakeGpuDevice";
import {HALF, MS_PER_SECOND} from "../../engine/math/units";
import {consoleRecorderPerTest} from "./testing/consoleRecording";
import {stepGpuWorld, createGpuTestWorld} from "./testing/gpuTestWorld";
import {quad, meshWithLods, LOD_GRID_CELLS} from "./testing/gpuTestMeshes";
import type {GpuTestWorld} from "./testing/gpuTestWorld";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 64, heightPx: 48};
const SCENE_VIEW_SIZE = {widthPx: 40, heightPx: 24};
const QUAD_DISTANCE = 4;
const QUAD_TRIANGLES = 2;
const QUADS = 3;
const BACKGROUND = Color.hex("#203040");
const SETTLE_STEPS = 3;
const LOD_TRIANGLES_PER_PIXEL = 1;
const ONE_LEVEL_COARSER = 1;
const TRIANGLE_CORNERS = 3;
const OFF_SCREEN_X = 30;
const DEVICE_RENDER_SCALE = 2;
const SCALED_SIZE = {widthPx: SIZE.widthPx * DEVICE_RENDER_SCALE, heightPx: SIZE.heightPx * DEVICE_RENDER_SCALE};
const PAST_THE_QUADS_Z = QUAD_DISTANCE * 2;
const DISABLED = false;

interface Placement {
    readonly x: number;
    readonly z: number;
}

const ONE_PER_LEVEL_AND_TWO_CULLED: readonly Placement[] = [
    {x: 0, z: 1.5}, {x: 0, z: 2.5}, {x: 0, z: 4}, {x: 0, z: 12},
    {x: OFF_SCREEN_X, z: 4}, {x: 0, z: -4},
];

interface LodSettings {
    readonly lod: boolean;
    readonly lodBias: number;
}

const LOD_ON: LodSettings = {lod: true, lodBias: 0};

const TOON = "toon";
const TOON_PARAMS = [1, 2, 3, 4, 5, 6, 7, 8];
const TOON_SOURCE = `${SURFACE_FUNCTION_SIGNATURE} {
    return vec4f(input.lit.rgb * input.params[0], 1.0);
}`;
const CLOCK_ADVANCE_MS = 20;

const recordConsole = consoleRecorderPerTest();

async function settledPass(populate: (world: World) => void, steps: number = SETTLE_STEPS, WorldType: typeof World = DebugWorld): Promise<GpuTestWorld> {
    const rig = createGpuTestWorld(SIZE, WorldType);
    rig.world.getOrCreateSystem(GpuMeshPassSystem);
    populate(rig.world);
    await settle(rig, steps);
    return rig;
}

async function settle(rig: GpuTestWorld, steps: number = SETTLE_STEPS): Promise<void> {
    await stepGpuWorld(rig, steps);
    expect(rig.errors).toEqual([]);
}

function addQuads(world: World, count: number, {mesh = quad(), culling = FaceCulling.BackFaces, shader}: {readonly mesh?: Mesh, readonly culling?: FaceCulling, readonly shader?: () => GpuSurfaceShader} = {}): void {
    for (let i = 0; i < count; i++) {
        const drawn = Object.assign(new RenderMesh(mesh), {faceCulling: culling});
        world.entityManager.createEntity("quad", [drawn, new LocalToWorld(), new LocalPosition(i, 0, QUAD_DISTANCE), ...(shader === undefined ? [] : [shader()])]);
    }
}

function writesTo(device: FakeGpuDevice, label: string): Float32Array[] {
    return device.queue.bufferWrites.filter(write => write.buffer.descriptor.label === label).map(write => write.data as Float32Array);
}

function drawsOf(pass: FakeRenderPass): number[][] {
    return pass.callsOf("drawIndexed").map(call => call.args as number[]);
}

function shadersOf(pass: FakeRenderPass): string[] {
    return pass.callsOf("setPipeline").map(call => (call.args[0] as GPURenderPipelineDescriptor).label!.split("|")[0]);
}

function lodCounts({lodLevelCounts}: MeshRenderStats): number[] {
    return Array.from(lodLevelCounts.subarray(0, LOD_GRID_CELLS.length));
}

function place(world: World, mesh: Mesh, placements: readonly Placement[]): void {
    for (const {x, z} of placements) world.entityManager.createEntity("grid", [new RenderMesh(mesh), new LocalToWorld(), new LocalPosition(x, 0, z)]);
}

function softwareLodStats(mesh: Mesh, placements: readonly Placement[], {lod, lodBias}: LodSettings, size = SIZE): MeshRenderStats {
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new PixelPresenterResource(new MemoryPixelPresenter(size)));
    const root = world.getOrCreateSystem(RootSystemGroup);
    world.entityManager.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition(), new FieldOfView()]);
    const settings = Object.assign(new MeshPixelPassSettings(), {framebufferPixelsPerRasterPixel: 1, lodTrianglesPerPixel: LOD_TRIANGLES_PER_PIXEL});
    world.resources.insert(settings);
    world.resources.insert(Object.assign(new MeshRenderSettings(), {lod, lodBias}));
    place(world, mesh, placements);
    world.getOrCreateSystem(MeshPixelPassSystem);
    for (let i = 0; i < SETTLE_STEPS; i++) root.update();
    return world.resources.get(MeshRenderStats);
}

async function gpuLodPass(mesh: Mesh, placements: readonly Placement[], {lod, lodBias}: LodSettings, renderScale = new GpuMeshPassSettings().renderScale): Promise<{stats: MeshRenderStats, device: FakeGpuDevice}> {
    const {world, device} = await settledPass(world => {
        world.resources.insert(Object.assign(new GpuMeshPassSettings(), {lodTrianglesPerPixel: LOD_TRIANGLES_PER_PIXEL, renderScale}));
        world.resources.insert(Object.assign(new MeshRenderSettings(), {lod, lodBias}));
        place(world, mesh, placements);
    });
    return {stats: world.resources.get(MeshRenderStats), device};
}

function canvasTextureOf(pass: FakeRenderPass): FakeGpuTexture {
    const attachment = [...pass.descriptor.colorAttachments][0]!;
    return ((attachment.resolveTarget ?? attachment.view) as unknown as FakeGpuTextureView).texture;
}

function lastScenePass(device: FakeGpuDevice): FakeRenderPass | undefined {
    return device.submittedPasses.filter(pass => pass.descriptor.label === "scene").at(-1);
}

describe("GpuMeshPassSystem", () => {
    test("lifts the CPU render rate limit while enabled, though the pixel overlay still renders on the CPU", () => {
        const {world} = createGpuTestWorld(SIZE, DebugWorld), pass = world.getOrCreateSystem(GpuMeshPassSystem);
        recordConsole();
        expect([world.renderers.count("cpu"), world.renderers.count("gpu"), world.renderers.framesRenderedOnCpu]).toEqual([1, 1, false]);
        pass.enabled = false;
        expect(world.renderers.framesRenderedOnCpu).toBe(true);
        pass.enabled = true;
        world.stop();
        expect([world.renderers.count("cpu"), world.renderers.count("gpu")]).toEqual([0, 0]);
    });

    test("draws every instance of a mesh in one instanced call and counts its triangles", async () => {
        const {world, device} = await settledPass(world => addQuads(world, QUADS));
        const stats = world.resources.get(MeshRenderStats);
        expect([stats.trianglesDrawn, stats.lodLevelCounts[0], stats.rasterWorkers]).toEqual([QUADS * QUAD_TRIANGLES, QUADS, 0]);
        expect(drawsOf(lastScenePass(device)!)).toEqual([[QUAD_TRIANGLES * TRIANGLE_CORNERS, QUADS, 0, 0, 0]]);
        expect(writesTo(device, "instances").at(-1)!.length).toBe(QUADS * INSTANCE_FLOATS);
        expect(device.buffers.filter(buffer => buffer.descriptor.label?.endsWith("vertices")).length).toBe(1);
    });

    test("render targets draw each target's scene from its own camera into its own canvas frame on the one device", async () => {
        const sceneCanvas = new FakeCanvas(), pose = new LocalToWorld();
        let sceneContext!: FakeCanvasContext;
        pose.position = Vec.alloc3(0, 0, PAST_THE_QUADS_Z);
        const {world, device} = await settledPass(world => {
            const gpu = world.resources.get(GpuDeviceResource), {device} = gpu;
            sceneContext = new FakeCanvasContext(sceneCanvas, FORMAT);
            const presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SCENE_VIEW_SIZE), gpu, () => {}, new GpuFrame(device, sceneContext, sceneCanvas, FORMAT));
            addQuads(world, QUADS);
            const camera = world.entityManager.createEntity("scene camera", [new Camera(), pose, new FieldOfView()]);
            world.entityManager.setEnabledState(camera, DISABLED);
            world.resources.insert(new PixelRenderTargets([{camera, presenter}, {camera: undefined, presenter: PixelPresenterResource.presenterOf(world)}]));
        });
        const drawsInto = (ownsCanvas: boolean) => device.submittedPasses
            .filter(pass => pass.descriptor.label === "scene" && sceneContext.currentTextures.includes(canvasTextureOf(pass)) === ownsCanvas).map(pass => drawsOf(pass).length);
        expect([drawsInto(true), drawsInto(false)]).toEqual([[0, 0, 0], [1, 1, 1]]);
        expect([sceneCanvas.width, sceneCanvas.height]).toEqual([SCENE_VIEW_SIZE.widthPx, SCENE_VIEW_SIZE.heightPx]);
        expect([world.resources.get(MeshRenderStats).trianglesDrawn, world.presenterBacklogs.count]).toEqual([QUADS * QUAD_TRIANGLES, 2]);
    });

    test("meshes sharing a mesh but not its face culling are separate batches with contiguous instances", async () => {
        const mesh = quad(), {device} = await settledPass(world => {
            addQuads(world, 2, {mesh});
            addQuads(world, 1, {mesh, culling: FaceCulling.None});
        });
        expect(drawsOf(lastScenePass(device)!).map(draw => [draw[1], draw[4]])).toEqual([[2, 0], [1, 2]]);
        const litPipelines = device.pipelines.filter(pipeline => pipeline.label?.startsWith(`${LIT_SURFACE_SHADER}|`));
        expect(litPipelines.map(pipeline => pipeline.primitive?.cullMode)).toEqual(["back", "none"]);
    });

    test("the meshes of a crowd join the instanced call of the entities with the same mesh, and are drawn without any entity too", async () => {
        const mesh = quad(), {matrix} = new LocalToWorld(), matrices = asFloat32Array(matrix);
        const crowd = Object.assign(new MeshCrowd(), {visit: (_cameraMatrix, visitor) => visitor(mesh, BACKGROUND, matrices, 0)} satisfies Pick<MeshCrowd, "visit">);
        for (const entities of [QUADS, 0]) {
            const {device, world} = await settledPass(world => {
                addQuads(world, entities, {mesh});
                world.resources.insert(crowd);
            });
            expect(drawsOf(lastScenePass(device)!)).toEqual([[QUAD_TRIANGLES * TRIANGLE_CORNERS, entities + 1, 0, 0, 0]]);
            expect(world.resources.get(MeshRenderStats).trianglesDrawn).toBe(QUAD_TRIANGLES * (entities + 1));
        }
    });

    test("defaults without settings: 4x multisampling over the pixel background; a single sample count switches to one sample, and textures off", async () => {
        const rig = await settledPass(world => {
            world.resources.insert(Object.assign(new PixelRenderSettings(), {backgroundColor: BACKGROUND}));
            addQuads(world, 1, {mesh: quad(new Material("textured"))});
        }), {world, device} = rig;
        const colorOf = (pass: FakeRenderPass) => [...pass.descriptor.colorAttachments][0]!;
        const sampleCount = () => (colorOf(lastScenePass(device)!).view as unknown as FakeGpuTextureView).texture.descriptor.sampleCount ?? SINGLE_SAMPLE_COUNT;
        expect([colorOf(lastScenePass(device)!).clearValue, sampleCount()]).toEqual([clearColorOf(BACKGROUND), MULTISAMPLE_COUNT]);
        world.resources.insert(Object.assign(new GpuMeshPassSettings(), {sampleCount: SINGLE_SAMPLE_COUNT}));
        world.resources.insert(Object.assign(new MeshRenderSettings(), {textures: false}));
        await settle(rig);
        expect([sampleCount(), writesTo(device, "material textured").at(-1)![MATERIAL_TEXTURED_OFFSET]]).toEqual([SINGLE_SAMPLE_COUNT, MATERIAL_UNTEXTURED]);
    });

    test("without meshes there is no scene pass, but the frame is still presented", async () => {
        const {world, device} = await settledPass(() => {});
        expect([lastScenePass(device), world.resources.get(MeshRenderStats).trianglesDrawn]).toEqual([undefined, 0]);
        expect(device.queue.submissions.length).toBeGreaterThan(0);
    });

    test("destroying the world destroys every buffer the pass made", async () => {
        const {world, device} = await settledPass(world => addQuads(world, QUADS), SETTLE_STEPS, World);
        world.stop();
        expect([device.liveBuffers(), device.liveTextures()]).toEqual([[], []]);
    });

    test("selects the same LOD levels and draws the same triangles as the software pass, with a bias, with LOD off and at a render scale, culling what is off screen or behind", async () => {
        const mesh = meshWithLods();
        for (const [settings, renderScale, levels] of [
            [LOD_ON, 1, [1, 1, 1, 1]], [{lod: true, lodBias: ONE_LEVEL_COARSER}, 1, undefined], [{lod: false, lodBias: 0}, 1, [4, 0, 0, 0]], [LOD_ON, DEVICE_RENDER_SCALE, undefined],
        ] as const) {
            const software = softwareLodStats(mesh, ONE_PER_LEVEL_AND_TWO_CULLED, settings, renderScale === 1 ? SIZE : SCALED_SIZE);
            const {stats, device} = await gpuLodPass(mesh, ONE_PER_LEVEL_AND_TWO_CULLED, settings, renderScale);
            expect([lodCounts(stats), stats.trianglesDrawn]).toEqual([lodCounts(software), software.trianglesDrawn]);
            if (levels === undefined) expect(lodCounts(stats)).not.toEqual([1, 1, 1, 1]);
            else expect(lodCounts(stats)).toEqual([...levels]);
            if (settings === LOD_ON && renderScale === 1) expect(drawsOf(lastScenePass(device)!).map(([indices]) => indices)).toEqual(mesh.lods.map(level => level.triangleCount * TRIANGLE_CORNERS));
        }
    });

    test("a render scale draws into a scaled scene with the same projection", async () => {
        const mesh = meshWithLods(), [unscaled, scaled] = [await gpuLodPass(mesh, ONE_PER_LEVEL_AND_TWO_CULLED, LOD_ON), await gpuLodPass(mesh, ONE_PER_LEVEL_AND_TWO_CULLED, LOD_ON, DEVICE_RENDER_SCALE)];
        const sceneColor = [...lastScenePass(scaled.device)!.descriptor.colorAttachments][0]!;
        expect((sceneColor.view as unknown as FakeGpuTextureView).texture.descriptor.size).toEqual({width: SCALED_SIZE.widthPx, height: SCALED_SIZE.heightPx});
        const viewAndProjection = (device: FakeGpuDevice) => [...writesTo(device, "frame uniforms").at(-1)!.subarray(0, FRAME_TIME_OFFSET)];
        expect(viewAndProjection(scaled.device)).toEqual(viewAndProjection(unscaled.device));
    });

    test("instances of one mesh at different levels are separate batches with their own instance ranges", async () => {
        const mesh = meshWithLods();
        const {stats, device} = await gpuLodPass(mesh, [{x: 0, z: 1.5}, {x: 0.5, z: 12}, {x: -0.5, z: 1.6}, {x: 0, z: 13}], LOD_ON);
        expect(lodCounts(stats)).toEqual([2, 0, 0, 2]);
        const draws = drawsOf(lastScenePass(device)!).map(([indices, instances, , , first]) => [indices, instances, first]);
        expect(draws).toEqual([[mesh.lods[0].triangleCount * TRIANGLE_CORNERS, 2, 0], [mesh.lods[3].triangleCount * TRIANGLE_CORNERS, 2, 2]]);
    });

    test("the triangle budget defaults to the pixels mesh pass's and texels to nearest, and texture filtering switches the material sampler on the next frame", async () => {
        const settings = new GpuMeshPassSettings();
        expect(settings.lodTrianglesPerPixel).toBe(new MeshPixelPassSettings().lodTrianglesPerPixel);
        const rig = await settledPass(world => {
            world.resources.insert(settings);
            addQuads(world, 1);
        });
        const sampledFilter = () => {
            const bindGroup = lastScenePass(rig.device)!.callsOf("setBindGroup").filter(call => call.args[0] === MATERIAL_BIND_GROUP).at(-1)!.args[1] as GPUBindGroupDescriptor;
            return ([...bindGroup.entries].find(entry => entry.binding === MATERIAL_SAMPLER_BINDING)!.resource as GPUSamplerDescriptor).magFilter;
        };
        const filters = [sampledFilter()];
        for (const filtering of [LINEAR_TEXTURE_FILTERING, NEAREST_TEXTURE_FILTERING]) {
            settings.textureFiltering = filtering;
            await settle(rig, 1);
            filters.push(sampledFilter());
        }
        expect(filters).toEqual(["nearest", "linear", "nearest"]);
    });

    test("a GpuSurfaceShader skips its entities until its pipeline is ready, then draws them with the registered shader in a batch of their own with their params", async () => {
        const mesh = quad(), rig = await settledPass(world => {
            world.resources.getOrCreate(GpuShaderLibrary).register(TOON, TOON_SOURCE);
            addQuads(world, 1, {mesh, shader: () => new GpuSurfaceShader(TOON, TOON_PARAMS)});
            addQuads(world, 2, {mesh});
        }, 1), {device} = rig;
        const drawn = () => [shadersOf(lastScenePass(device)!), drawsOf(lastScenePass(device)!).map(draw => [draw[1], draw[4]])];
        expect(drawn()).toEqual([[LIT_SURFACE_SHADER], [[2, 1]]]);
        await settle(rig);
        expect(drawn()).toEqual([[TOON, LIT_SURFACE_SHADER], [[1, 0], [2, 1]]]);
        const paramsOf = (instance: number) => {
            const start = instance * INSTANCE_FLOATS + INSTANCE_PARAMS_OFFSET;
            return [...writesTo(device, "instances").at(-1)!.subarray(start, start + SURFACE_SHADER_PARAMS)];
        };
        expect([paramsOf(0), paramsOf(2)]).toEqual([TOON_PARAMS, new Array(SURFACE_SHADER_PARAMS).fill(0)]);
    });

    test("neighbours share a batch only while their GpuSurfaceShaders have the same name and params", async () => {
        const mesh = quad(), otherParams = [...TOON_PARAMS.slice(0, -1), 0], rig = await settledPass(world => {
            world.resources.getOrCreate(GpuShaderLibrary).register(TOON, TOON_SOURCE);
            for (const params of [TOON_PARAMS, TOON_PARAMS, otherParams]) addQuads(world, 1, {mesh, shader: () => new GpuSurfaceShader(TOON, params)});
        }, 1);
        await settle(rig);
        const params = writesTo(rig.device, "instances").at(-1)!;
        expect([0, 1, 2].map(instance => params[instance * INSTANCE_FLOATS + INSTANCE_PARAMS_OFFSET + SURFACE_SHADER_PARAMS - 1])).toEqual([TOON_PARAMS.at(-1)!, TOON_PARAMS.at(-1)!, 0]);
    });

    test("the frame uniforms carry the seconds elapsed since the pass was created", async () => {
        const rig = await settledPass(world => addQuads(world, 1), 1);
        await new Promise<void>(done => setTimeout(done, CLOCK_ADVANCE_MS));
        await settle(rig, 1);
        const writes = writesTo(rig.device, "frame uniforms"), [first, last] = [writes[0], writes.at(-1)!].map(uniforms => uniforms[FRAME_TIME_OFFSET]);
        expect([writes[0].length, first >= 0]).toEqual([FRAME_UNIFORM_FLOATS, true]);
        expect(last - first).toBeGreaterThan(CLOCK_ADVANCE_MS * HALF / MS_PER_SECOND);
    });
});
