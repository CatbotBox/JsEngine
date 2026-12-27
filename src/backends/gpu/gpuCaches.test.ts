import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {Material} from "../../engine/rendering/3d/material";
import {Texture} from "../../engine/rendering/3d/texture";
import {FaceCulling} from "../../engine/rendering/3d/faceCulling";
import {GpuMeshCache} from "./gpuMeshCache";
import {GpuMaterialCache, materialSamplerDescriptor} from "./gpuMaterialCache";
import {packMaterial, specularCutoffOf} from "./gpuMaterialPacking";
import {GpuTextureCache} from "./gpuTextureCache";
import {GpuPipelineCache} from "./gpuPipelineCache";
import {cullModeOf, SOFTWARE_FRONT_FACE} from "./gpuFaceCulling";
import {GpuShaderLibrary} from "./gpuShaderLibrary";
import {LIT_SURFACE_SHADER} from "./gpuSurfaceShader";
import type {GpuShader} from "./gpuTypes";
import {
    assembleSurfaceShader,
    BASIC_LIT,
    HIGHEST_NORMAL_DOT_HALF,
    MATERIAL_SAMPLER_BINDING,
    MATERIAL_SPECULAR_CUTOFF_OFFSET,
    MATERIAL_SPECULAR_TEXTURE_BINDING,
    MATERIAL_TEXTURE_BINDING,
    MATERIAL_TEXTURED,
    MATERIAL_TEXTURED_OFFSET,
    MATERIAL_UNIFORM_FLOATS,
    MATERIAL_UNTEXTURED,
    SURFACE_FUNCTION_SIGNATURE,
} from "./shaders/basicLitShader";
import {LINEAR_TEXTURE_FILTERING, MULTISAMPLE_COUNT, NEAREST_TEXTURE_FILTERING, SINGLE_SAMPLE_COUNT} from "./gpuMeshPassSettings";
import type {GpuTextureFiltering} from "./gpuMeshPassSettings";
import {compilationError, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeGpuShaderModule, FakeGpuTextureView} from "./testing/fakeGpuDevice";
import {consoleRecorderPerTest} from "./testing/consoleRecording";
import {quad} from "./testing/gpuTestMeshes";
import {nextTask} from "./testing/gpuTestWorld";

const EVICT_AFTER_FRAMES = 3;
const FRAME = 1;
const EVICTION_FRAME = FRAME + EVICT_AFTER_FRAMES + 1;
const FORMAT: GPUTextureFormat = "bgra8unorm";
const OTHER_FORMAT: GPUTextureFormat = "rgba8unorm";
const SHININESS = 32;
const TOON = "toon";
const PULSE = "pulse";
const BROKEN = "broken";
const UNLINKABLE = "unlinkable";
const TOON_SOURCE = `${SURFACE_FUNCTION_SIGNATURE} {
    return vec4f(input.lit.rgb * 0.5, 1.0);
}`;
const PULSE_SOURCE = `${SURFACE_FUNCTION_SIGNATURE} {
    return vec4f(input.lit.rgb * sin(input.time), 1.0);
}`;
const PULSE_FASTER_SOURCE = `${SURFACE_FUNCTION_SIGNATURE} {
    return vec4f(input.lit.rgb * sin(input.time * 2.0), 1.0);
}`;
const BROKEN_SOURCE = `${SURFACE_FUNCTION_SIGNATURE} {
    return oops;
}`;
const BROKEN_TOKEN = "oops";
const BROKEN_COLUMN = 12;
const PIPELINE_FAILURE = "entry point not found";
const SETTLE_TASKS = 3;
const MANY_FRAMES = 6;

const recordConsole = consoleRecorderPerTest();

async function settle(): Promise<void> {
    for (let i = 0; i < SETTLE_TASKS; i++) await nextTask();
}

function pipelineCache(device: FakeGpuDevice): GpuPipelineCache {
    return new GpuPipelineCache(device, device.createPipelineLayout({bindGroupLayouts: []}));
}

