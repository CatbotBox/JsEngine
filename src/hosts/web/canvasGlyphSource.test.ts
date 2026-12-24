import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import type {GlyphCanvasContext, GlyphCanvasMetrics} from "../../engine/rendering/text/glyphCanvas";
import {CanvasGlyphSource, DEFAULT_GLYPH_FONT_FAMILY, glyphCanvasFactoryIn, insertHostGlyphSource} from "./canvasGlyphSource";
import type {GlyphCanvas, GlyphCanvasScope} from "./canvasGlyphSource";

const ADVANCE_PER_EM = 0.5;
const ASCENT_PER_EM = 0.75;
const DESCENT_PER_EM = 0.25;
const RGBA_BYTES_PER_PIXEL = 4;
const ALPHA_BYTE = 3;
const BYTE_VALUES = 256;
const ALPHA_STRIDE = 37;
const UNRELATED_COLOUR_BYTE = 200;
const OPAQUE_WHITE = "#ffffff";
const LETTER_A = "A".codePointAt(0)!;
const LETTER_B = "B".codePointAt(0)!;
const SMILE = 0x1F600;

const WIDTH_BOUND_BOX = {widthPx: 10, heightPx: 30, fontSizePx: 20, originX: 0, baselineY: 20};
const HEIGHT_BOUND_BOX = {widthPx: 20, heightPx: 16, fontSizePx: 16, originX: 6, baselineY: 12};

interface FilledText {
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly font: string;
    readonly fillStyle: unknown;
}

class FakeGlyphContext implements GlyphCanvasContext {
    public font = "";
    public fillStyle: unknown = "";
    public textAlign = "";
    public textBaseline = "";
    public readonly filled: FilledText[] = [];
    public clears = 0;

    public constructor(public readonly widthPx: number, public readonly heightPx: number) {
    }

    public measureText(): GlyphCanvasMetrics {
        const sizePx = parseFloat(this.font);
        return {width: sizePx * ADVANCE_PER_EM, fontBoundingBoxAscent: sizePx * ASCENT_PER_EM, fontBoundingBoxDescent: sizePx * DESCENT_PER_EM};
    }

    public clearRect(): void {
        this.clears++;
    }

    public fillText(text: string, x: number, y: number): void {
        this.filled.push({text, x, y, font: this.font, fillStyle: this.fillStyle});
    }

    public getImageData(_x: number, _y: number, width: number, height: number): {data: Uint8Array} {
        const data = new Uint8Array(width * height * RGBA_BYTES_PER_PIXEL).fill(UNRELATED_COLOUR_BYTE);
        const codePoint = this.filled[this.filled.length - 1].text.codePointAt(0)!;
        for (let pixel = 0; pixel < width * height; pixel++) data[pixel * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE] = expectedAlpha(codePoint, pixel);
        return {data};
    }
}

function expectedAlpha(codePoint: number, pixel: number): number {
    return (codePoint + pixel * ALPHA_STRIDE) % BYTE_VALUES;
}

class FakeCanvasFactory {
    public readonly contexts: FakeGlyphContext[] = [];

    public readonly create = (widthPx: number, heightPx: number): FakeGlyphContext => {
        const context = new FakeGlyphContext(widthPx, heightPx);
        this.contexts.push(context);
        return context;
    };
}

function fakeScope(gives2d: boolean): GlyphCanvasScope {
    class FakeOffscreenCanvas implements GlyphCanvas {
        public constructor(private readonly widthPx: number, private readonly heightPx: number) {
        }

        public getContext(): GlyphCanvasContext | null {
            return gives2d ? new FakeGlyphContext(this.widthPx, this.heightPx) : null;
        }
    }
    return {OffscreenCanvas: FakeOffscreenCanvas};
}

