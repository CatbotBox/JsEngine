import {describe, expect, test} from "../../engine/testing/harness";
import {DebugWorld, World} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {Vec} from "../../engine/math/types/vec";
import {Quaternions} from "../../engine/math/quaternions";
import {Mesh} from "../../engine/rendering/3d/mesh";
import {RenderMesh} from "../../engine/rendering/3d/renderMesh";
import {MeshRenderSettings} from "../../engine/rendering/3d/meshRenderSettings";
import {MeshRenderStats} from "../../engine/rendering/3d/meshRenderStats";
import {DirectionalLight} from "../../engine/rendering/3d/lighting/directionalLight";
import {PointLight} from "../../engine/rendering/3d/lighting/pointLight";
import {SpotLight} from "../../engine/rendering/3d/lighting/spotLight";
import {RectAreaLight} from "../../engine/rendering/3d/lighting/rectAreaLight";
import {WorldSpaceRenderBounds} from "../../engine/rendering/worldSpaceRenderBounds";
import {LocalPosition, LocalRotation, LocalToWorld} from "../../engine/translation";
import {GpuMeshPassSystem} from "./gpuMeshPassSystem";
import {GpuMeshPassSettings} from "./gpuMeshPassSettings";
import {LIGHT_SHADOW_MAP_OFFSET, LIGHT_STRIDE_FLOATS, LIGHTS_HEADER_FLOATS, NO_SHADOW_MAP_SLOT} from "./gpuLightPacking";
import {GpuShadowSettings, MIN_SHADOW_MAP_SIZE} from "./gpuShadowSettings";
import {
    NO_SHADOWED_LIGHT,
    SHADOW_MAP_LAYER_OFFSET,
    SHADOW_MAP_PROJECTION_OFFSET,
    SHADOW_MAP_STRIDE_FLOATS,
    SHADOW_PROJECTION_CUBE,
    SHADOW_PROJECTION_ORTHOGRAPHIC,
    SHADOW_PROJECTION_PERSPECTIVE,
    SHADOWS_HEADER_FLOATS,
    SHADOWS_MAP_COUNT_OFFSET,
    SHADOWS_PRIMARY_LIGHT_OFFSET,
} from "./gpuShadowPacking";
import {
    DIRECTIONAL_SHADOW_MAPS_LABEL,
    NO_SHADOW_MAP_LABEL,
    POINT_SHADOW_MAPS_LABEL,
    SHADOW_CASTER_UNIFORMS_LABEL,
    SHADOW_INSTANCES_LABEL,
    SHADOW_PASS_LABEL,
    SHADOWS_LABEL,
    SPOT_SHADOW_EDGE_MARGIN_TEXELS,
    SPOT_SHADOW_MAPS_LABEL,
    SPOT_SHADOW_MAX_HALF_ANGLE,
    SPOT_SHADOW_MIN_HALF_ANGLE,
    spotShadowTanHalfAngleOf,
} from "./gpuShadowPass";
import {SHADOW_CASTER_CULL_MODE, SHADOW_MAP_FORMAT} from "./gpuShadowPipelineCache";
import {SHADOW_CASTER_SHADER_NAME, SHADOW_CASTER_UNIFORM_STRIDE_BYTES} from "./shaders/shadowCasterShader";
import {DIRECTIONAL_SHADOW_MAPS_BINDING, FRAME_BIND_GROUP, POINT_SHADOW_MAPS_BINDING, SHADOWS_BINDING, SPOT_SHADOW_MAPS_BINDING} from "./shaders/basicLitShader";
import {FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeGpuBuffer, FakeGpuTexture, FakeGpuTextureView, FakeRenderPass} from "./testing/fakeGpuDevice";
import {stepGpuWorld, createGpuTestWorld} from "./testing/gpuTestWorld";
import {quad, meshWithLods} from "./testing/gpuTestMeshes";
import type {GpuTestWorld} from "./testing/gpuTestWorld";

