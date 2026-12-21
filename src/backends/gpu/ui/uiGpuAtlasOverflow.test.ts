import {describe, expect, test} from "../../../engine/testing/harness";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {unitHeightPxOf} from "../../pixels/uiCommandSnapping";
import {GpuFrame, UI_PASS_LABEL} from "../gpuFrame";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuTexture} from "../testing/fakeGpuDevice";
import {decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {UI_GPU_DRAW_NAME} from "./shaders/uiGpuDrawShader";
import {UI_GLYPH_ATLAS_FIRST_SIDE_PX, UI_GLYPH_ATLAS_LAST_SIDE_PX} from "./uiGlyphAtlas";
import {UI_GLYPH_ATLAS_FORMAT, UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UI_GPU_GLYPH} from "./uiGpuInstances";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const FRAMEBUFFER_SIDE_PX = 4096;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const GLYPHS_PER_LINE = 8;
const GLYPH_ADVANCE_UNITS = 1;
const FAR_AWAY_UNITS = 100000;
const FIRST_SCALE = 8;
const SECOND_SCALE = 12;
const GROWING_SCALE = 16;
const SCALES_FILLING_THE_GROWN_ATLAS = [20, 24];
const EVICTING_SCALE = 28;
const NO_EVICTIONS = 0, ONE_EVICTION = 1;

interface DrawnFrame {
    readonly instances: DecodedUiGpuInstance[];
    readonly sidePx: number;
    readonly evictions: number;
    readonly glyphCount: number;
}

function listAt(scales: readonly number[]): UiDrawList {
    const list = new UiDrawList();
    list.clear();
    for (const scale of scales) {
        list.beginRoot(scale);
        list.clipTo(0, 0, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
        [...GLYPHS].forEach((glyph, index) => {
            if (index % GLYPHS_PER_LINE === 0) list.beginProseText(0, index / GLYPHS_PER_LINE, TextColor.RED);
            list.addGlyph(glyph.codePointAt(0)!, GLYPH_ADVANCE_UNITS);
        });
    }
    list.finish();
    return list;
}

function withFirstScale(scale: number): readonly number[] {
    return [FIRST_SCALE, scale];
}

function decodedOf(builder: UiGpuInstanceBuilder): DecodedUiGpuInstance[] {
    const instances = builder.instances;
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function placementOf({kind, rect, clip, color}: DecodedUiGpuInstance): Pick<DecodedUiGpuInstance, "kind" | "rect" | "clip" | "color"> {
    return {kind, rect, clip, color};
}

class AtlasOverflowDrawing {
    public readonly device = new FakeGpuDevice();
    public readonly builder = new UiGpuInstanceBuilder();
    public readonly glyphs = new PixelFontGlyphSource();
    private readonly canvas = new FakeCanvas(FRAMEBUFFER_SIDE_PX, FRAMEBUFFER_SIDE_PX);
    private readonly frame = new GpuFrame(this.device, new FakeCanvasContext(this.canvas, FORMAT), this.canvas, FORMAT);
    private readonly drawing = new UiGpuDrawing(this.device);

    public draw(scales: readonly number[]): DrawnFrame {
        const builder = this.builder, atlas = builder.atlas;
        builder.build(listAt(scales), FRAMEBUFFER_SIDE_PX, FRAMEBUFFER_SIDE_PX, PIXELS_PER_SCREEN_UNIT_X, this.glyphs);
        const pass = this.device.createCommandEncoder().beginRenderPass({label: UI_PASS_LABEL, colorAttachments: []});
        this.drawing.draw(pass, this.frame, builder.instances, builder.batches, atlas, FRAMEBUFFER_SIDE_PX, FRAMEBUFFER_SIDE_PX);
        pass.end();
        return {instances: decodedOf(builder), sidePx: atlas.sidePx, evictions: atlas.evictions, glyphCount: atlas.glyphCount};
    }

    public atlasTexture(): FakeGpuTexture {
        return this.device.textures.filter(texture => texture.descriptor.label === UI_GPU_DRAW_NAME && texture.descriptor.format === UI_GLYPH_ATLAS_FORMAT).at(-1)!;
    }

    public atlasTexels(): {readonly sidePx: number, readonly texels: Uint8Array} {
        const texture = this.atlasTexture(), size = texture.descriptor.size as GPUExtent3DDict, sidePx = size.width;
        const texels = new Uint8Array(sidePx * sidePx);
        for (const write of this.device.queue.textureWrites.filter(each => each.texture === texture)) {
            const origin = write.destination.origin as GPUOrigin3DDict, written = write.size as GPUExtent3DDict, bytes = write.data as Uint8Array;
            for (let row = 0; row < written.height!; row++) {
                const from = row * write.layout.bytesPerRow!;
                texels.set(bytes.subarray(from, from + written.width), (origin.y! + row) * sidePx + origin.x!);
            }
        }
        return {sidePx, texels};
    }

    public glyphsMatchTheirMasks(drawn: DrawnFrame, scales: readonly number[]): boolean {
        const {sidePx, texels} = this.atlasTexels();
        return drawn.instances.length === scales.length * GLYPHS.length && drawn.instances.every((instance, index) => {
            const unitWidthPx = PIXELS_PER_SCREEN_UNIT_X * scales[Math.floor(index / GLYPHS.length)], unitHeightPx = unitHeightPxOf(unitWidthPx);
            const mask = this.glyphs.coverage(GLYPHS.codePointAt(index % GLYPHS.length)!, unitWidthPx, unitHeightPx);
            for (let row = 0; row < unitHeightPx; row++) {
                const start = (instance.atlasOrigin.y + row) * sidePx + instance.atlasOrigin.x;
                const shown = texels.subarray(start, start + unitWidthPx), wanted = mask.subarray(row * unitWidthPx, (row + 1) * unitWidthPx);
                if (shown.some((texel, column) => texel !== wanted[column])) return false;
            }
            return true;
        });
    }
}

describe("UiGpuInstanceBuilder and UiGpuDrawing with a glyph atlas that overflows", () => {
    test("frames of big text fill the 2048-pixel atlas, grow it to 4096 and then evict it and build again in one frame, every glyph instance over its own mask", () => {
        const drawing = new AtlasOverflowDrawing();
        const first = drawing.draw([FIRST_SCALE]);
        expect([first.sidePx, first.evictions]).toEqual([UI_GLYPH_ATLAS_FIRST_SIDE_PX, NO_EVICTIONS]);
        expect(drawing.glyphsMatchTheirMasks(first, [FIRST_SCALE])).toBe(true);
        const second = drawing.draw(withFirstScale(SECOND_SCALE));
        expect([second.sidePx, second.evictions]).toEqual([UI_GLYPH_ATLAS_FIRST_SIDE_PX, NO_EVICTIONS]);
        expect(drawing.glyphsMatchTheirMasks(second, withFirstScale(SECOND_SCALE))).toBe(true);
        const firstTexture = drawing.atlasTexture();
        const grown = drawing.draw(withFirstScale(GROWING_SCALE));
        expect([grown.sidePx, grown.evictions, grown.glyphCount]).toEqual([UI_GLYPH_ATLAS_LAST_SIDE_PX, NO_EVICTIONS, GLYPHS.length * [FIRST_SCALE, SECOND_SCALE, GROWING_SCALE].length]);
        expect([firstTexture.destroyed, (drawing.atlasTexture().descriptor.size as GPUExtent3DDict).width]).toEqual([true, UI_GLYPH_ATLAS_LAST_SIDE_PX]);
        expect(drawing.glyphsMatchTheirMasks(grown, withFirstScale(GROWING_SCALE))).toBe(true);
        for (const scale of SCALES_FILLING_THE_GROWN_ATLAS) {
            const drawn = drawing.draw(withFirstScale(scale));
            expect([drawn.sidePx, drawn.evictions]).toEqual([UI_GLYPH_ATLAS_LAST_SIDE_PX, NO_EVICTIONS]);
            expect(drawing.glyphsMatchTheirMasks(drawn, withFirstScale(scale))).toBe(true);
        }
        const grownTexture = drawing.atlasTexture();
        const evicted = drawing.draw(withFirstScale(EVICTING_SCALE));
        expect([evicted.sidePx, evicted.evictions, evicted.glyphCount]).toEqual([UI_GLYPH_ATLAS_LAST_SIDE_PX, ONE_EVICTION, GLYPHS.length * withFirstScale(EVICTING_SCALE).length]);
        expect([drawing.atlasTexture() === grownTexture, grownTexture.destroyed]).toEqual([true, false]);
        expect(drawing.glyphsMatchTheirMasks(evicted, withFirstScale(EVICTING_SCALE))).toBe(true);
        const fresh = new UiGpuInstanceBuilder();
        fresh.build(listAt(withFirstScale(EVICTING_SCALE)), FRAMEBUFFER_SIDE_PX, FRAMEBUFFER_SIDE_PX, PIXELS_PER_SCREEN_UNIT_X, drawing.glyphs);
        expect(evicted.instances.map(placementOf)).toEqual(decodedOf(fresh).map(placementOf));
        expect(evicted.instances.every(instance => instance.kind === UI_GPU_GLYPH)).toBe(true);
    });
});
