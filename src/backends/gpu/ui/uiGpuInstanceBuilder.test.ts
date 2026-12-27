import {describe, expect, test} from "../../../engine/testing/harness";
import {Color} from "../../../engine/rendering/color";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {TextColor} from "../../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {boxPaintOf} from "../../../engine/ui/boxPaint/uiBoxPaint";
import type {UiBoxPaint} from "../../../engine/ui/boxPaint/uiBoxPaint";
import {UiBoxPaintPainter} from "../../../engine/ui/boxPaint/uiBoxPaintPainter";
import {UiBox} from "../../../engine/ui/node/uiBox";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {UI_PIXEL_DEPTH} from "../../../engine/ui/node/uiPixelPaintTarget";
import type {UiPixelPaintTarget} from "../../../engine/ui/node/uiPixelPaintTarget";
import type {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {NO_UI_STATE} from "../../../engine/ui/node/uiState";
import {RGBA_BYTES_PER_PIXEL} from "../../pixels/pixelFrame";
import {builtInstances, drawListOf, drawText, edges, FAR_AWAY_UNITS, WHOLE_BUILT_FRAME} from "../testing/uiGpuBuilding";
import {decodedRgbOf} from "../testing/uiGpuReferenceRaster";
import {UiGlyphAtlas} from "./uiGlyphAtlas";
import {UI_GPU_TEXTURE_MAX_SIDE_PX} from "./uiGpuBatches";
import type {UiGpuTextureSource} from "./uiGpuBatches";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {
    UI_GPU_ALL_EDGES, UI_GPU_EDGE_BOTTOM, UI_GPU_EDGE_LEFT, UI_GPU_EDGE_RIGHT, UI_GPU_EDGE_TOP, UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_NO_EDGES, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL,
    UI_GPU_WORLD_VIEW,
} from "./uiGpuInstances";
import type {UiGpuPainterEncoder, UiGpuViewSink} from "./uiGpuPainterEncoders";
import type {UiGpuPainterTexture} from "./uiGpuPainterTextures";

const RED = Color.hex("#ff0000"), PURE_BLUE = Color.hex("#0000ff");
const IMAGE_RGB = Color.hex("#336699");
const HALF_OPACITY = 0.5, HALF_ALPHA = 128;
const TOO_FAINT = 0.001;
const BLUE_RGB = resolveTextColorRgb(TextColor.BLUE, Color.BLACK);
const IMAGE = SpriteImage.solid(4, 2, IMAGE_RGB);

class Blot implements UiDrawPainter<UiPixelPaintTarget> {
    public paints = 0;
    public shown = 0;
    public version = 1;
    public readonly contentVersion?: () => number;

    public constructor(private readonly options: {readonly unversioned?: boolean, readonly blank?: boolean} = {}) {
        if (options.unversioned !== true) this.contentVersion = () => this.version;
    }

    public paint(target: UiPixelPaintTarget, area: SnappedUiRect, clip: SnappedUiRect): void {
        this.paints++;
        if (this.options.blank === true) return;
        const x = Math.max(area.left, clip.left) + 1, y = Math.max(area.top, clip.top) + 2;
        target.blendRgb(y * target.widthPx + x, UI_PIXEL_DEPTH, PURE_BLUE, 1);
        target.markDrawn(x, y, x + 1, y + 1);
    }

    public stillShown(): void {
        this.shown++;
    }
}

function paintedTexture(builder: UiGpuInstanceBuilder, batch: number = 0): UiGpuPainterTexture {
    return builder.batches.textureOf(batch) as UiGpuPainterTexture;
}

function texelAt(texture: UiGpuTextureSource, x: number, y: number): number[] {
    const texel = (y * texture.sizeX + x) * RGBA_BYTES_PER_PIXEL;
    return [...texture.rgba.subarray(texel, texel + RGBA_BYTES_PER_PIXEL)];
}

describe("UiGpuInstanceBuilder", () => {
    test("a square fill is one opaque instance on its snapped whole-pixel rect, clipped to its clip snapped with the same unit and clamped to the framebuffer", () => {
        const [whole, clipped] = builtInstances(drawListOf(list => {
            list.clipTo(-1, -1, 100, 100);
            list.fillRect(1.25, 0.5, 2.5, 1, TextColor.BLUE);
            list.clipTo(1.4, 0.3, 3.6, 0.8);
            list.fillRect(0, 0, 10, 2, TextColor.BLUE);
        }));
        expect([whole.kind, whole.edges, whole.rect, whole.clip, decodedRgbOf(whole.color), whole.color.a]).toEqual([UI_GPU_FILL, UI_GPU_NO_EDGES, edges(10, 8, 30, 24), WHOLE_BUILT_FRAME, BLUE_RGB, 1]);
        expect(clipped.clip).toEqual(edges(11, 5, 29, 13));
    });

    test("what is outside its clip or the framebuffer, too faint, empty or too big for a texture adds nothing", () => {
        const blot = new Blot();
        expect(builtInstances(drawListOf(list => {
            list.border(0, 0, 4, 2, "none", TextColor.RED);
            list.border(0, 0, 0, 2, "single", TextColor.RED);
            list.image(0, 0, IMAGE, Color.WHITE, 0);
            list.image(0, 0, IMAGE, Color.WHITE, TOO_FAINT);
            list.image(0, 0, SpriteImage.solid(UI_GPU_TEXTURE_MAX_SIDE_PX + 1, 1, IMAGE_RGB), Color.WHITE, 1, 1, 1);
            list.clipTo(0, 0, 2, 1);
            list.fillRect(3, 0, 1, 1, TextColor.BLUE);
            list.image(3, 0, IMAGE, Color.WHITE, 1);
            list.paint(3, 0, 2, 1, blot);
            list.clipTo(50, 0, 60, 1);
            list.fillRect(50, 0, 1, 1, TextColor.BLUE);
            list.clipTo(2, 0, 2, 1);
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
        }))).toEqual([]);
        expect(blot.paints).toBe(0);
    });

    test("each scale slot snaps with its own whole-pixel unit width, so a zoomed subtree's rects and clips use the zoomed unit", () => {
        const mixed = builtInstances(drawListOf(list => {
            list.fillRect(1, 0, 1, 1, TextColor.BLUE);
            list.useScale(1.4);
            list.clipTo(0, 0, 3, 1);
            list.fillRect(1, 0, 1, 1, TextColor.BLUE);
        }));
        expect(mixed.map(({rect}) => rect)).toEqual([edges(8, 0, 16, 16), edges(11, 0, 22, 22)]);
        expect(mixed[1].clip.right).toBe(3 * 11);
    });

    test("rounded fills and borders carry their corner radii and line thickness in pixels, a double border as two outlines", () => {
        const shapes = builtInstances(drawListOf(list => {
            list.fillRect(0, 0, 4, 2, TextColor.BLUE, 1);
            list.border(0, 0, 4, 2, "single", TextColor.RED, 1);
            list.border(0, 0, 4, 2, "double", TextColor.RED);
            list.border(0, 0, 4, 2, "thick", TextColor.RED);
        }));
        expect(shapes.map(shape => [shape.kind, shape.edges, shape.rect, shape.thicknessPx, shape.outerRadiusPx, shape.innerRadiusPx])).toEqual([
            [UI_GPU_ROUNDED_FILL, UI_GPU_NO_EDGES, edges(0, 0, 32, 32), 0, 8, 0],
            [UI_GPU_OUTLINE, UI_GPU_ALL_EDGES, edges(3, 7, 29, 25), 1, 5, 4],
            [UI_GPU_OUTLINE, UI_GPU_ALL_EDGES, edges(2, 6, 30, 26), 1, 0, 0],
            [UI_GPU_OUTLINE, UI_GPU_ALL_EDGES, edges(5, 9, 27, 23), 1, 0, 0],
            [UI_GPU_OUTLINE, UI_GPU_ALL_EDGES, edges(3, 7, 29, 25), 2, 0, 0],
        ]);
    });

    test("an image is one textured instance on its snapped rect, carrying its tint, its opacity as alpha and its texture's size", () => {
        const [instance] = builtInstances(drawListOf(list => list.image(1, 1, IMAGE, Color.hex("#e0a84a"), HALF_OPACITY, 2, 1)));
        expect([instance.kind, instance.rect, instance.textureSize]).toEqual([UI_GPU_IMAGE, edges(8, 16, 24, 32), {x: 4, y: 2}]);
        expect([decodedRgbOf(instance.color), Math.round(instance.color.a * CHANNEL_MAX)]).toEqual([Color.hex("#e0a84a"), HALF_ALPHA]);
    });

    test("a box paint is a fill with its opacity as alpha and an outline of its hairline on the edges it has, square on a single edge, and nothing when it draws nothing", () => {
        const drawnBy = (fields: Partial<UiBoxPaint>) => {
            const painter = new UiBoxPaintPainter().configure(boxPaintOf(fields), Object.assign(new UiBox(), {cornerRadius: 1}), NO_UI_STATE, 4, 2);
            return builtInstances(drawListOf(list => list.paint(0, 0, 4, 2, painter)));
        };
        const fillColor = TextColor.packedRgb(IMAGE_RGB), hairlineColor = TextColor.packedRgb(RED);
        const [fill, outline] = drawnBy({fillColor, fillOpacity: HALF_OPACITY, hairlineEdges: "all", hairlinePx: 2, hairlineColor});
        expect([fill.kind, fill.rect, fill.outerRadiusPx, decodedRgbOf(fill.color), Math.round(fill.color.a * CHANNEL_MAX)]).toEqual([UI_GPU_ROUNDED_FILL, edges(0, 0, 32, 32), 8, IMAGE_RGB, HALF_ALPHA]);
        expect([outline.edges, outline.thicknessPx, outline.outerRadiusPx, outline.innerRadiusPx, decodedRgbOf(outline.color), outline.color.a]).toEqual([UI_GPU_ALL_EDGES, 2, 8, 6, RED, 1]);
        const single = (["top", "bottom", "left", "right"] as const).map(edge => drawnBy({hairlineEdges: edge, hairlineColor}).map(({kind, edges: drawn, outerRadiusPx}) => [kind, drawn, outerRadiusPx]));
        expect(single).toEqual([UI_GPU_EDGE_TOP, UI_GPU_EDGE_BOTTOM, UI_GPU_EDGE_LEFT, UI_GPU_EDGE_RIGHT].map(edge => [[UI_GPU_OUTLINE, edge, 0]]));
        expect([drawnBy({}), drawnBy({fillColor, fillOpacity: TOO_FAINT})]).toEqual([[], []]);
    });

    test("instances keep the draw list's order and share a batch while they need the same texture or none, another texture starting a batch at its first instance", () => {
        const other = SpriteImage.solid(2, 2, IMAGE_RGB), builder = new UiGpuInstanceBuilder(), blot = new Blot();
        const batchesOf = () => Array.from({length: builder.batches.count}, (_, batch) => [builder.batches.firstInstanceOf(batch), builder.batches.endOf(batch, builder.instances.count), builder.batches.textureOf(batch)]);
        const kinds = builtInstances(drawListOf(list => {
            list.fillRect(0, 0, 4, 1, TextColor.BLUE);
            list.image(0, 0, IMAGE, Color.WHITE, 1);
            list.fillRect(0, 0, 4, 1, TextColor.BLUE, 1);
            list.image(1, 0, IMAGE, Color.WHITE, 1);
            list.image(0, 0, other, Color.WHITE, 1);
            drawText(list, "a", 0, 0, TextColor.RED);
            list.paint(0, 0, 2, 2, blot);
            list.border(0, 0, 4, 2, "single", TextColor.RED);
            list.image(0, 0, IMAGE, Color.WHITE, 1);
        }), builder).map(({kind}) => kind);
        expect(kinds).toEqual([UI_GPU_FILL, UI_GPU_IMAGE, UI_GPU_ROUNDED_FILL, UI_GPU_IMAGE, UI_GPU_IMAGE, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_OUTLINE, UI_GPU_IMAGE]);
        expect(batchesOf()).toEqual([[0, 4, IMAGE], [4, 6, other], [6, 8, paintedTexture(builder, 2)], [8, 9, IMAGE]]);
        builtInstances(drawListOf(list => list.fillRect(0, 0, 4, 1, TextColor.BLUE)), builder);
        expect(batchesOf()).toEqual([[0, 1, undefined]]);
    });

    test("rect edges beyond the 16-bit range clamp to it, keeping what the framebuffer shows", () => {
        const [far] = builtInstances(drawListOf(list => {
            list.clipTo(-FAR_AWAY_UNITS, -FAR_AWAY_UNITS, FAR_AWAY_UNITS, FAR_AWAY_UNITS);
            list.fillRect(-FAR_AWAY_UNITS, -FAR_AWAY_UNITS, 2 * FAR_AWAY_UNITS, 2 * FAR_AWAY_UNITS, TextColor.BLUE);
        }));
        expect([far.rect, far.clip]).toEqual([edges(-32768, -32768, 32767, 32767), WHOLE_BUILT_FRAME]);
    });

    test("more instances than the first capacity grow the list, and building again starts from an empty one", () => {
        const builder = new UiGpuInstanceBuilder();
        const many = builtInstances(drawListOf(list => {
            for (let index = 0; index < 1000; index++) list.fillRect(index % 40, 0, 1, 1, TextColor.BLUE);
        }), builder);
        expect(many.map(({rect}) => rect.left)).toEqual(many.map((_, index) => index % 40 * 8));
        expect([many.length, builtInstances(drawListOf(list => list.fillRect(0, 0, 1, 1, TextColor.BLUE)), builder).length]).toEqual([1000, 1]);
    });
});

describe("UiGpuInstanceBuilder painters", () => {
    test("the first encoder that takes a painter places it, the others are not offered it, and a painter none takes is painted into a texture", () => {
        const taken = new Blot(), left = new Blot(), view: UiGpuTextureSource = {sizeX: 8, sizeY: 8, rgba: new Uint8Array(8 * 8 * RGBA_BYTES_PER_PIXEL)};
        const encoderTaking = (painterOrNone: UiDrawPainter | undefined): UiGpuPainterEncoder & {offered: UiDrawPainter[]} => ({
            offered: [],
            place(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, sink: UiGpuViewSink): boolean {
                this.offered.push(painter);
                if (painter === painterOrNone) sink.placeViewTexture(view, view.sizeX, view.sizeY, area, clip);
                return painter === painterOrNone;
            },
        });
        const first = encoderTaking(taken), second = encoderTaking(undefined);
        const kinds = builtInstances(drawListOf(list => {
            list.paint(0, 0, 2, 2, taken);
            list.paint(0, 0, 2, 2, left);
        }), new UiGpuInstanceBuilder(new UiGlyphAtlas(), {encoders: [first, second]})).map(({kind}) => kind);
        expect([kinds, first.offered, second.offered]).toEqual([[UI_GPU_WORLD_VIEW, UI_GPU_IMAGE], [taken, left], [left]]);
    });

    test("a painter is painted into a texture the size of its area, transparent where it paints nothing, and drawn untinted and opaque on the area", () => {
        const builder = new UiGpuInstanceBuilder(), [instance] = builtInstances(drawListOf(list => list.paint(1, 1, 2, 1, new Blot())), builder), texture = paintedTexture(builder);
        expect([instance.kind, instance.rect, instance.textureSize, decodedRgbOf(instance.color), instance.color.a]).toEqual([UI_GPU_IMAGE, edges(8, 16, 24, 32), {x: 16, y: 16}, Color.WHITE, 1]);
        expect([texture.sizeX, texture.sizeY, texelAt(texture, 1, 2), texelAt(texture, 0, 0)[3]]).toEqual([16, 16, [0, 0, CHANNEL_MAX, CHANNEL_MAX], 0]);
    });

    test("a painter's texture is reused while its content version and area size stay, even where the area moves, and painted again when either changes", () => {
        const builder = new UiGpuInstanceBuilder(), blot = new Blot();
        const drawnAt = (x: number, width: number) => builtInstances(drawListOf(list => list.paint(x, 2, width, 1, blot)), builder)[0].rect.left;
        drawnAt(1, 2);
        const texture = paintedTexture(builder), uploadedVersion = texture.version;
        expect([drawnAt(3, 2), blot.paints, blot.shown, texture.version]).toEqual([24, 1, 1, uploadedVersion]);
        blot.version = 2;
        drawnAt(3, 2);
        drawnAt(3, 3);
        expect([blot.paints, builder.painterTextures.repaints, texture.sizeX, paintedTexture(builder) === texture, texture.version > uploadedVersion]).toEqual([3, 3, 24, true, true]);
    });

    test("a painter without a content version is painted every build, and one painting nothing adds no instance", () => {
        const builder = new UiGpuInstanceBuilder(), unversioned = drawListOf(list => list.paint(0, 0, 1, 1, new Blot({unversioned: true})));
        builtInstances(unversioned, builder);
        builtInstances(unversioned, builder);
        expect([builder.painterTextures.repaints, builtInstances(drawListOf(list => list.paint(0, 0, 1, 1, new Blot({blank: true}))), builder)]).toEqual([2, []]);
    });

    test("the same painter twice in one build gets a texture for each place, and both are reused by the next build", () => {
        const builder = new UiGpuInstanceBuilder(), blot = new Blot(), twice = drawListOf(list => {
            list.paint(0, 0, 2, 1, blot);
            list.paint(0, 2, 3, 1, blot);
        });
        expect([builtInstances(twice, builder).map(({textureSize}) => textureSize.x), builder.batches.count]).toEqual([[16, 24], 2]);
        builtInstances(twice, builder);
        expect(builder.painterTextures.repaints).toBe(2);
    });

    test("an area longer than a texture side paints only its part inside the clip, placed at its offset into the area", () => {
        const builder = new UiGpuInstanceBuilder(), [instance] = builtInstances(drawListOf(list => {
            list.clipTo(0, 0, 20, 1);
            list.paint(-10, 0, 400, 1, new Blot());
        }), builder), texture = paintedTexture(builder);
        expect([texture.sizeX, texture.sizeY, texture.offsetXPx, instance.rect, texelAt(texture, 1, 2)[3]]).toEqual([160, 16, 80, edges(0, 0, 160, 16), CHANNEL_MAX]);
    });
});