const SIZE = {widthPx: 64, heightPx: 48};
const SETTLE_STEPS = 3;
const QUAD_TRIANGLES = 2;
const TRIANGLE_CORNERS = 3;
const UNLIT = NO_SHADOW_MAP_SLOT;
const IN_FRONT_Z = 4;
const BEHIND_CAMERA_Z = -4;
const FAR_TO_THE_SIDE_X = 500;
const MAP_SIZE = 256;
const OTHER_MAP_SIZE = 512;
const SPOT_MAP_SIZE = 128;
const POINT_MAP_SIZE = 64;
const SLOPE_BIAS = 2;
const OTHER_SLOPE_BIAS = 3;
const EVICT_AFTER_FRAMES = 3;
const CUBE_FACES = 6;
const DOWNWARD_TILT_RAD = 0.6;
const LIGHT_RANGE = 20;
const LAMP_Z = 2;
const SPOT_OUTER_CONE = 0.5;
const DIGITS = 6;
const MAP_BINDINGS = [DIRECTIONAL_SHADOW_MAPS_BINDING, SPOT_SHADOW_MAPS_BINDING, POINT_SHADOW_MAPS_BINDING];
const SHADOW_TEXTURE_LABELS = [NO_SHADOW_MAP_LABEL, DIRECTIONAL_SHADOW_MAPS_LABEL, SPOT_SHADOW_MAPS_LABEL, POINT_SHADOW_MAPS_LABEL];

interface ShadowRig extends GpuTestWorld {
    readonly shadows: GpuShadowSettings;
}

function turned(pitchRad: number, yawRad: number): LocalRotation {
    const rotation = Quaternions.eulerToQuat(Vec.alloc3(pitchRad, yawRad, 0));
    return new LocalRotation(Vec.x(rotation), Vec.y(rotation), Vec.z(rotation), Vec.w(rotation));
}

function addSun(world: World, pitchRad: number = 0): void {
    world.entityManager.createEntity("sun", [new DirectionalLight(), turned(pitchRad, 0), new LocalToWorld()]);
}

function addLight(world: World, light: PointLight | SpotLight | RectAreaLight, z: number, yawRad: number = 0): void {
    light.castsShadows = true;
    world.entityManager.createEntity("light", [light, new LocalPosition(0, 0, z), turned(0, yawRad), new LocalToWorld()]);
}

function addSpot(world: World): void {
    addLight(world, new SpotLight(LIGHT_RANGE), 0);
}

function addLamp(world: World, z: number = LAMP_Z): PointLight {
    const lamp = new PointLight(LIGHT_RANGE);
    addLight(world, lamp, z);
    return lamp;
}

function addQuadAt(world: World, x: number, z: number, mesh: Mesh = quad()): RenderMesh {
    const renderMesh = new RenderMesh(mesh);
    world.entityManager.createEntity("quad", [renderMesh, new LocalToWorld(), new LocalPosition(x, 0, z)]);
    return renderMesh;
}

async function settledWith(populate: (world: World, shadows: GpuShadowSettings) => void, WorldType: typeof World = DebugWorld): Promise<ShadowRig> {
    const rig = createGpuTestWorld(SIZE, WorldType), {world} = rig;
    world.resources.insert(Object.assign(new GpuMeshPassSettings(), {evictUnusedAfterFrames: EVICT_AFTER_FRAMES}));
    world.getOrCreateSystem(GpuMeshPassSystem);
    const shadows = Object.assign(new GpuShadowSettings(), {mapSize: MAP_SIZE, spotMapSize: SPOT_MAP_SIZE, pointMapSize: POINT_MAP_SIZE, slopeBias: SLOPE_BIAS});
    world.resources.insert(shadows);
    populate(world, shadows);
    await settle(rig);
    return {...rig, shadows};
}

async function settle(rig: GpuTestWorld, steps: number = SETTLE_STEPS): Promise<void> {
    await stepGpuWorld(rig, steps);
    expect(rig.errors).toEqual([]);
}

function passesLabelled(device: FakeGpuDevice, label: string): FakeRenderPass[] {
    return device.submittedPasses.filter(pass => pass.descriptor.label === label);
}

function lastScene(device: FakeGpuDevice): FakeRenderPass {
    return passesLabelled(device, "scene").at(-1)!;
}

function lastShadowSubmission(device: FakeGpuDevice): FakeRenderPass[] {
    const submissions = device.queue.submissions.map(buffers => buffers.flatMap(buffer => [...buffer.passes]));
    return submissions.filter(passes => passes.some(pass => pass.descriptor.label === SHADOW_PASS_LABEL)).at(-1) ?? [];
}

