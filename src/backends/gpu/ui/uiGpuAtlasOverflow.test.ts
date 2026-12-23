import {describe, expect, test} from "../../../engine/testing/harness";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {GpuFrame, UI_PASS_LABEL} from "../gpuFrame";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuTexture} from "../testing/fakeGpuDevice";
import {builtInstances, drawText, FAR_AWAY_UNITS} from "../testing/uiGpuBuilding";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {UI_GPU_DRAW_NAME} from "./shaders/uiGpuDrawShader";
import {UiGlyphAtlas} from "./uiGlyphAtlas";
import {UI_GLYPH_ATLAS_FORMAT, UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const FRAME = {widthPx: 1024, heightPx: 1024};
const FIRST_SIDE_PX = 256, LAST_SIDE_PX = 512;
const UNIT_WIDTH_PX = 8;
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const PIXEL_FONT = new PixelFontGlyphSource();

function listAt(scales: readonly number[]): UiDrawList {
    const list = new UiDrawList();
    list.clear();
    for (const scale of scales) {
        list.beginRoot(scale);
        list.clipTo(0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
        for (let line = 0; line * 8 < GLYPHS.length; line++) drawText(list, GLYPHS.slice(line * 8, (line + 1) * 8), 0, line, TextColor.RED);
    }
    list.finish();
    return list;
}

function placementsOf(instances: readonly DecodedUiGpuInstance[]): unknown[] {
    return instances.map(({kind, rect, clip, color}) => [kind, rect, clip, color]);
}

describe("UiGpuInstanceBuilder and UiGpuDrawing with a glyph atlas that overflows", () => {
    test("frames of growing text fill the first atlas, grow it once into a new texture and then evict it and build again in one frame, every glyph instance over its own mask", () => {
        const device = new FakeGpuDevice(), canvas = new FakeCanvas(FRAME.widthPx, FRAME.heightPx), frame = new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT);
        const drawing = new UiGpuDrawing(device), atlas = new UiGlyphAtlas(FIRST_SIDE_PX, LAST_SIDE_PX), builder = new UiGpuInstanceBuilder(atlas);
        const atlasTextures = (): FakeGpuTexture[] => device.textures.filter(({descriptor}) => descriptor.label === UI_GPU_DRAW_NAME && descriptor.format === UI_GLYPH_ATLAS_FORMAT);

        function texelsOf(texture: FakeGpuTexture): Uint8Array {
            const texels = new Uint8Array(atlas.sidePx * atlas.sidePx);
            for (const write of device.queue.textureWrites.filter(each => each.texture === texture)) {
                const origin = write.destination.origin as GPUOrigin3DDict, {width, height} = write.size as GPUExtent3DDict, bytes = write.data as Uint8Array;
                for (let row = 0; row < height!; row++) texels.set(bytes.subarray(row * width, (row + 1) * width), (origin.y! + row) * atlas.sidePx + origin.x!);
            }
            return texels;
        }

        function draw(...scales: readonly number[]): DecodedUiGpuInstance[] {
            const instances = builtInstances(listAt(scales), builder, FRAME, PIXEL_FONT);
            drawing.draw(device.createCommandEncoder().beginRenderPass({label: UI_PASS_LABEL, colorAttachments: []}), frame, builder.instances, builder.batches, atlas, FRAME.widthPx, FRAME.heightPx);
            const texels = texelsOf(atlasTextures().at(-1)!);
            const wrong = instances.filter(({atlasOrigin}, index) => {
                const widthPx = UNIT_WIDTH_PX * scales[Math.floor(index / GLYPHS.length)], mask = PIXEL_FONT.coverage(GLYPHS.codePointAt(index % GLYPHS.length)!, widthPx, 2 * widthPx);
                return mask.some((texel, at) => texel !== texels[(atlasOrigin.y + Math.floor(at / widthPx)) * atlas.sidePx + atlasOrigin.x + at % widthPx]);
            });
            expect([instances.length, wrong]).toEqual([scales.length * GLYPHS.length, []]);
            return instances;
        }

        for (const [scales, sidePx, evictions, sizesHeld, texturesDestroyed] of [
            [[1], FIRST_SIDE_PX, 0, 1, [false]],
            [[1, 1.5], FIRST_SIDE_PX, 0, 2, [false]],
            [[1, 2], LAST_SIDE_PX, 0, 3, [true, false]],
            [[1, 2.5], LAST_SIDE_PX, 0, 4, [true, false]],
            [[1, 3], LAST_SIDE_PX, 1, 2, [true, false]],
        ] as const) {
            const instances = draw(...scales);
            expect([atlas.sidePx, atlas.evictions, atlas.glyphCount, atlasTextures().map(({destroyed}) => destroyed)]).toEqual([sidePx, evictions, sizesHeld * GLYPHS.length, [...texturesDestroyed]]);
            expect(placementsOf(instances)).toEqual(placementsOf(builtInstances(listAt(scales), new UiGpuInstanceBuilder(), FRAME, PIXEL_FONT)));
        }
    });
});