function pipelineOf(cache: GpuPipelineCache, shader: GpuShader, culling: FaceCulling = FaceCulling.BackFaces, frame: number = FRAME): GPURenderPipeline | undefined {
    return cache.pipelineFor(shader, culling, FORMAT, MULTISAMPLE_COUNT, frame);
}

function descriptorOf(pipeline: GPURenderPipeline): GPURenderPipelineDescriptor {
    return pipeline as unknown as GPURenderPipelineDescriptor;
}

function shaderNameOf(pipeline: GPURenderPipeline): string {
    return descriptorOf(pipeline).label!.split("|")[0];
}

function codeOf(pipeline: GPURenderPipeline): string {
    return (descriptorOf(pipeline).vertex.module as unknown as FakeGpuShaderModule).descriptor.code;
}

async function readyPipeline(cache: GpuPipelineCache, shader: GpuShader, culling: FaceCulling = FaceCulling.BackFaces): Promise<GPURenderPipeline> {
    for (let compileThenCreate = 0; compileThenCreate < 2; compileThenCreate++) {
        pipelineOf(cache, shader, culling);
        await settle();
    }
    return pipelineOf(cache, shader, culling)!;
}

function modulesOf(device: FakeGpuDevice, name: string): number {
    return device.shaderModules.filter(module => module.label === name).length;
}

function lineOf(code: string, token: string): number {
    return code.split("\n").findIndex(line => line.includes(token)) + 1;
}

function texture(): Texture {
    return Texture.fromRgba(1, 1, new Uint8Array([0xFF, 0xFF, 0xFF, 0xFF]));
}

class MaterialCaches {
    public readonly device = new FakeGpuDevice();
    public readonly textures = new GpuTextureCache(this.device);
    public readonly materials = new GpuMaterialCache(this.device, this.device.createBindGroupLayout({entries: []}), this.textures);

    public prepare(material: Material, {textured = true, filtering = NEAREST_TEXTURE_FILTERING, frame = FRAME} = {}): ReturnType<GpuMaterialCache["prepare"]> {
        return this.materials.prepare(material, textured, filtering, frame);
    }

    public evict(frame: number): void {
        this.materials.evictUnused(frame, EVICT_AFTER_FRAMES);
        this.textures.evictUnused(frame, EVICT_AFTER_FRAMES);
    }
}

function boundResource(bindGroup: GPUBindGroup, binding: number): unknown {
    return [...(bindGroup as unknown as GPUBindGroupDescriptor).entries].find(entry => entry.binding === binding)!.resource;
}

function boundTexture(bindGroup: GPUBindGroup, binding: number): GPUTextureDescriptor {
    return (boundResource(bindGroup, binding) as FakeGpuTextureView).texture.descriptor;
}

describe("GpuMeshCache", () => {
    test("uploads a mesh once while frames draw it, evicts one unused for more than the given frames with its buffers, uploads it again on return, and dispose destroys the rest", () => {
        const device = new FakeGpuDevice(), cache = new GpuMeshCache(device), kept = quad(), dropped = quad();
        const first = cache.ensure(kept, FRAME);
        cache.ensure(dropped, FRAME);
        expect(first.ranges).toEqual([{material: 0, firstIndex: 0, indexCount: 6}]);
        const sizes: number[] = [];
        for (let frame = FRAME + 1; frame <= EVICTION_FRAME; frame++) {
            expect(cache.ensure(kept, frame)).toBe(first);
            cache.evictUnused(frame, EVICT_AFTER_FRAMES);
            sizes.push(cache.size);
        }
        expect([sizes, device.buffers.map(buffer => buffer.destroyed), device.queue.bufferWrites.length]).toEqual([[2, 2, 2, 1], [false, false, true, true], 4]);
        cache.ensure(dropped, EVICTION_FRAME + 1);
        expect(device.buffers.length).toBe(6);
        cache.dispose();
        expect([device.liveBuffers().length, cache.size]).toEqual([0, 0]);
    });
});

