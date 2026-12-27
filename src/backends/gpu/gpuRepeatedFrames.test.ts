import {describe, expect, test} from "../../engine/testing/harness";
import {RGBA_BYTES_PER_PIXEL} from "../pixels/pixelFrame";
import {Color} from "../../engine/rendering/color";
import type {PixelFrame} from "../pixels/pixelFrame";
import {FRAME_FINISHED, FRAME_REPEATED, GpuFrame} from "./gpuFrame";
import type {GpuFrameFinish} from "./gpuFrame";
import type {GpuHdrSceneComposer} from "./gpuHdrTargets";
import {MIN_RENDER_SCALE, SINGLE_SAMPLE_COUNT} from "./gpuMeshPassSettings";
import {NO_BLOOM_LEVELS} from "./gpuPostProcessSettings";
import {FOREIGN_FRAME_ENCODER, repeatedFrameSkipping} from "./gpuRepeatedFrames";
import type {GpuRepeatedFrameSkipping} from "./gpuDeviceResource";
import {asGpuBufferSource, GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE} from "./gpuTypes";
import {bufferWriteRange, textureWriteRange} from "./gpuWriteRanges";
import {MAX_RECORDED_WRITES} from "./gpuWriteWindow";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeGpuTextureView, FakeRenderPass} from "./testing/fakeGpuDevice";
import {nextTask} from "./testing/gpuTestWorld";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const WIDTH = 32, HEIGHT = 16;
const RESIZED_WIDTH = 48;
const BACKGROUND = Color.hex("#102030");
const UNIT_PX = 8;
const OTHER_UNIT_PX = 4;
const UNSCALED = MIN_RENDER_SCALE;
const UNIFORM_FLOATS = 16;
const FEWER_FLOATS = 4;
const QUAD_VERTICES = 6;
const OTHER_VERTICES = 3;
const FLOAT_BYTES = Float32Array.BYTES_PER_ELEMENT;
const PAGE_PX = 8;
const FIRST_GROUP = 0;
const DYNAMIC_OFFSET = 0;
const MUTATED_OFFSET = 256;
const ONE_SUBMISSION = 1;
const TWO_SUBMISSIONS = 2;
const ELEMENT_OFFSET = 1;
const ELEMENT_COUNT = 2;
const BYTE_OFFSET = 4;
const BYTE_COUNT = 8;
const ROW_BYTES = 16;
const ROWS = 3;
const TEXEL_OFFSET = 8;
const LOADING_FRAMES = 3;

function releaseNothing(): void {
}

interface FrameRig {
    readonly device: FakeGpuDevice;
    readonly skipping: GpuRepeatedFrameSkipping;
    readonly canvas: FakeCanvas;
    readonly context: FakeCanvasContext;
    readonly frame: GpuFrame;
    readonly uniforms: GPUBuffer;
    readonly bindGroup: GPUBindGroup;
}

function frameRig(): FrameRig {
    const device = new FakeGpuDevice();
    const skipping = repeatedFrameSkipping(device);
    const canvas = new FakeCanvas();
    const context = new FakeCanvasContext(canvas, FORMAT);
    const frame = new GpuFrame(skipping.device, context, canvas, FORMAT, releaseNothing, skipping.frameRepeats());
    const uniforms = skipping.device.createBuffer({label: "uniforms", size: UNIFORM_FLOATS * FLOAT_BYTES, usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST});
    const bindGroup = skipping.device.createBindGroup({label: "uniforms", layout: {} as GPUBindGroupLayout, entries: [{binding: 0, resource: {buffer: uniforms}}]});
    return {device, skipping, canvas, context, frame, uniforms, bindGroup};
}

function filled(value: number, floats: number = UNIFORM_FLOATS): Float32Array {
    return new Float32Array(floats).fill(value);
}

function written(value: number, floats: number = UNIFORM_FLOATS): GPUAllowSharedBufferSource {
    return asGpuBufferSource(filled(value, floats));
}