describe("CanvasGlyphSource", () => {
    test("the coverage is the canvas alpha channel of the filled glyph", () => {
        const factory = new FakeCanvasFactory();
        const source = new CanvasGlyphSource(factory.create);
        const {widthPx, heightPx} = HEIGHT_BOUND_BOX;
        const mask = source.coverage(LETTER_A, widthPx, heightPx);
        expect(mask.length).toBe(widthPx * heightPx);
        expect(Array.from(mask)).toEqual(Array.from({length: widthPx * heightPx}, (_, pixel) => expectedAlpha(LETTER_A, pixel)));
        const context = factory.contexts[0];
        expect(context.clears).toBe(1);
        expect(context.filled.map(fill => fill.text)).toEqual(["A"]);
        expect(context.filled[0].fillStyle).toBe(OPAQUE_WHITE);
        expect(source.coverage(SMILE, widthPx, heightPx).length).toBe(widthPx * heightPx);
        expect(context.filled[1].text).toBe(String.fromCodePoint(SMILE));
    });

    test("a box narrower than the font's aspect fits the advance to its width, a wider one the font box to its height, each centred the other way", () => {
        for (const [box, family] of [[WIDTH_BOUND_BOX, undefined], [HEIGHT_BOUND_BOX, "serif"]] as const) {
            const factory = new FakeCanvasFactory();
            new CanvasGlyphSource(factory.create, family).coverage(LETTER_A, box.widthPx, box.heightPx);
            const {font, x, y} = factory.contexts[0].filled[0];
            expect({font, x, y}).toEqual({font: `${box.fontSizePx}px ${family ?? DEFAULT_GLYPH_FONT_FAMILY}`, x: box.originX, y: box.baselineY});
        }
    });

    test("the same source with another family rasterises in that family and keeps its own glyphs", () => {
        const factory = new FakeCanvasFactory(), source = new CanvasGlyphSource(factory.create), {widthPx, heightPx} = HEIGHT_BOUND_BOX;
        const own = source.coverage(LETTER_A, widthPx, heightPx), other = source.withFamily("Fake Mono").coverage(LETTER_A, widthPx, heightPx);
        expect(factory.contexts.map(context => context.filled[0].font.split("px ")[1])).toEqual([DEFAULT_GLYPH_FONT_FAMILY, "Fake Mono"]);
        expect([other === own, source.coverage(LETTER_A, widthPx, heightPx) === own]).toEqual([false, true]);
    });

    test("caches one mask per code point and size, and one canvas per size", () => {
        const factory = new FakeCanvasFactory();
        const source = new CanvasGlyphSource(factory.create);
        const {widthPx, heightPx} = HEIGHT_BOUND_BOX;
        const first = source.coverage(LETTER_A, widthPx, heightPx);
        expect(source.coverage(LETTER_A, widthPx, heightPx)).toBe(first);
        expect(factory.contexts[0].filled.length).toBe(1);
        expect(source.coverage(LETTER_B, widthPx, heightPx)).not.toBe(first);
        expect(factory.contexts.length).toBe(1);
        expect(source.coverage(LETTER_A, heightPx, widthPx)).not.toBe(first);
        expect(factory.contexts.map(context => [context.widthPx, context.heightPx])).toEqual([[widthPx, heightPx], [heightPx, widthPx]]);
    });

    test("a host glyph source is inserted only where OffscreenCanvas gives a 2d context", () => {
        const withCanvas = new World({platform: new MemoryPlatform()});
        insertHostGlyphSource(withCanvas, fakeScope(true));
        const inserted = withCanvas.resources.tryGet(HostGlyphSource);
        expect([inserted?.source instanceof CanvasGlyphSource, typeof inserted?.canvas]).toEqual([true, "function"]);
        const without2d = new World({platform: new MemoryPlatform()});
        insertHostGlyphSource(without2d, fakeScope(false));
        expect(without2d.resources.tryGet(HostGlyphSource)).toBeUndefined();
        expect(glyphCanvasFactoryIn({})).toBeUndefined();
        const headless = new World({platform: new MemoryPlatform()});
        insertHostGlyphSource(headless);
        expect(headless.resources.tryGet(HostGlyphSource)).toBeUndefined();
    });
});