describe("GpuMaterialCache", () => {
    test("a texture shared by two materials, as diffuse and as gloss map, is uploaded once", () => {
        const caches = new MaterialCaches(), shared = texture();
        caches.prepare(Object.assign(new Material("a"), {diffuseTexture: shared}));
        caches.prepare(Object.assign(new Material("b"), {diffuseTexture: shared, specularTexture: shared}));
        expect(caches.device.textures.map(uploaded => uploaded.descriptor.label)).toEqual(["material texture", "white"]);
        expect(caches.materials.size).toBe(2);
    });

    test("writes the uniform on creation and again only when the packed values change", () => {
        const caches = new MaterialCaches(), material = Object.assign(new Material("m", Color.hex("#336699")), {diffuseTexture: texture()});
        const writes = (textured: boolean) => caches.device.queue.writesTo(caches.prepare(material, {textured}).uniformBuffer).map(({data}) => (data as Float32Array)[MATERIAL_TEXTURED_OFFSET]);
        writes(true);
        expect(writes(true)).toEqual([MATERIAL_TEXTURED]);
        writes(false);
        expect(writes(false)).toEqual([MATERIAL_TEXTURED, MATERIAL_UNTEXTURED]);
        material.diffuseColor = Color.hex("#ffffff");
        expect(writes(false).length).toBe(3);
    });

    test("binds the diffuse and gloss textures, the white one where there is none, and the filtering's sampler, rebinding when one changes and keeping the uniform buffer", () => {
        const caches = new MaterialCaches(), material = new Material("m");
        const bound = (filtering: GpuTextureFiltering = NEAREST_TEXTURE_FILTERING) => {
            const {bindGroup} = caches.prepare(material, {filtering});
            expect(caches.prepare(material, {filtering, textured: false}).bindGroup).toBe(bindGroup);
            const [diffuse, gloss] = [MATERIAL_TEXTURE_BINDING, MATERIAL_SPECULAR_TEXTURE_BINDING].map(binding => boundTexture(bindGroup, binding).label);
            return [diffuse, gloss, (boundResource(bindGroup, MATERIAL_SAMPLER_BINDING) as GPUSamplerDescriptor).magFilter];
        };
        expect(bound()).toEqual(["white", "white", "nearest"]);
        material.specularTexture = texture();
        expect(bound()).toEqual(["white", "material texture", "nearest"]);
        material.diffuseTexture = texture();
        expect(bound()).toEqual(["material texture", "material texture", "nearest"]);
        expect(bound(LINEAR_TEXTURE_FILTERING)).toEqual(["material texture", "material texture", "linear"]);
        expect(caches.device.buffers.length).toBe(1);
        caches.prepare(new Material("other"));
        expect(caches.device.samplers.length).toBe(2);
    });

    test("packs the material as diffuse, emissive, specular with shininess, then the textured flag and the specular cutoff", () => {
        const material = Object.assign(new Material("m", Color.hex("#ff8000")), {emissiveColor: Color.hex("#0000ff"), specularColor: Color.hex("#ffffff"), shininess: SHININESS});
        const packed = new Float32Array(MATERIAL_UNIFORM_FLOATS);
        packMaterial(material, true, packed);
        expect([...packed]).toEqual([...new Float32Array([1, 0x80 / 0xFF, 0, 1, 0, 0, 1, 0, 1, 1, 1, SHININESS, MATERIAL_UNTEXTURED, specularCutoffOf(material), 0, 0])]);
        expect(MATERIAL_SPECULAR_CUTOFF_OFFSET).toBe(MATERIAL_TEXTURED_OFFSET + 1);
    });

    test("the specular cutoff is the n.h whose highlight drops below 0.005, and above any n.h when the material has no specular colour", () => {
        const cutoffOf = (specularColor: Color, shininess: number) => specularCutoffOf(Object.assign(new Material("m"), {specularColor, shininess}));
        expect(Math.pow(cutoffOf(Color.hex("#333333"), SHININESS), SHININESS)).toBeCloseTo(0.005, 9);
        expect(cutoffOf(Color.hex("#333333"), 0)).toBe(0);
        expect(cutoffOf(Color.BLACK, SHININESS)).toBeGreaterThan(HIGHEST_NORMAL_DOT_HALF);
    });

    test("a material unused for more than the given frames loses its uniform buffer, and textures no material binds are destroyed, one a drawn material stopped binding among them", () => {
        const caches = new MaterialCaches(), {device, materials, textures} = caches;
        const textured = (name: string) => Object.assign(new Material(name), {diffuseTexture: texture()});
        const steady = Object.assign(textured("steady"), {specularTexture: texture()}), changing = textured("changing"), dropped = textured("dropped");
        for (const material of [steady, changing, dropped]) caches.prepare(material);
        const [diffuse, gloss, replaced, white, unbound] = device.textures;
        changing.diffuseTexture = texture();
        const sizes: number[] = [];
        for (let frame = FRAME + 1; frame <= EVICTION_FRAME; frame++) {
            for (const material of [steady, changing]) caches.prepare(material, {frame});
            caches.evict(frame);
            sizes.push(materials.size);
        }
        expect([sizes, textures.size, device.buffers.map(buffer => buffer.destroyed)]).toEqual([[3, 3, 3, 2], 3, [false, false, true]]);
        expect([diffuse, gloss, white, replaced, unbound].map(uploaded => uploaded.destroyed)).toEqual([false, false, false, true, true]);
        expect(boundTexture(caches.prepare(changing, {frame: EVICTION_FRAME}).bindGroup, MATERIAL_TEXTURE_BINDING)).toBe(device.textures[5].descriptor);
        caches.prepare(dropped, {frame: EVICTION_FRAME});
        expect(device.buffers.length).toBe(4);
    });

    test("nearest filters magnification, minification and mip levels by nearest texel, linear blends all three, both repeat, and an unknown filtering is nearest", () => {
        for (const [filtering, filter] of [[NEAREST_TEXTURE_FILTERING, "nearest"], [LINEAR_TEXTURE_FILTERING, "linear"], ["anisotropic" as GpuTextureFiltering, "nearest"]] as const) {
            const {magFilter, minFilter, mipmapFilter, addressModeU, addressModeV} = materialSamplerDescriptor(filtering);
            expect([magFilter, minFilter, mipmapFilter, addressModeU, addressModeV]).toEqual([filter, filter, filter, "repeat", "repeat"]);
        }
    });
});