function drawsOf(pass: FakeRenderPass): number[][] {
    return pass.callsOf("drawIndexed").map(call => call.args as number[]);
}

function instancesDrawn(pass: FakeRenderPass): number {
    return drawsOf(pass).reduce((sum, [, instances]) => sum + instances, 0);
}

function renderedView(pass: FakeRenderPass): FakeGpuTextureView {
    return pass.descriptor.depthStencilAttachment!.view as unknown as FakeGpuTextureView;
}

function renderedLayer(pass: FakeRenderPass): [string | undefined, number | undefined] {
    const {texture, descriptor} = renderedView(pass);
    return [texture.descriptor.label, descriptor.baseArrayLayer];
}

function boundFrameEntry(device: FakeGpuDevice, binding: number): unknown {
    const bindGroup = lastScene(device).callsOf("setBindGroup").filter(call => call.args[0] === FRAME_BIND_GROUP).at(-1)!.args[1] as GPUBindGroupDescriptor;
    return [...bindGroup.entries].find(entry => entry.binding === binding)!.resource;
}

function boundViews(device: FakeGpuDevice): FakeGpuTextureView[] {
    return MAP_BINDINGS.map(binding => boundFrameEntry(device, binding) as FakeGpuTextureView);
}

function boundLabels(device: FakeGpuDevice): (string | undefined)[] {
    return boundViews(device).map(view => view.texture.descriptor.label);
}

function writesTo(device: FakeGpuDevice, label: string): Float32Array[] {
    return device.queue.bufferWrites.filter(write => write.buffer.descriptor.label === label).map(write => write.data as Float32Array);
}

interface ShadowRecords {
    readonly primaryLight: number;
    readonly maps: number[][];
}

function lastShadowRecords(device: FakeGpuDevice): ShadowRecords {
    const data = writesTo(device, SHADOWS_LABEL).at(-1)!, words = new Uint32Array(data.buffer, data.byteOffset, data.length);
    return {
        primaryLight: words[SHADOWS_PRIMARY_LIGHT_OFFSET],
        maps: Array.from({length: words[SHADOWS_MAP_COUNT_OFFSET]}, (_, record) => {
            const o = SHADOWS_HEADER_FLOATS + record * SHADOW_MAP_STRIDE_FLOATS;
            return [words[o + SHADOW_MAP_PROJECTION_OFFSET], words[o + SHADOW_MAP_LAYER_OFFSET]];
        }),
    };
}

function lightShadowSlots(device: FakeGpuDevice, lights: number): number[] {
    const data = writesTo(device, "scene lights").at(-1)!;
    return Array.from({length: lights}, (_, light) => data[LIGHTS_HEADER_FLOATS + light * LIGHT_STRIDE_FLOATS + LIGHT_SHADOW_MAP_OFFSET]);
}

function mapArrays(device: FakeGpuDevice, label: string): [boolean, GPUExtent3D][] {
    return device.textures.filter(texture => texture.descriptor.label === label).map(texture => [texture.destroyed, texture.descriptor.size]);
}

function mapSize(side: number, layers: number): GPUExtent3D {
    return {width: side, height: side, depthOrArrayLayers: layers};
}

function liveShadowTextures(device: FakeGpuDevice): (string | undefined)[] {
    return device.liveTextures().map(texture => texture.descriptor.label).filter(label => SHADOW_TEXTURE_LABELS.includes(label ?? ""));
}

function slopeBiases(device: FakeGpuDevice): (number | undefined)[] {
    return shadowPipelines(device).map(pipeline => pipeline.depthStencil?.depthBiasSlopeScale);
}

function shadowPipelines(device: FakeGpuDevice): GPURenderPipelineDescriptor[] {
    return device.pipelines.filter(pipeline => pipeline.label?.startsWith(`${SHADOW_CASTER_SHADER_NAME}|`));
}

