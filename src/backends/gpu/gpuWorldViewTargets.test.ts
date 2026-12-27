import {Color} from "../../engine/rendering/color";
import {describe, expect, test} from "../../engine/testing/harness";
import {FRAME_FINISHED, FRAME_REPEATED, GpuFrame} from "./gpuFrame";
import type {GpuFrameFinish} from "./gpuFrame";
import {MIN_RENDER_SCALE} from "./gpuMeshPassSettings";
import {repeatedFrameSkipping} from "./gpuRepeatedFrames";
import {GpuTextureSurface} from "./gpuTextureSurface";
import type {GpuDrawnPicture, GpuWorldViewFrame} from "./gpuWorldViewFrame";
import {GpuWorldViewTargets} from "./gpuWorldViewTargets";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {width: 8, height: 4};
const RGBA_BYTES = 4;
const VIEW = {};
const TEXTURE_GROUP = 0;
const QUAD_VERTICES = 6;

function shown(bitmap: GpuWorldViewFrame["bitmap"]): GpuWorldViewFrame {
    return {bitmap, widthPx: bitmap.width, heightPx: bitmap.height};
}

function page() {
    const device = new FakeGpuDevice(), skipping = repeatedFrameSkipping(device), canvas = new FakeCanvas();
    const frame = new GpuFrame(skipping.device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT, undefined, skipping.frameRepeats());
    const targets = new GpuWorldViewTargets<GPUBindGroup>(skipping.device, {
        bind: texture => skipping.device.createBindGroup({layout: {} as GPUBindGroupLayout, entries: [{binding: TEXTURE_GROUP, resource: texture.createView()}]}),
        unbind: () => undefined,
    });
    const surface = Object.assign(new GpuTextureSurface(skipping.device, FORMAT), SIZE);
    const draw = (bitmap: GpuWorldViewFrame["bitmap"]): GpuFrameFinish => {
        const pass = frame.beginSpriteLayer(Color.BLACK, SIZE.width, SIZE.height, MIN_RENDER_SCALE);
        pass.setBindGroup(TEXTURE_GROUP, targets.showing(VIEW, shown(bitmap)).binding);
        pass.draw(QUAD_VERTICES);
        pass.end();
        return frame.finish({widthPx: SIZE.width, heightPx: SIZE.height, rgba: new Uint8ClampedArray(SIZE.width * SIZE.height * RGBA_BYTES), pixelsPerScreenUnitX: 1, pixelsPerScreenUnitY: 1});
    };
    return {device, surface, targets, draw};
}

function pictureOf(surface: GpuTextureSurface): GpuDrawnPicture {
    return surface.hold().picture;
}

describe("the pictures a page shows of its hosted worlds", () => {
    test("a texture drawn again makes the page draw again though its commands are the same, and one that was not leaves the page as it is", () => {
        const {surface, draw} = page(), first = pictureOf(surface);
        const finishes = [draw(first), draw(first), draw(first)], second = pictureOf(surface);
        expect([second.texture === first.texture, ...finishes, draw(second), draw(second)]).toEqual([true, FRAME_FINISHED, FRAME_REPEATED, FRAME_REPEATED, FRAME_FINISHED, FRAME_REPEATED]);
    });

    test("a view can change between a drawn texture and written pixels, and only the page's own textures are destroyed with it", () => {
        const {device, surface, targets, draw} = page(), drawn = pictureOf(surface), written = {...SIZE, rgba: new Uint8ClampedArray(SIZE.width * SIZE.height * RGBA_BYTES)};
        const live = () => device.liveTextures().filter(({descriptor: {label}}) => label === "world view" || label === "hosted world").map(({descriptor: {label}}) => label);
        draw(drawn);
        expect(live()).toEqual(["hosted world"]);
        draw(written);
        expect([live(), device.queue.textureWrites.filter(({texture}) => texture.descriptor.label === "world view").length]).toEqual([["hosted world", "world view"], 1]);
        draw(drawn);
        targets.dispose();
        expect(live()).toEqual(["hosted world"]);
    });

    test("a texture goes when its surface has another size and the last picture of it is let go of", () => {
        const {device, surface} = page(), old = surface.hold();
        Object.assign(surface, {width: SIZE.width * 2});
        const current = surface.hold();
        expect([device.liveTextures().includes(old.picture.texture as never), old.picture.texture === current.picture.texture]).toEqual([true, false]);
        old.release();
        old.release();
        surface.dispose();
        expect([device.liveTextures().includes(old.picture.texture as never), device.liveTextures().includes(current.picture.texture as never)]).toEqual([false, true]);
        current.release();
        expect(device.liveTextures().includes(current.picture.texture as never)).toBe(false);
    });
});
