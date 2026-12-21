import {describe, expect, test} from "../../../engine/testing/harness";
import {RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {WHITE_RGB} from "../../../engine/rendering/packedRgb";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {GpuFrame, UI_PASS_LABEL} from "../gpuFrame";
import {WORLD_VIEW_NAME} from "../gpuWorldViewTargets";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuTexture, FakeRenderPass} from "../testing/fakeGpuDevice";
import {decodedRgbOf, decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {bitmapWorldViewFrame, gpuWorldViewBuilder, gpuWorldViewPainting} from "../testing/uiGpuWorldViews";
import type {GpuWorldViewPainting} from "../testing/uiGpuWorldViews";
import {UI_GPU_TEXTURE_BIND_GROUP} from "./shaders/uiGpuDrawShader";
import {UI_GPU_TEXTURE_MAX_SIDE_PX} from "./uiGpuBatches";
import {UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW} from "./uiGpuInstances";
import {UI_GPU_WORLD_VIEW_NAME, UiGpuWorldViewTexture} from "./uiGpuWorldViewTextures";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const WIDTH_PX = 320, HEIGHT_PX = 160;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const UNSCALED = 1;
const DOUBLED = 2;
const FAR_AWAY_UNITS = 10000;
const OPAQUE = 1;
const NOTHING = 0;
const ONCE = 1, TWICE = 2;
const VIEW_AT = {x: 2, y: 1};
const VIEW_UNITS = {width: 10, height: 4};
const VIEW_LEFT_PX = 16, VIEW_TOP_PX = 16, VIEW_RIGHT_PX = 96, VIEW_BOTTOM_PX = 80;
const FRAME_WIDTH_PX = 40, FRAME_HEIGHT_PX = 32;
const LARGE_FRAME_WIDTH_PX = 200, LARGE_FRAME_HEIGHT_PX = 100;
const BITMAP_SCALE = 2;
const NARROW_CLIP_UNITS = {right: 5, bottom: 2};
const NARROW_CLIP_RIGHT_PX = 40, NARROW_CLIP_BOTTOM_PX = 32;
const CLIP_PAST_VIEW_UNITS = 20;
const IMAGE_RGB = 0x336699;
const CELL_GLYPHS = new PixelFontGlyphSource();

interface Framed {
    readonly source: RecordingWorldViewSource;
    readonly painting: GpuWorldViewPainting;
}

function framed(frame: unknown, pixelScale: number = UNSCALED): Framed {
    const source = new RecordingWorldViewSource();
    if (frame !== undefined) source.present(frame);
    return {source, painting: gpuWorldViewPainting(source, pixelScale)};
}

function listOf(draw: (list: UiDrawList) => void): UiDrawList {
    const list = new UiDrawList();
    list.clear();
    list.beginRoot(UNSCALED);
    list.clipTo(0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
    draw(list);
    list.finish();
    return list;
}

function paintView(list: UiDrawList, view: Framed): void {
    list.paint(VIEW_AT.x, VIEW_AT.y, VIEW_UNITS.width, VIEW_UNITS.height, view.painting.painter);
}

function builtWith(builder: UiGpuInstanceBuilder, list: UiDrawList): DecodedUiGpuInstance[] {
    const instances = builder.build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS);
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function built(list: UiDrawList): DecodedUiGpuInstance[] {
    return builtWith(gpuWorldViewBuilder(), list);
}

function edges(left: number, top: number, right: number, bottom: number): {left: number, top: number, right: number, bottom: number} {
    return {left, top, right, bottom};
}

describe("UiGpuInstanceBuilder world views", () => {
    test("a world view with a frame is one opaque instance over the frame's extent from the view's corner, clipped to what shows of it, sampling a texture of the bitmap's size", () => {
        const view = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX, BITMAP_SCALE));
        const [instance, ...others] = built(listOf(list => paintView(list, view)));
        const extent = edges(VIEW_LEFT_PX, VIEW_TOP_PX, VIEW_LEFT_PX + FRAME_WIDTH_PX, VIEW_TOP_PX + FRAME_HEIGHT_PX);
        expect(others.length).toBe(NOTHING);
        expect([instance.kind, instance.rect, instance.clip, instance.textureSize]).toEqual([
            UI_GPU_WORLD_VIEW, extent, extent, {x: FRAME_WIDTH_PX * BITMAP_SCALE, y: FRAME_HEIGHT_PX * BITMAP_SCALE},
        ]);
        expect([decodedRgbOf(instance.color), instance.color.a]).toEqual([WHITE_RGB, OPAQUE]);
        expect([view.source.shown, view.source.framesShown]).toEqual([{width: VIEW_RIGHT_PX - VIEW_LEFT_PX, height: VIEW_BOTTOM_PX - VIEW_TOP_PX}, ONCE]);
    });

    test("a pixel scale stretches the extent by the scale and shows the source the view's size over the scale", () => {
        const view = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX), DOUBLED);
        const [instance] = built(listOf(list => paintView(list, view)));
        expect([instance.rect, instance.clip, instance.textureSize]).toEqual([
            edges(VIEW_LEFT_PX, VIEW_TOP_PX, VIEW_LEFT_PX + FRAME_WIDTH_PX * DOUBLED, VIEW_TOP_PX + FRAME_HEIGHT_PX * DOUBLED),
            edges(VIEW_LEFT_PX, VIEW_TOP_PX, VIEW_RIGHT_PX, VIEW_BOTTOM_PX),
            {x: FRAME_WIDTH_PX, y: FRAME_HEIGHT_PX},
        ]);
        expect(view.source.shown).toEqual({width: (VIEW_RIGHT_PX - VIEW_LEFT_PX) / DOUBLED, height: (VIEW_BOTTOM_PX - VIEW_TOP_PX) / DOUBLED});
    });

    test("the view's clip and its area narrow only the instance clip, the rect keeping the frame's extent so its texels stay put", () => {
        const view = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX));
        const [clipped] = built(listOf(list => {
            list.clipTo(0, 0, NARROW_CLIP_UNITS.right, NARROW_CLIP_UNITS.bottom);
            paintView(list, view);
        }));
        expect([clipped.rect, clipped.clip]).toEqual([
            edges(VIEW_LEFT_PX, VIEW_TOP_PX, VIEW_LEFT_PX + FRAME_WIDTH_PX, VIEW_TOP_PX + FRAME_HEIGHT_PX),
            edges(VIEW_LEFT_PX, VIEW_TOP_PX, NARROW_CLIP_RIGHT_PX, NARROW_CLIP_BOTTOM_PX),
        ]);
        const large = framed(bitmapWorldViewFrame(LARGE_FRAME_WIDTH_PX, LARGE_FRAME_HEIGHT_PX));
        const [cropped] = built(listOf(list => paintView(list, large)));
        expect([cropped.rect, cropped.clip]).toEqual([
            edges(VIEW_LEFT_PX, VIEW_TOP_PX, VIEW_LEFT_PX + LARGE_FRAME_WIDTH_PX, VIEW_TOP_PX + LARGE_FRAME_HEIGHT_PX),
            edges(VIEW_LEFT_PX, VIEW_TOP_PX, VIEW_RIGHT_PX, VIEW_BOTTOM_PX),
        ]);
    });

    test("a view outside its clip or with a bitmap too big for a texture adds nothing yet still shows its source and its frame", () => {
        const hidden = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX));
        const huge = framed(bitmapWorldViewFrame(UI_GPU_TEXTURE_MAX_SIDE_PX + 1, FRAME_HEIGHT_PX));
        expect(built(listOf(list => {
            list.clipTo(CLIP_PAST_VIEW_UNITS, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
            paintView(list, hidden);
        })).length).toBe(NOTHING);
        expect(built(listOf(list => paintView(list, huge))).length).toBe(NOTHING);
        for (const view of [hidden, huge]) expect([view.source.shown, view.source.framesShown]).toEqual([{width: VIEW_RIGHT_PX - VIEW_LEFT_PX, height: VIEW_BOTTOM_PX - VIEW_TOP_PX}, ONCE]);
    });

    test("a view without a frame, with a frame that is no bitmap or without a source adds nothing and shows no frame", () => {
        const blank = framed(undefined), pixels = framed({widthPx: FRAME_WIDTH_PX, heightPx: FRAME_HEIGHT_PX, rgba: new Uint8Array(FRAME_WIDTH_PX * FRAME_HEIGHT_PX)});
        const sourceless = gpuWorldViewPainting(undefined);
        expect(built(listOf(list => {
            paintView(list, blank);
            paintView(list, pixels);
            list.paint(VIEW_AT.x, VIEW_AT.y, VIEW_UNITS.width, VIEW_UNITS.height, sourceless.painter);
        })).length).toBe(NOTHING);
        expect([blank.source.shown, blank.source.framesShown, pixels.source.framesShown]).toEqual([{width: VIEW_RIGHT_PX - VIEW_LEFT_PX, height: VIEW_BOTTOM_PX - VIEW_TOP_PX}, NOTHING, NOTHING]);
    });

    test("each world view starts a batch with its view and frame as the texture, keeps its place in the draw list, and what is drawn after it stays after it", () => {
        const first = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX)), second = framed(first.source.frame);
        const image = SpriteImage.solid(2, 2, IMAGE_RGB), builder = gpuWorldViewBuilder();
        const kinds = builtWith(builder, listOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.image(0, 0, image, WHITE_RGB, OPAQUE);
            paintView(list, first);
            list.fillRect(VIEW_AT.x, VIEW_AT.y, 4, 1, TextColor.RED);
            list.image(VIEW_AT.x, VIEW_AT.y, image, WHITE_RGB, OPAQUE);
            paintView(list, second);
        })).map(instance => instance.kind);
        expect(kinds).toEqual([UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW, UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_WORLD_VIEW]);
        const batches = builder.batches;
        const textures = Array.from({length: batches.count}, (_, batch) => batches.textureOf(batch));
        expect(Array.from({length: batches.count}, (_, batch) => batches.firstInstanceOf(batch))).toEqual([0, 2, 4, 5]);
        expect([textures[0] === image, textures[2] === image]).toEqual([true, true]);
        const views = [textures[1], textures[3]].map(texture => texture instanceof UiGpuWorldViewTexture ? [texture.view, texture.frame] : undefined);
        expect(views).toEqual([[first.painting.view, first.source.frame], [second.painting.view, first.source.frame]]);
    });
});