function pixelFrame(widthPx: number = WIDTH, unitPx: number = UNIT_PX): PixelFrame {
    return {widthPx, heightPx: HEIGHT, rgba: new Uint8ClampedArray(widthPx * HEIGHT * RGBA_BYTES_PER_PIXEL), pixelsPerScreenUnitX: unitPx, pixelsPerScreenUnitY: unitPx};
}

interface DrawnFrame {
    readonly uniforms?: Float32Array;
    readonly vertices?: number;
    readonly widthPx?: number;
    readonly unitPx?: number;
    readonly dynamicOffsets?: number[];
}

function drawFrame(rig: FrameRig, drawn: DrawnFrame = {}): GpuFrameFinish {
    const widthPx = drawn.widthPx ?? WIDTH;
    rig.skipping.device.queue.writeBuffer(rig.uniforms, 0, asGpuBufferSource(drawn.uniforms ?? filled(1)));
    const pass = rig.frame.beginSpriteLayer(BACKGROUND, widthPx, HEIGHT, UNSCALED);
    if (drawn.dynamicOffsets === undefined) pass.setBindGroup(FIRST_GROUP, rig.bindGroup);
    else pass.setBindGroup(FIRST_GROUP, rig.bindGroup, drawn.dynamicOffsets);
    pass.draw(drawn.vertices ?? QUAD_VERTICES);
    pass.end();
    return rig.frame.finish(pixelFrame(widthPx, drawn.unitPx ?? UNIT_PX));
}

function submissionsOf(rig: FrameRig): number {
    return rig.device.queue.submissions.length;
}

function lastPasses(rig: FrameRig): FakeRenderPass[] {
    return [...rig.device.queue.submissions.at(-1)![0].passes];
}

class LoadingComposer implements GpuHdrSceneComposer {
    public constructor(private readonly view: GPUTextureView) {
    }

    public compose(encoder: GPUCommandEncoder): void {
        encoder.beginRenderPass({label: "loads", colorAttachments: [{view: this.view, loadOp: "load", storeOp: "store"}]}).end();
    }
}

