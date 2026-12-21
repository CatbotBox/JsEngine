import {describe, expect, test} from "../../../engine/testing/harness";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {CHANNEL_MAX, WHITE_RGB} from "../../../engine/rendering/packedRgb";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {TextColor} from "../../../engine/rendering/textColor";
import {boxPaintOf} from "../../../engine/ui/boxPaint/uiBoxPaint";
import type {UiBoxPaint} from "../../../engine/ui/boxPaint/uiBoxPaint";
import {UiBoxPaintPainter} from "../../../engine/ui/boxPaint/uiBoxPaintPainter";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {UI_PIXEL_DEPTH} from "../../../engine/ui/node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../../../engine/ui/node/uiPixelPaintTarget";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {NO_UI_STATE} from "../../../engine/ui/node/uiState";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {decodedRgbOf, decodeUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import type {DecodedUiGpuInstance} from "../testing/uiGpuReferenceRaster";
import {UI_GPU_TEXTURE_MAX_SIDE_PX} from "./uiGpuBatches";
import type {UiGpuBatchTexture, UiGpuTextureSource} from "./uiGpuBatches";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {
    UI_GPU_ALL_EDGES,
    UI_GPU_EDGE_BOTTOM,
    UI_GPU_EDGE_LEFT,
    UI_GPU_EDGE_RIGHT,
    UI_GPU_EDGE_TOP,
    UI_GPU_FILL,
    UI_GPU_GLYPH,
    UI_GPU_IMAGE,
    UI_GPU_OUTLINE,
    UI_GPU_ROUNDED_FILL,
} from "./uiGpuInstances";
import type {UiGpuPainterTexture} from "./uiGpuPainterTextures";

const WIDTH_PX = 320, HEIGHT_PX = 160;
const PIXELS_PER_SCREEN_UNIT_X = 8, UNIT_HEIGHT_PX = 16;
const UNSCALED = 1;
const FAR_AWAY_UNITS = 10000;
const OPAQUE = 1;
const HALF_OPACITY = 0.5, HALF_ALPHA = 128;
const TOO_FAINT = 0.001;
const NO_OPACITY = 0;
const TINT_RGB = 0xe0a84a;
const IMAGE_RGB = 0x336699;
const RED_RGB = 0xff0000;
const ROUNDED_UNITS = 1;
const THICK_PX = 2;
const BOX_WIDTH_UNITS = 4, BOX_HEIGHT_UNITS = 2;
const BLOT_OFFSET = {x: 1, y: 2};
const BLOT_SIDE_PX = 1;
const NOTHING = 0;
const ONCE = 1, TWICE = 2, THRICE = 3;
const VERSION = 1, NEXT_VERSION = 2;
const CELL_GLYPHS = new PixelFontGlyphSource();
const LONG_AREA_UNITS = 400;
const CLIP_UNITS = 20;
const LEFT_OF_SCREEN_UNITS = -10;
const ALPHA_BYTE = 3;

class Blot implements UiDrawPainter<UiPixelPaintTarget> {
    public version: number | undefined = VERSION;
    public paints = 0;
    public shown = 0;
    public blank = false;

    public contentVersion(): number {
        return this.version!;
    }

    public paint(target: UiPixelPaintTarget, area: SnappedUiRect, clip: SnappedUiRect): void {
        this.paints++;
        const x = Math.max(area.left, clip.left) + BLOT_OFFSET.x, y = Math.max(area.top, clip.top) + BLOT_OFFSET.y;
        if (this.blank) return;
        target.blendRgb(y * target.widthPx + x, UI_PIXEL_DEPTH, RED_RGB, OPAQUE);
        target.markDrawn(x, y, x + BLOT_SIDE_PX, y + BLOT_SIDE_PX);
    }

    public stillShown(): void {
        this.shown++;
    }
}

class UnversionedBlot implements UiDrawPainter<UiPixelPaintTarget> {
    public paint(target: UiPixelPaintTarget, area: SnappedUiRect): void {
        target.blendRgb(area.top * target.widthPx + area.left, UI_PIXEL_DEPTH, RED_RGB, OPAQUE);
        target.markDrawn(area.left, area.top, area.left + BLOT_SIDE_PX, area.top + BLOT_SIDE_PX);
    }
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

function decoded(builder: UiGpuInstanceBuilder): DecodedUiGpuInstance[] {
    const instances = builder.instances;
    return Array.from({length: instances.count}, (_, index) => decodeUiGpuInstance(instances.words, index));
}

function builtWith(builder: UiGpuInstanceBuilder, list: UiDrawList): DecodedUiGpuInstance[] {
    builder.build(list, WIDTH_PX, HEIGHT_PX, PIXELS_PER_SCREEN_UNIT_X, CELL_GLYPHS);
    return decoded(builder);
}

function built(list: UiDrawList): DecodedUiGpuInstance[] {
    return builtWith(new UiGpuInstanceBuilder(), list);
}

function boxPainter(fields: Partial<UiBoxPaint>, box: Partial<UiBox> = {}): UiBoxPaintPainter {
    return new UiBoxPaintPainter().configure(boxPaintOf(fields), Object.assign(new UiBox(), box), NO_UI_STATE, BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS);
}

function batchesOf(builder: UiGpuInstanceBuilder): {first: number, end: number, texture: UiGpuBatchTexture | undefined}[] {
    const {batches, instances} = builder;
    return Array.from({length: batches.count}, (_, batch) => ({first: batches.firstInstanceOf(batch), end: batches.endOf(batch, instances.count), texture: batches.textureOf(batch)}));
}

function alphaAt(texture: UiGpuTextureSource, x: number, y: number): number {
    return texture.rgba[(y * texture.sizeX + x) * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE];
}

function onlyTexture(builder: UiGpuInstanceBuilder): UiGpuPainterTexture {
    return builder.batches.textureOf(0) as UiGpuPainterTexture;
}

describe("UiGpuInstanceBuilder images", () => {
    const image = SpriteImage.solid(4, 2, IMAGE_RGB);

    test("an image is one textured instance on its snapped rect, carrying its tint, its opacity as alpha and its texture's size", () => {
        const [instance] = built(listOf(list => list.image(1, 1, image, TINT_RGB, HALF_OPACITY, 2, 1)));
        expect([instance.kind, instance.rect, instance.textureSize]).toEqual([UI_GPU_IMAGE, {left: 8, top: 16, right: 24, bottom: 32}, {x: 4, y: 2}]);
        expect([decodedRgbOf(instance.color), Math.round(instance.color.a * CHANNEL_MAX)]).toEqual([TINT_RGB, HALF_ALPHA]);
    });

    test("an image with no opacity, outside its clip or too big for a texture adds nothing", () => {
        expect(built(listOf(list => {
            list.image(0, 0, image, WHITE_RGB, NO_OPACITY);
            list.image(0, 0, image, WHITE_RGB, TOO_FAINT);
            list.image(0, 0, SpriteImage.solid(UI_GPU_TEXTURE_MAX_SIDE_PX + 1, 1, IMAGE_RGB), WHITE_RGB, OPAQUE, 1, 1);
            list.clipTo(10, 0, 20, 1);
            list.image(0, 0, image, WHITE_RGB, OPAQUE);
        })).length).toBe(NOTHING);
    });

    test("instances share a batch while they need the same texture or none, and another texture starts a batch at its first instance", () => {
        const other = SpriteImage.solid(2, 2, IMAGE_RGB), builder = new UiGpuInstanceBuilder();
        const kinds = builtWith(builder, listOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.image(0, 0, image, WHITE_RGB, OPAQUE);
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.image(1, 0, image, WHITE_RGB, OPAQUE);
            list.image(0, 0, other, WHITE_RGB, OPAQUE);
            list.beginText(0, 0, TextColor.RED);
            list.addGlyph("a".codePointAt(0)!, 1);
            list.image(0, 0, image, WHITE_RGB, OPAQUE);
        })).map(instance => instance.kind);
        expect(kinds).toEqual([UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_IMAGE, UI_GPU_GLYPH, UI_GPU_IMAGE]);
        expect(batchesOf(builder)).toEqual([{first: 0, end: 4, texture: image}, {first: 4, end: 6, texture: other}, {first: 6, end: 7, texture: image}]);
    });

    test("a frame without images or painters is one batch with no texture, and building again starts the batches over", () => {
        const builder = new UiGpuInstanceBuilder();
        builtWith(builder, listOf(list => list.image(0, 0, image, WHITE_RGB, OPAQUE)));
        builtWith(builder, listOf(list => list.fillRect(0, 0, 4, 1, TextColor.BLUE)));
        expect(batchesOf(builder)).toEqual([{first: 0, end: 1, texture: undefined}]);
    });
});