describe("UiGpuDrawing world views", () => {
    interface Drawn {
        readonly device: FakeGpuDevice;
        readonly drawing: UiGpuDrawing;
        draw(list: UiDrawList): FakeRenderPass;
    }

    function drawn(): Drawn {
        const device = new FakeGpuDevice();
        const canvas = new FakeCanvas(WIDTH_PX, HEIGHT_PX);
        const frame = new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT);
        const drawing = new UiGpuDrawing(device), builder = gpuWorldViewBuilder();
        const draw = (list: UiDrawList): FakeRenderPass => {
            const instances = builder.build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS);
            const pass = device.createCommandEncoder().beginRenderPass({label: UI_PASS_LABEL, colorAttachments: []});
            drawing.draw(pass, frame, instances, builder.batches, builder.atlas, WIDTH_PX, HEIGHT_PX);
            pass.end();
            return pass as unknown as FakeRenderPass;
        };
        return {device, drawing, draw};
    }

    function textureGroupsSetIn(pass: FakeRenderPass): unknown[] {
        return pass.callsOf("setBindGroup").filter(call => call.args[0] === UI_GPU_TEXTURE_BIND_GROUP).map(call => call.args[1]);
    }

    function worldViewTextures(device: FakeGpuDevice): FakeGpuTexture[] {
        return device.textures.filter(texture => texture.descriptor.label === WORLD_VIEW_NAME);
    }

    test("a world view's batch binds a texture of the bitmap's size, copied from the frame once and again only for a new frame", () => {
        const {device, draw} = drawn();
        const view = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX, BITMAP_SCALE));
        const list = (): UiDrawList => listOf(drawing => {
            drawing.fillRect(0, 0, 4, 1, TextColor.BLUE);
            paintView(drawing, view);
        });
        const first = draw(list());
        const copies = device.queue.externalImageCopies, [texture] = worldViewTextures(device);
        expect([copies.length, copies[0].texture === texture, texture.descriptor.size]).toEqual([ONCE, true, {width: FRAME_WIDTH_PX * BITMAP_SCALE, height: FRAME_HEIGHT_PX * BITMAP_SCALE}]);
        const [group] = textureGroupsSetIn(first);
        expect(device.bindGroups.filter(bindGroup => bindGroup.label === UI_GPU_WORLD_VIEW_NAME).length).toBe(ONCE);
        expect(textureGroupsSetIn(draw(list()))).toEqual([group]);
        expect(copies.length).toBe(ONCE);
        view.source.present(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX, BITMAP_SCALE));
        expect(textureGroupsSetIn(draw(list()))).toEqual([group]);
        expect([copies.length, copies[1].texture === texture, worldViewTextures(device).length]).toEqual([TWICE, true, ONCE]);
    });

    test("a view no longer drawn has its texture destroyed, and disposing destroys the rest", () => {
        const {device, drawing, draw} = drawn();
        const kept = framed(bitmapWorldViewFrame(FRAME_WIDTH_PX, FRAME_HEIGHT_PX)), dropped = framed(bitmapWorldViewFrame(LARGE_FRAME_WIDTH_PX, LARGE_FRAME_HEIGHT_PX));
        draw(listOf(list => {
            paintView(list, kept);
            paintView(list, dropped);
        }));
        const [keptTexture, droppedTexture] = worldViewTextures(device);
        draw(listOf(list => paintView(list, kept)));
        expect([keptTexture.destroyed, droppedTexture.destroyed]).toEqual([false, true]);
        drawing.dispose();
        expect(keptTexture.destroyed).toBe(true);
    });
});