describe("repeated gpu canvas frames", () => {
    test("a frame whose writes and commands repeat the presented frame is not submitted and asks the canvas for no texture", async () => {
        const rig = frameRig();
        expect(drawFrame(rig)).toBe(FRAME_FINISHED);
        expect([submissionsOf(rig), rig.context.currentTextures.length, rig.frame.framesInFlight]).toEqual([ONE_SUBMISSION, 1, 1]);
        rig.device.queue.completeSubmittedWork();
        await nextTask();
        expect(drawFrame(rig)).toBe(FRAME_REPEATED);
        expect(drawFrame(rig)).toBe(FRAME_REPEATED);
        expect([submissionsOf(rig), rig.context.currentTextures.length, rig.frame.framesInFlight]).toEqual([ONE_SUBMISSION, 1, 0]);
    });

    test("the replayed frame draws into the canvas texture in place of the recorded placeholder", () => {
        const rig = frameRig();
        drawFrame(rig);
        const canvasTexture = rig.context.currentTextures[0];
        const views = lastPasses(rig).map(pass => ([...pass.descriptor.colorAttachments][0]!.view as unknown as FakeGpuTextureView).texture);
        expect(views.every(texture => texture === canvasTexture)).toBe(true);
        expect(lastPasses(rig).map(pass => pass.callsOf("draw").length)).toEqual([1, 1]);
    });

    test("changed uniform bytes, another draw, a resized frame and a changed screen unit each present again", () => {
        const rig = frameRig();
        const changes: DrawnFrame[] = [{uniforms: filled(2)}, {uniforms: filled(2), vertices: OTHER_VERTICES}, {uniforms: filled(2), vertices: OTHER_VERTICES, widthPx: RESIZED_WIDTH},
            {uniforms: filled(2), vertices: OTHER_VERTICES, widthPx: RESIZED_WIDTH, unitPx: OTHER_UNIT_PX}];
        drawFrame(rig);
        const finishes = changes.flatMap(change => [drawFrame(rig, change), drawFrame(rig, change)]);
        expect(finishes).toEqual([FRAME_FINISHED, FRAME_REPEATED, FRAME_FINISHED, FRAME_REPEATED, FRAME_FINISHED, FRAME_REPEATED, FRAME_FINISHED, FRAME_REPEATED]);
        expect(submissionsOf(rig)).toBe(1 + changes.length);
    });

    test("writes repeated between frames count only by their last bytes, so another view's writes to the same range do not present again", () => {
        const rig = frameRig();
        const queue = rig.skipping.device.queue;
        drawFrame(rig);
        for (let other = 0; other < MAX_RECORDED_WRITES; other++) queue.writeBuffer(rig.uniforms, 0, written(other));
        expect(drawFrame(rig)).toBe(FRAME_REPEATED);
        queue.writeBuffer(rig.uniforms, 0, written(1, FEWER_FLOATS));
        expect(drawFrame(rig)).toBe(FRAME_REPEATED);
        expect(submissionsOf(rig)).toBe(ONE_SUBMISSION);
    });

    test("a write the presented frame did not make presents again, and the frame after it repeats when it writes the same", () => {
        const rig = frameRig();
        const other = rig.skipping.device.createBuffer({label: "other", size: UNIFORM_FLOATS * FLOAT_BYTES, usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST});
        drawFrame(rig);
        const finishes: GpuFrameFinish[] = [];
        for (let frame = 0; frame < TWO_SUBMISSIONS; frame++) {
            rig.skipping.device.queue.writeBuffer(other, 0, written(1));
            finishes.push(drawFrame(rig));
        }
        expect(finishes).toEqual([FRAME_FINISHED, FRAME_REPEATED]);
    });

    test("a write larger than the frame's own, left in place by it, must repeat byte for byte", () => {
        const rig = frameRig();
        const queue = rig.skipping.device.queue;
        const drawn = (spill: number): GpuFrameFinish => {
            queue.writeBuffer(rig.uniforms, 0, written(spill));
            return drawFrame(rig, {uniforms: filled(1, FEWER_FLOATS)});
        };
        expect([drawn(2), drawn(2), drawn(3), drawn(3)]).toEqual([FRAME_FINISHED, FRAME_REPEATED, FRAME_FINISHED, FRAME_REPEATED]);
    });

    test("an external image copy or a submit through the recording device leaves the frame unproven, so it and the next frame present", () => {
        const rig = frameRig();
        const queue = rig.skipping.device.queue;
        const texture = rig.skipping.device.createTexture({size: {width: PAGE_PX, height: PAGE_PX}, format: FORMAT, usage: GPU_TEXTURE_USAGE.COPY_DST});
        drawFrame(rig);
        queue.copyExternalImageToTexture({source: {} as ImageBitmap}, {texture}, {width: PAGE_PX, height: PAGE_PX});
        const afterCopy = [drawFrame(rig), drawFrame(rig), drawFrame(rig)];
        queue.submit([]);
        const afterSubmit = [drawFrame(rig), drawFrame(rig), drawFrame(rig)];
        expect([afterCopy, afterSubmit]).toEqual([[FRAME_FINISHED, FRAME_FINISHED, FRAME_REPEATED], [FRAME_FINISHED, FRAME_FINISHED, FRAME_REPEATED]]);
    });

    test("a buffer mapped at creation leaves the frame unproven", () => {
        const rig = frameRig();
        drawFrame(rig);
        rig.skipping.device.createBuffer({size: UNIFORM_FLOATS * FLOAT_BYTES, usage: GPU_BUFFER_USAGE.VERTEX, mappedAtCreation: true});
        expect([drawFrame(rig), drawFrame(rig), drawFrame(rig)]).toEqual([FRAME_FINISHED, FRAME_FINISHED, FRAME_REPEATED]);
    });

    test("a pass that loads a target no earlier pass of the frame wrote is never proven unchanged", () => {
        const rig = frameRig();
        const outside = rig.skipping.device.createTexture({size: {width: WIDTH, height: HEIGHT}, format: FORMAT, usage: GPU_TEXTURE_USAGE.RENDER_ATTACHMENT}).createView();
        const composer = new LoadingComposer(outside);
        const finishes: GpuFrameFinish[] = [];
        for (let frame = 0; frame < LOADING_FRAMES; frame++) {
            rig.frame.beginHdrScene(BACKGROUND, SINGLE_SAMPLE_COUNT, WIDTH, HEIGHT, UNSCALED, NO_BLOOM_LEVELS).end();
            rig.frame.composeHdrScene(composer);
            finishes.push(rig.frame.finish(pixelFrame()));
        }
        expect(finishes).toEqual([FRAME_FINISHED, FRAME_FINISHED, FRAME_FINISHED]);
    });

    test("dynamic offsets changed after the call still compare as they were when recorded", () => {
        const rig = frameRig();
        const offsets = [DYNAMIC_OFFSET];
        drawFrame(rig, {dynamicOffsets: offsets});
        offsets[0] = MUTATED_OFFSET;
        expect(drawFrame(rig, {dynamicOffsets: [DYNAMIC_OFFSET]})).toBe(FRAME_REPEATED);
        expect(drawFrame(rig, {dynamicOffsets: [MUTATED_OFFSET]})).toBe(FRAME_FINISHED);
    });

    test("forgetting the presented frame presents the next one", () => {
        const rig = frameRig();
        drawFrame(rig);
        rig.frame.forgetPresentedFrame();
        expect([drawFrame(rig), drawFrame(rig)]).toEqual([FRAME_FINISHED, FRAME_REPEATED]);
    });

    test("frames without repeats submit every frame", () => {
        const device = new FakeGpuDevice();
        const canvas = new FakeCanvas();
        const frame = new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT);
        for (let drawn = 0; drawn < TWO_SUBMISSIONS; drawn++) {
            frame.beginSpriteLayer(BACKGROUND, WIDTH, HEIGHT, UNSCALED).end();
            expect(frame.finish(pixelFrame())).toBe(FRAME_FINISHED);
        }
        expect(device.queue.submissions.length).toBe(TWO_SUBMISSIONS);
    });

    test("only an encoder the repeats handed out can be submitted through them", () => {
        const device = new FakeGpuDevice();
        const repeats = repeatedFrameSkipping(device).frameRepeats();
        expect(() => repeats.submitUnlessRepeated(device.createCommandEncoder(), [], () => repeats.canvasView)).toThrow(FOREIGN_FRAME_ENCODER);
    });
});