describe("GpuPipelineCache", () => {
    test("one pipeline per shader, culling, format and sample count; software culling and winding; one module per shader", () => {
        const device = new FakeGpuDevice(), cache = pipelineCache(device);
        const back = pipelineOf(cache, BASIC_LIT);
        expect(pipelineOf(cache, BASIC_LIT)).toBe(back);
        pipelineOf(cache, BASIC_LIT, FaceCulling.None);
        cache.pipelineFor(BASIC_LIT, FaceCulling.BackFaces, FORMAT, SINGLE_SAMPLE_COUNT, FRAME);
        cache.pipelineFor(BASIC_LIT, FaceCulling.BackFaces, OTHER_FORMAT, MULTISAMPLE_COUNT, FRAME);
        expect([cache.size, device.shaderModules.length]).toEqual([4, 1]);
        expect(device.pipelines.map(pipeline => [pipeline.primitive?.cullMode, pipeline.primitive?.frontFace, pipeline.multisample?.count])).toEqual([
            ["back", SOFTWARE_FRONT_FACE, MULTISAMPLE_COUNT],
            ["none", SOFTWARE_FRONT_FACE, MULTISAMPLE_COUNT],
            ["back", SOFTWARE_FRONT_FACE, SINGLE_SAMPLE_COUNT],
            ["back", SOFTWARE_FRONT_FACE, MULTISAMPLE_COUNT],
        ]);
        expect([FaceCulling.BackFaces, FaceCulling.FrontFaces, FaceCulling.None].map(cullModeOf)).toEqual(["back", "front", "none"]);
        expect(device.pipelines[0].depthStencil?.depthCompare).toBe("greater");
    });

    test("drops the pipelines of shaders and keys unused for more than the given frames, keeping the ones drawn, and recompiles a dropped shader on return", async () => {
        const device = new FakeGpuDevice(), cache = pipelineCache(device), library = new GpuShaderLibrary();
        const toon = await readyPipeline(cache, library.register(TOON, TOON_SOURCE));
        await readyPipeline(cache, library.register(PULSE, PULSE_SOURCE));
        pipelineOf(cache, BASIC_LIT, FaceCulling.None);
        expect(cache.size).toBe(3);
        for (let frame = FRAME + 1; frame <= EVICTION_FRAME; frame++) {
            expect(pipelineOf(cache, library.shaderNamed(TOON), FaceCulling.BackFaces, frame)).toBe(toon);
            cache.evictUnused(frame, EVICT_AFTER_FRAMES);
        }
        expect(cache.size).toBe(1);
        expect(pipelineOf(cache, library.shaderNamed(PULSE), FaceCulling.BackFaces, EVICTION_FRAME + 1)).toBeUndefined();
        expect(modulesOf(device, PULSE)).toBe(2);
    });
});