describe("UiGpuInstanceBuilder box paint", () => {
    test("a box paint's fill takes its opacity as alpha and its corners in pixels, and an all-round hairline is one outline with its inner radius", () => {
        const [fill, outline] = built(listOf(list => list.paint(0, 0, BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS, boxPainter(
            {fillColor: TextColor.packedRgb(IMAGE_RGB), fillOpacity: HALF_OPACITY, hairlineEdges: "all", hairlinePx: THICK_PX, hairlineColor: TextColor.packedRgb(RED_RGB)}, {cornerRadius: ROUNDED_UNITS},
        ))));
        expect([fill.kind, fill.rect, fill.outerRadiusPx, decodedRgbOf(fill.color), Math.round(fill.color.a * CHANNEL_MAX)])
            .toEqual([UI_GPU_ROUNDED_FILL, {left: 0, top: 0, right: 32, bottom: 32}, PIXELS_PER_SCREEN_UNIT_X, IMAGE_RGB, HALF_ALPHA]);
        expect([outline.kind, outline.edges, outline.thicknessPx, outline.outerRadiusPx, outline.innerRadiusPx, decodedRgbOf(outline.color), outline.color.a])
            .toEqual([UI_GPU_OUTLINE, UI_GPU_ALL_EDGES, THICK_PX, PIXELS_PER_SCREEN_UNIT_X, PIXELS_PER_SCREEN_UNIT_X - THICK_PX, RED_RGB, OPAQUE]);
    });

    test("hairlines on single edges are square outlines on those edges only, and a box paint drawing nothing adds nothing", () => {
        const edges = (["top", "bottom", "left", "right"] as const).map(edge => {
            const [outline] = built(listOf(list => list.paint(0, 0, BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS, boxPainter({hairlineEdges: edge, hairlineColor: TextColor.packedRgb(RED_RGB)}, {cornerRadius: ROUNDED_UNITS}))));
            return [outline.kind, outline.edges, outline.outerRadiusPx, outline.innerRadiusPx];
        });
        expect(edges).toEqual([UI_GPU_EDGE_TOP, UI_GPU_EDGE_BOTTOM, UI_GPU_EDGE_LEFT, UI_GPU_EDGE_RIGHT].map(edge => [UI_GPU_OUTLINE, edge, 0, 0]));
        expect(built(listOf(list => {
            list.paint(0, 0, BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS, boxPainter({}));
            list.paint(0, 0, BOX_WIDTH_UNITS, BOX_HEIGHT_UNITS, boxPainter({fillColor: TextColor.packedRgb(IMAGE_RGB), fillOpacity: TOO_FAINT}));
        })).length).toBe(NOTHING);
    });
});