describe("recorded gpu write ranges", () => {
    test("typed array data offsets and sizes count elements, ArrayBuffer ones count bytes", () => {
        const floats = new Float32Array([1, 2, 3, 4]);
        const fromFloats = bufferWriteRange(0, 0, floats, ELEMENT_OFFSET, ELEMENT_COUNT);
        expect([...new Float32Array(fromFloats.bytes.slice().buffer)]).toEqual([2, 3]);
        const fromBuffer = bufferWriteRange(0, 0, floats.buffer, BYTE_OFFSET, BYTE_COUNT);
        expect([...new Float32Array(fromBuffer.bytes.slice().buffer)]).toEqual([2, 3]);
        expect(fromFloats.key).toBe(fromBuffer.key);
        expect(bufferWriteRange(0, 0, floats, ELEMENT_OFFSET, undefined).bytes.byteLength).toBe((floats.length - ELEMENT_OFFSET) * FLOAT_BYTES);
    });

    test("a texture write records the rows it reads from its offset, clamped to the data", () => {
        const data = new Uint8Array(ROW_BYTES * ROWS + TEXEL_OFFSET);
        const range = textureWriteRange(0, {texture: {} as GPUTexture, origin: {x: 1}}, data, {offset: TEXEL_OFFSET, bytesPerRow: ROW_BYTES}, {width: 2, height: ROWS});
        expect([range.bytes.byteOffset, range.bytes.byteLength]).toEqual([TEXEL_OFFSET, ROW_BYTES * ROWS]);
        expect(range.region.box).toEqual([1, 3, 0, ROWS, 0, 1]);
        const clamped = textureWriteRange(0, {texture: {} as GPUTexture}, data, {offset: TEXEL_OFFSET, bytesPerRow: ROW_BYTES}, [2, ROWS + 1]);
        expect(clamped.bytes.byteLength).toBe(ROW_BYTES * ROWS);
    });
});