describe("GpuMeshPassSystem shadows", () => {
    test("without GpuShadowSettings there are no shadow passes, maps or instances: one 1x1 placeholder is bound for every map binding and no light has a map", async () => {
        const {device} = await settledWith(world => {
            world.resources.remove(GpuShadowSettings);
            addSun(world);
            addLamp(world);
            addQuadAt(world, 0, IN_FRONT_Z);
        });
        expect([passesLabelled(device, SHADOW_PASS_LABEL), liveShadowTextures(device), writesTo(device, SHADOW_INSTANCES_LABEL)]).toEqual([[], [NO_SHADOW_MAP_LABEL], []]);
        expect([lastShadowRecords(device), writesTo(device, SHADOWS_LABEL).length]).toEqual([{primaryLight: NO_SHADOWED_LIGHT, maps: []}, 1]);
        expect(lightShadowSlots(device, 2)).toEqual([UNLIT, UNLIT]);
        const views = boundViews(device);
        expect(views.map(({texture, descriptor}) => [texture.descriptor.size, texture.descriptor.format, descriptor.dimension]))
            .toEqual(["2d-array", "2d-array", "cube-array"].map(dimension => [mapSize(1, CUBE_FACES), SHADOW_MAP_FORMAT, dimension]));
        expect((boundFrameEntry(device, SHADOWS_BINDING) as {buffer: FakeGpuBuffer}).buffer.descriptor.label).toBe(SHADOWS_LABEL);
        expect(instancesDrawn(lastScene(device))).toBe(1);
    });

    test("settings without a casting light, or with no strength or no map size, keep shadows off; a lamp only casts once it opts in", async () => {
        const lamp = new PointLight(LIGHT_RANGE);
        const rig = await settledWith(world => {
            world.entityManager.createEntity("lamp", [lamp, new LocalPosition(0, 0, LAMP_Z), new LocalToWorld()]);
            addQuadAt(world, 0, IN_FRONT_Z);
        }), {device, shadows} = rig;
        expect(passesLabelled(device, SHADOW_PASS_LABEL)).toEqual([]);
        addSun(rig.world);
        for (const off of [{strength: 0}, {strength: new GpuShadowSettings().strength, mapSize: 0}]) {
            Object.assign(shadows, off);
            await settle(rig);
            expect([passesLabelled(device, SHADOW_PASS_LABEL), lastShadowRecords(device).maps]).toEqual([[], []]);
        }
        lamp.castsShadows = true;
        await settle(rig);
        expect(lastShadowSubmission(device).length).toBe(CUBE_FACES);
    });

    test("a directional map is a depth-only pass submitted before the scene that draws casters the camera culls, such as one behind it", async () => {
        const {world, device} = await settledWith(world => {
            const mesh = quad();
            addSun(world);
            addQuadAt(world, 0, IN_FRONT_Z, mesh);
            addQuadAt(world, 0, BEHIND_CAMERA_Z, mesh);
        });
        const scene = lastScene(device), shadow = passesLabelled(device, SHADOW_PASS_LABEL).at(-1)!, passes = device.submittedPasses;
        expect([instancesDrawn(scene), world.resources.get(MeshRenderStats).trianglesDrawn, drawsOf(shadow)]).toEqual([1, QUAD_TRIANGLES, [[QUAD_TRIANGLES * TRIANGLE_CORNERS, 2, 0, 0, 0]]]);
        expect(passes.indexOf(shadow)).toBeLessThan(passes.indexOf(scene));
        const {depthLoadOp, depthStoreOp, depthClearValue} = shadow.descriptor.depthStencilAttachment!;
        expect([[...shadow.descriptor.colorAttachments], depthLoadOp, depthStoreOp, depthClearValue]).toEqual([[], "clear", "store", 1]);
        expect([renderedLayer(shadow), renderedView(shadow).descriptor.dimension]).toEqual([[DIRECTIONAL_SHADOW_MAPS_LABEL, 0], "2d"]);
        const [sampled] = boundViews(device);
        expect([sampled.texture, sampled.texture.descriptor.size, sampled.descriptor.dimension]).toEqual([renderedView(shadow).texture, mapSize(MAP_SIZE, 1), "2d-array"]);
        expect(writesTo(device, SHADOW_INSTANCES_LABEL).length).toBe(SETTLE_STEPS);
    });

    test("a point light renders six faces into one cube of the cube array, drawing each caster only in the faces that see it", async () => {
        const {device} = await settledWith(world => {
            addLamp(world);
            addQuadAt(world, 0, IN_FRONT_Z);
            addQuadAt(world, 0, BEHIND_CAMERA_Z);
        });
        const passes = lastShadowSubmission(device), faces = [0, 1, 2, 3, 4, 5];
        expect(passes.map(renderedLayer)).toEqual(faces.map(face => [POINT_SHADOW_MAPS_LABEL, face]));
        expect(passes.map(instancesDrawn)).toEqual([0, 0, 0, 0, 1, 1]);
        const casterBindings = passes.map(pass => pass.callsOf("setBindGroup")[0].args);
        expect(casterBindings.map(([, , offsets, start]) => [start, (offsets as Uint32Array)[start as number]])).toEqual(faces.map(face => [face, face * SHADOW_CASTER_UNIFORM_STRIDE_BYTES]));
        const {texture, descriptor} = boundViews(device)[2];
        expect([texture.descriptor.size, descriptor.dimension, descriptor.arrayLayerCount]).toEqual([mapSize(POINT_MAP_SIZE, CUBE_FACES), "cube-array", CUBE_FACES]);
    });

    test("sun, spot and lamp each get a record and a map of their own kind and size, in one encoder of eight passes, and the sun stays the primary shadowed light", async () => {
        const {device} = await settledWith(world => {
            addLamp(world);
            addSpot(world);
            addSun(world);
            addQuadAt(world, 0, IN_FRONT_Z);
        });
        const passes = lastShadowSubmission(device);
        expect(passes.map(pass => renderedLayer(pass)[0])).toEqual([DIRECTIONAL_SHADOW_MAPS_LABEL, SPOT_SHADOW_MAPS_LABEL, ...new Array(CUBE_FACES).fill(POINT_SHADOW_MAPS_LABEL)]);
        expect(instancesDrawn(passes[1])).toBe(1);
        expect(boundViews(device).map(view => view.texture.descriptor.size)).toEqual([mapSize(MAP_SIZE, 1), mapSize(SPOT_MAP_SIZE, 1), mapSize(POINT_MAP_SIZE, CUBE_FACES)]);
        expect(lastShadowRecords(device)).toEqual({primaryLight: 0, maps: [[SHADOW_PROJECTION_ORTHOGRAPHIC, 0], [SHADOW_PROJECTION_PERSPECTIVE, 0], [SHADOW_PROJECTION_CUBE, 0]]});
        expect(lightShadowSlots(device, 3)).toEqual([0, 2, 1]);
    });

    test("a spot light alone leaves the other maps on the placeholder and no light primary", async () => {
        const {device} = await settledWith(world => {
            addSpot(world);
            addQuadAt(world, 0, IN_FRONT_Z);
        });
        expect(boundLabels(device)).toEqual([NO_SHADOW_MAP_LABEL, SPOT_SHADOW_MAPS_LABEL, NO_SHADOW_MAP_LABEL]);
        expect([lastShadowRecords(device), lightShadowSlots(device, 1)]).toEqual([{primaryLight: NO_SHADOWED_LIGHT, maps: [[SHADOW_PROJECTION_PERSPECTIVE, 0]]}, [0]]);
    });

    test("over budget, the extra lights keep no map and their slots say so", async () => {
        const {device} = await settledWith((world, shadows) => {
            shadows.maxPointShadows = 2;
            for (const further of [0, 1, 2]) addLamp(world, LAMP_Z + further);
            addQuadAt(world, 0, IN_FRONT_Z);
        });
        expect([lightShadowSlots(device, 3), lastShadowSubmission(device).length]).toEqual([[0, 1, UNLIT], 2 * CUBE_FACES]);
    });

    test("a rect light casts through a cube but not behind its emitter", async () => {
        const cast = async (yawRad: number) => {
            const {device} = await settledWith(world => {
                addLight(world, new RectAreaLight(LIGHT_RANGE), LAMP_Z, yawRad);
                addQuadAt(world, 0, IN_FRONT_Z);
            });
            return [lastShadowSubmission(device).map(instancesDrawn), lightShadowSlots(device, 1)];
        };
        expect([await cast(0), await cast(Math.PI)]).toEqual([[[0, 0, 0, 0, 1, 0], [0]], [[], [UNLIT]]]);
    });

    test("a spot map's frustum covers the outer cone plus a filter margin, and stays short of a half turn", () => {
        const margin = SPOT_MAP_SIZE / (SPOT_MAP_SIZE - 2 * SPOT_SHADOW_EDGE_MARGIN_TEXELS);
        for (const [coneRad, coveredRad] of [[SPOT_OUTER_CONE, SPOT_OUTER_CONE], [Math.PI / 2, SPOT_SHADOW_MAX_HALF_ANGLE], [0, SPOT_SHADOW_MIN_HALF_ANGLE]]) {
            expect(spotShadowTanHalfAngleOf(Math.cos(coneRad), SPOT_MAP_SIZE)).toBeCloseTo(Math.tan(coveredRad) * margin, DIGITS);
        }
    });

    test("the caster pipeline is depth-only, culls no faces, carries the slope bias, and is cached and evicted like the others", async () => {
        const rig = await settledWith(world => {
            addSun(world);
            addQuadAt(world, 0, IN_FRONT_Z);
        }), {device, shadows} = rig;
        const [{fragment, primitive, depthStencil}] = shadowPipelines(device);
        expect([fragment, primitive?.cullMode, depthStencil?.format, depthStencil?.depthCompare]).toEqual([undefined, "none", SHADOW_MAP_FORMAT, "less"]);
        expect(slopeBiases(device)).toEqual([SLOPE_BIAS]);
        for (const [slopeBias, steps] of [[OTHER_SLOPE_BIAS, SETTLE_STEPS], [SLOPE_BIAS, EVICT_AFTER_FRAMES + SETTLE_STEPS], [OTHER_SLOPE_BIAS, 1]]) {
            shadows.slopeBias = slopeBias;
            await settle(rig, steps);
        }
        expect(slopeBiases(device)).toEqual([SLOPE_BIAS, OTHER_SLOPE_BIAS, OTHER_SLOPE_BIAS]);
    });

    test("a map array is kept while its size and budget hold, replaced on a size change, grown for more lights, shrunk with the budget, and destroyed once unused past eviction", async () => {
        const rig = await settledWith(world => {
            addSun(world);
            addQuadAt(world, 0, IN_FRONT_Z);
        }), {world, device, shadows} = rig;
        shadows.mapSize = OTHER_MAP_SIZE;
        await settle(rig);
        expect(mapArrays(device, DIRECTIONAL_SHADOW_MAPS_LABEL)).toEqual([[true, mapSize(MAP_SIZE, 1)], [false, mapSize(OTHER_MAP_SIZE, 1)]]);
        expect(boundViews(device)[0].texture.descriptor.size).toEqual(mapSize(OTHER_MAP_SIZE, 1));

        addLamp(world, LAMP_Z);
        addLamp(world, LAMP_Z + 1);
        await settle(rig);
        expect(mapArrays(device, POINT_SHADOW_MAPS_LABEL)).toEqual([[false, mapSize(POINT_MAP_SIZE, 2 * CUBE_FACES)]]);
        shadows.maxPointShadows = 1;
        await settle(rig);
        expect(mapArrays(device, POINT_SHADOW_MAPS_LABEL)).toEqual([[true, mapSize(POINT_MAP_SIZE, 2 * CUBE_FACES)], [false, mapSize(POINT_MAP_SIZE, CUBE_FACES)]]);
        const made = () => [device.textures.length, device.buffers.length, device.bindGroups.length], settled = made();
        await settle(rig, SETTLE_STEPS + 1);
        expect(made()).toEqual(settled);

        world.resources.remove(GpuShadowSettings);
        await settle(rig, 1);
        expect(boundLabels(device)).toEqual([NO_SHADOW_MAP_LABEL, NO_SHADOW_MAP_LABEL, NO_SHADOW_MAP_LABEL]);
        expect([lastShadowRecords(device).maps, lightShadowSlots(device, 3)]).toEqual([[], [UNLIT, UNLIT, UNLIT]]);
        expect(liveShadowTextures(device).length).toBe(3);
        await settle(rig, EVICT_AFTER_FRAMES + 1);
        expect(liveShadowTextures(device)).toEqual([NO_SHADOW_MAP_LABEL]);
    });

    test("casters beside the light box are left out of the directional map", async () => {
        const {device} = await settledWith(world => {
            addSun(world, DOWNWARD_TILT_RAD);
            for (const x of [0, FAR_TO_THE_SIDE_X]) addQuadAt(world, x, IN_FRONT_Z);
        });
        expect(lastShadowSubmission(device).map(instancesDrawn)).toEqual([1]);
    });

    test("a mesh that opts out of casting is left out of the shadow map but still drawn in the scene, casts again once it opts back in, and the sun keeps no map once every mesh has", async () => {
        const quads: RenderMesh[] = [];
        const rig = await settledWith(world => {
            addSun(world);
            for (const castsShadows of [new RenderMesh(quad()).castsShadows, false]) quads.push(Object.assign(addQuadAt(world, 0, IN_FRONT_Z), {castsShadows}));
        }), {device} = rig;
        const drawn = () => [instancesDrawn(lastScene(device)), lastShadowSubmission(device).map(instancesDrawn)];
        expect(drawn()).toEqual([2, [1]]);
        quads[1].castsShadows = true;
        await settle(rig);
        expect(drawn()).toEqual([2, [2]]);
        const passes = passesLabelled(device, SHADOW_PASS_LABEL).length;
        for (const renderMesh of quads) renderMesh.castsShadows = false;
        await settle(rig);
        expect([passesLabelled(device, SHADOW_PASS_LABEL).length - passes, lightShadowSlots(device, 1), instancesDrawn(lastScene(device))]).toEqual([0, [UNLIT], 2]);
    });

    test("an opted-out mesh without world-space bounds is left out of every map too", async () => {
        const unbounded: Entity[] = [];
        const {world, device} = await settledWith(world => {
            addSun(world);
            addLamp(world);
            for (const castsShadows of [true, false]) {
                const entity = world.entityManager.createEntity("quad", [Object.assign(new RenderMesh(quad()), {castsShadows}), new LocalToWorld(), new LocalPosition(0, 0, IN_FRONT_Z)]);
                world.entityManager.removeComponent(entity, WorldSpaceRenderBounds);
                unbounded.push(entity);
            }
        });
        expect(unbounded.filter(entity => world.entityManager.hasComponent(entity, WorldSpaceRenderBounds))).toEqual([]);
        expect(instancesDrawn(lastScene(device))).toBe(2);
        expect(lastShadowSubmission(device).map(instancesDrawn)).toEqual(new Array(1 + CUBE_FACES).fill(1));
    });

    test("casters pick a LOD level from their footprint in the shadow map, or the base level with LOD off", async () => {
        const mesh = meshWithLods(), meshSettings = Object.assign(new MeshRenderSettings(), {lod: true});
        const rig = await settledWith((world, shadows) => {
            addSun(world);
            shadows.mapSize = MIN_SHADOW_MAP_SIZE;
            world.resources.insert(meshSettings);
            addQuadAt(world, 0, IN_FRONT_Z, mesh);
        });
        const indicesDrawn = () => lastShadowSubmission(rig.device).flatMap(drawsOf).map(([indices]) => indices);
        expect(indicesDrawn()).toEqual([mesh.lods.at(-1)!.triangleCount * TRIANGLE_CORNERS]);
        meshSettings.lod = false;
        await settle(rig);
        expect(indicesDrawn()).toEqual([mesh.triangleCount * TRIANGLE_CORNERS]);
    });

    test("destroying the world destroys every map array, the placeholder and every shadow buffer", async () => {
        const {world, device} = await settledWith(world => {
            addSun(world);
            addSpot(world);
            addLamp(world);
            addQuadAt(world, 0, IN_FRONT_Z);
        }, World);
        expect(liveShadowTextures(device).length).toBe(SHADOW_TEXTURE_LABELS.length);
        const buffers = device.liveBuffers().map(buffer => buffer.descriptor.label);
        expect([SHADOWS_LABEL, SHADOW_CASTER_UNIFORMS_LABEL, SHADOW_INSTANCES_LABEL].filter(label => !buffers.includes(label))).toEqual([]);
        world.stop();
        expect([device.liveBuffers(), device.liveTextures()]).toEqual([[], []]);
    });
});