describe("UiGpuInstanceBuilder painters", () => {
    test("another painter is painted into a texture the size of its area, transparent where it paints nothing, and drawn untinted and opaque on the area", () => {
        const builder = new UiGpuInstanceBuilder();
        const [instance] = builtWith(builder, listOf(list => list.paint(1, 1, 2, 1, new Blot())));
        const texture = onlyTexture(builder);
        expect([instance.kind, instance.rect, instance.textureSize, decodedRgbOf(instance.color), instance.color.a])
            .toEqual([UI_GPU_IMAGE, {left: 8, top: 16, right: 24, bottom: 32}, {x: 16, y: 16}, WHITE_RGB, OPAQUE]);
        expect([texture.sizeX, texture.sizeY, alphaAt(texture, BLOT_OFFSET.x, BLOT_OFFSET.y), alphaAt(texture, 0, 0)]).toEqual([16, 16, CHANNEL_MAX, NOTHING]);
        const red = (BLOT_OFFSET.y * texture.sizeX + BLOT_OFFSET.x) * RGBA_BYTES_PER_PIXEL;
        expect([...texture.rgba.subarray(red, red + RGBA_BYTES_PER_PIXEL)]).toEqual([CHANNEL_MAX, 0, 0, CHANNEL_MAX]);
    });

    test("a painter's texture is reused while its content version and area size stay, even where the area moves, and painted again when either changes", () => {
        const builder = new UiGpuInstanceBuilder(), blot = new Blot();
        builtWith(builder, listOf(list => list.paint(1, 1, 2, 1, blot)));
        const texture = onlyTexture(builder), uploadedVersion = texture.version;
        const [moved] = builtWith(builder, listOf(list => list.paint(3, 2, 2, 1, blot)));
        expect([blot.paints, blot.shown, builder.painterTextures.repaints, texture.version, moved.rect.left]).toEqual([ONCE, ONCE, ONCE, uploadedVersion, 24]);
        blot.version = NEXT_VERSION;
        builtWith(builder, listOf(list => list.paint(3, 2, 2, 1, blot)));
        builtWith(builder, listOf(list => list.paint(3, 2, 3, 1, blot)));
        expect([blot.paints, builder.painterTextures.repaints, texture.sizeX, onlyTexture(builder)]).toEqual([THRICE, THRICE, 24, texture]);
        expect(texture.version).toBeGreaterThan(uploadedVersion);
    });

    test("a painter without a content version is painted every build, and one painting nothing adds no instance", () => {
        const builder = new UiGpuInstanceBuilder(), unversioned = new UnversionedBlot(), blank = new Blot();
        blank.blank = true;
        builtWith(builder, listOf(list => list.paint(0, 0, 1, 1, unversioned)));
        builtWith(builder, listOf(list => list.paint(0, 0, 1, 1, unversioned)));
        expect(builder.painterTextures.repaints).toBe(TWICE);
        expect(builtWith(builder, listOf(list => list.paint(0, 0, 1, 1, blank))).length).toBe(NOTHING);
    });

    test("the same painter twice in one build gets a texture for each place, and both are reused by the next build", () => {
        const builder = new UiGpuInstanceBuilder(), blot = new Blot();
        const twice = listOf(list => {
            list.paint(0, 0, 2, 1, blot);
            list.paint(0, 2, 3, 1, blot);
        });
        const [small, wide] = builtWith(builder, twice);
        expect([small.textureSize, wide.textureSize, builder.batches.count]).toEqual([{x: 16, y: 16}, {x: 24, y: 16}, TWICE]);
        builtWith(builder, twice);
        expect(builder.painterTextures.repaints).toBe(TWICE);
    });

    test("an area longer than a texture side paints only its part inside the clip, placed at its offset into the area", () => {
        const builder = new UiGpuInstanceBuilder(), blot = new Blot();
        const [instance] = builtWith(builder, listOf(list => {
            list.clipTo(0, 0, CLIP_UNITS, 1);
            list.paint(LEFT_OF_SCREEN_UNITS, 0, LONG_AREA_UNITS, 1, blot);
        }));
        const texture = onlyTexture(builder);
        expect([texture.sizeX, texture.sizeY, texture.offsetXPx, instance.rect]).toEqual([CLIP_UNITS * PIXELS_PER_SCREEN_UNIT_X, UNIT_HEIGHT_PX, -LEFT_OF_SCREEN_UNITS * PIXELS_PER_SCREEN_UNIT_X, {left: 0, top: 0, right: 160, bottom: 16}]);
        expect(alphaAt(texture, BLOT_OFFSET.x, BLOT_OFFSET.y)).toBe(CHANNEL_MAX);
    });

    test("a painter outside its clip is neither painted nor drawn", () => {
        const builder = new UiGpuInstanceBuilder(), blot = new Blot();
        expect(builtWith(builder, listOf(list => {
            list.clipTo(10, 0, 20, 1);
            list.paint(0, 0, 2, 1, blot);
        })).length).toBe(NOTHING);
        expect(blot.paints).toBe(NOTHING);
    });
});