describe("GpuPipelineCache with custom surface shaders", () => {
    test("a custom shader has no pipeline until its module compiles and its pipeline resolves, then draws with its own, one module for all its pipelines", async () => {
        const device = new FakeGpuDevice(), cache = pipelineCache(device), toon = assembleSurfaceShader(TOON, TOON_SOURCE);
        expect(pipelineOf(cache, toon)).toBeUndefined();
        await settle();
        expect(pipelineOf(cache, toon)).toBeUndefined();
        await settle();
        const own = pipelineOf(cache, toon)!;
        expect([shaderNameOf(own), codeOf(own), pipelineOf(cache, toon) === own]).toEqual([TOON, toon.code, true]);
        expect([device.asyncPipelines.length, cache.size]).toEqual([1, 1]);
        const pulse = await readyPipeline(cache, assembleSurfaceShader(PULSE, PULSE_SOURCE)), unculled = await readyPipeline(cache, toon, FaceCulling.None);
        expect([shaderNameOf(pulse), shaderNameOf(pipelineOf(cache, BASIC_LIT)!), pipelineOf(cache, toon) === own]).toEqual([PULSE, LIT_SURFACE_SHADER, true]);
        expect([descriptorOf(unculled).primitive?.cullMode, codeOf(unculled), modulesOf(device, TOON)]).toEqual(["none", toon.code, 1]);
    });

    test("re-registering a name replaces its shader: its pipelines are dropped, it has none while the new one compiles, then draws with the new code", async () => {
        const device = new FakeGpuDevice(), cache = pipelineCache(device), library = new GpuShaderLibrary();
        const first = await readyPipeline(cache, library.register(PULSE, PULSE_SOURCE));
        expect([codeOf(first).endsWith(PULSE_SOURCE), cache.size]).toEqual([true, 1]);
        library.register(PULSE, PULSE_FASTER_SOURCE);
        expect([pipelineOf(cache, library.shaderNamed(PULSE)), cache.size]).toEqual([undefined, 0]);
        expect(codeOf(await readyPipeline(cache, library.shaderNamed(PULSE))).endsWith(PULSE_FASTER_SOURCE)).toBe(true);
        expect(modulesOf(device, PULSE)).toBe(2);
    });

    test("a shader that does not compile logs one error with the shader name, the message and the offending line, and keeps drawing lit", async () => {
        const recorder = recordConsole(), device = new FakeGpuDevice(), cache = pipelineCache(device), broken = assembleSurfaceShader(BROKEN, BROKEN_SOURCE);
        const line = lineOf(broken.code, BROKEN_TOKEN);
        device.compilationMessages = code => code.includes(BROKEN_TOKEN) ? [compilationError("unresolved value", line, BROKEN_COLUMN)] : [];
        expect(pipelineOf(cache, broken)).toBeUndefined();
        await settle();
        for (let frame = 0; frame < MANY_FRAMES; frame++) {
            expect(shaderNameOf(pipelineOf(cache, broken)!)).toBe(LIT_SURFACE_SHADER);
            await settle();
        }
        expect(recorder.errors.length).toBe(1);
        expect([`"${BROKEN}"`, `line ${line}:${BROKEN_COLUMN}: unresolved value`, "return oops;"].filter(part => !recorder.errors[0].includes(part))).toEqual([]);
        expect([device.asyncPipelines.length, modulesOf(device, BROKEN)]).toEqual([0, 1]);
    });

    test("a pipeline that cannot be created logs one error and the shader keeps drawing lit", async () => {
        const recorder = recordConsole(), device = new FakeGpuDevice(), cache = pipelineCache(device), unlinkable = assembleSurfaceShader(UNLINKABLE, TOON_SOURCE);
        device.pipelineCreationFailure = descriptor => descriptor.label?.startsWith(UNLINKABLE) ? PIPELINE_FAILURE : undefined;
        const pipelines = () => [FaceCulling.BackFaces, FaceCulling.None].map(culling => pipelineOf(cache, unlinkable, culling));
        for (let compileThenCreate = 0; compileThenCreate < 2; compileThenCreate++) {
            expect(pipelines()).toEqual([undefined, undefined]);
            await settle();
        }
        for (let frame = 0; frame < MANY_FRAMES; frame++) {
            expect(pipelines().map(pipeline => shaderNameOf(pipeline!))).toEqual([LIT_SURFACE_SHADER, LIT_SURFACE_SHADER]);
            await settle();
        }
        expect(recorder.errors.length).toBe(1);
        expect([`"${UNLINKABLE}"`, PIPELINE_FAILURE].filter(part => !recorder.errors[0].includes(part))).toEqual([]);
        expect(device.asyncPipelines.map(descriptor => descriptor.primitive?.cullMode)).toEqual(["back", "none"]);
    });

    test("a pipeline whose key was dropped before it was created is not stored, and its failure does not fail the shader", async () => {
        const recorder = recordConsole(), device = new FakeGpuDevice(), cache = pipelineCache(device), toon = assembleSurfaceShader(TOON, TOON_SOURCE);
        device.pipelineCreationFailure = descriptor => descriptor.primitive?.cullMode === "none" ? PIPELINE_FAILURE : undefined;
        const culled = await readyPipeline(cache, toon);
        expect(pipelineOf(cache, toon, FaceCulling.None)).toBeUndefined();
        pipelineOf(cache, toon, FaceCulling.BackFaces, EVICTION_FRAME);
        cache.evictUnused(EVICTION_FRAME, EVICT_AFTER_FRAMES);
        await settle();
        expect(pipelineOf(cache, toon, FaceCulling.BackFaces, EVICTION_FRAME)).toBe(culled);
        expect([cache.size, recorder.errors]).toEqual([1, []]);
    });

    test("a pipeline created for a replaced shader is not stored, and the new shader compiles its own", async () => {
        const cache = pipelineCache(new FakeGpuDevice()), library = new GpuShaderLibrary();
        const first = library.register(PULSE, PULSE_SOURCE);
        pipelineOf(cache, first);
        await settle();
        expect(pipelineOf(cache, first)).toBeUndefined();
        const second = library.register(PULSE, PULSE_FASTER_SOURCE);
        expect(pipelineOf(cache, second)).toBeUndefined();
        await settle();
        expect([cache.size, pipelineOf(cache, second)]).toEqual([0, undefined]);
        await settle();
        expect(codeOf(pipelineOf(cache, second)!).endsWith(PULSE_FASTER_SOURCE)).toBe(true);
    });
});
