import {describe, expect, test} from "../../../engine/testing/harness";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {GPU_TEXTURE_USAGE} from "../gpuTypes";
import {FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuTexture, FakeGpuTextureView} from "../testing/fakeGpuDevice";
import {UI_GPU_IMAGE_TEXTURE_BINDING, UI_GPU_TEXTURE_NAME, uiGpuTextureBindGroupLayout} from "./shaders/uiGpuDrawShader";
import type {UiGpuTextureSource} from "./uiGpuBatches";
import {UI_GPU_IMAGE_TEXTURE_FORMAT, UI_GPU_TEXTURE_BUDGET_BYTES, UiGpuImageTextures} from "./uiGpuImageTextures";

const SIDE_PX = 4;
const TEXTURE_BYTES = SIDE_PX * SIDE_PX * RGBA_BYTES_PER_PIXEL;
const BUDGET_TEXTURES = 2;
const NONE = 0, ONE = 1, TWO = 2, THREE = 3;
const FIRST_VERSION = 1, NEXT_VERSION = 2;
const BLANK_SIDE_PX = 1;

function source(sizeX: number = SIDE_PX, sizeY: number = SIDE_PX, version?: number): UiGpuTextureSource & {version?: number} {
    return {sizeX, sizeY, rgba: new Uint8Array(sizeX * sizeY * RGBA_BYTES_PER_PIXEL), version};
}

function textures(budgetBytes: number = UI_GPU_TEXTURE_BUDGET_BYTES): {device: FakeGpuDevice, cache: UiGpuImageTextures} {
    const device = new FakeGpuDevice();
    return {device, cache: new UiGpuImageTextures(device, device.createBindGroupLayout(uiGpuTextureBindGroupLayout()), budgetBytes)};
}

function boundTexture(bindGroup: GPUBindGroup): FakeGpuTexture {
    const [entry] = [...(bindGroup as unknown as GPUBindGroupDescriptor).entries];
    expect(entry.binding).toBe(UI_GPU_IMAGE_TEXTURE_BINDING);
    return (entry.resource as unknown as FakeGpuTextureView).texture;
}

function frame(cache: UiGpuImageTextures, sources: readonly (UiGpuTextureSource | undefined)[]): GPUBindGroup[] {
    cache.beginFrame();
    const bindGroups = sources.map(each => cache.bindGroupOf(each));
    cache.endFrame();
    return bindGroups;
}

describe("UiGpuImageTextures", () => {
    test("a texture source uploads once into an rgba8 texture of its size bound alone in a bind group, and later frames reuse both", () => {
        const {device, cache} = textures(), image = source();
        const [first] = frame(cache, [image]);
        const [again] = frame(cache, [image]);
        const texture = boundTexture(first);
        expect([texture.descriptor.label, texture.descriptor.format, texture.descriptor.size, texture.descriptor.usage]).toEqual([
            UI_GPU_TEXTURE_NAME, UI_GPU_IMAGE_TEXTURE_FORMAT, {width: SIDE_PX, height: SIDE_PX}, GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST,
        ]);
        expect(again).toBe(first);
        const writes = device.queue.textureWrites;
        expect(writes.map(write => [write.texture, write.layout.bytesPerRow, write.data.byteLength])).toEqual([[texture, SIDE_PX * RGBA_BYTES_PER_PIXEL, TEXTURE_BYTES]]);
        expect([cache.uploads, cache.uploadedBytes, cache.residentBytes, cache.residentCount]).toEqual([ONE, TEXTURE_BYTES, TEXTURE_BYTES, ONE]);
    });

    test("a new content version uploads again into the same texture, and a new size makes a new texture and destroys the old one", () => {
        const {device, cache} = textures(), painted = source(SIDE_PX, SIDE_PX, FIRST_VERSION);
        const [first] = frame(cache, [painted]);
        painted.version = NEXT_VERSION;
        const [reuploaded] = frame(cache, [painted]);
        expect([reuploaded, device.queue.textureWrites.length]).toEqual([first, TWO]);
        Object.assign(painted, {sizeX: SIDE_PX * TWO, rgba: new Uint8Array(TEXTURE_BYTES * TWO)});
        const [resized] = frame(cache, [painted]);
        expect(resized).not.toBe(first);
        expect([boundTexture(first).destroyed, boundTexture(resized).destroyed, boundTexture(resized).descriptor.size]).toEqual([true, false, {width: SIDE_PX * TWO, height: SIDE_PX}]);
        expect([device.queue.textureWrites.at(-1)!.data.byteLength, cache.residentBytes]).toEqual([TEXTURE_BYTES * TWO, TEXTURE_BYTES * TWO]);
    });

    test("over the byte budget the least recently used textures are destroyed at the end of a frame, never one the frame used", () => {
        const {device, cache} = textures(BUDGET_TEXTURES * TEXTURE_BYTES), first = source(), second = source(), third = source();
        const [firstGroup, secondGroup] = frame(cache, [first, second]);
        frame(cache, [first]);
        frame(cache, [third]);
        expect([boundTexture(firstGroup).destroyed, boundTexture(secondGroup).destroyed, cache.evictions, cache.residentCount]).toEqual([false, true, ONE, TWO]);
        frame(cache, [first, second, third]);
        expect([cache.residentCount, cache.residentBytes, cache.evictions]).toEqual([THREE, THREE * TEXTURE_BYTES, ONE]);
        frame(cache, [second]);
        expect([cache.residentCount, cache.evictions, device.liveTextures().length]).toEqual([TWO, TWO, TWO]);
        expect(boundTexture(frame(cache, [second])[0]).destroyed).toBe(false);
    });

    test("a batch without a texture binds one blank texel, and disposing destroys every texture", () => {
        const {device, cache} = textures(), image = source();
        const [blank] = frame(cache, [undefined, image]);
        expect(boundTexture(blank).descriptor.size).toEqual({width: BLANK_SIDE_PX, height: BLANK_SIDE_PX});
        expect(device.queue.textureWrites[0].data).toEqual(new Uint8Array(RGBA_BYTES_PER_PIXEL));
        cache.dispose();
        expect([device.liveTextures().length, cache.residentBytes, cache.residentCount]).toEqual([NONE, NONE, NONE]);
    });
});
