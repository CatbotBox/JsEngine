import {describe, expect, test} from "../../../engine/testing/harness";
import {Color} from "../../../engine/rendering/color";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {CellRenderSettings} from "../cellRenderSettings";
import {ScreenBuffer} from "../screenBuffer";
import {SpriteCellRasterizer} from "./spriteCellRasterizer";
import type {SpriteCellRasterizerConfig} from "./spriteCellRasterizer";

const WIDTH = 4, HEIGHT = 2;
const RED = Color.hex("#ff0000"), GREEN = Color.hex("#00ff00"), BLUE = Color.hex("#0000ff"), WHITE = Color.hex("#ffffff");
const NEAR = 5, FAR = 10;
const OPAQUE = 255;
const PLAIN: SpriteCellRasterizerConfig = {maxDepthFade: Number.POSITIVE_INFINITY, colorQuantMask: WHITE, backgroundColor: Color.hex("#000000"), halfBlock: true};
const AVERAGED = {halfBlock: false};

function solid(width: number, height: number, rgb: Color, alpha: number = OPAQUE): SpriteImage {
    const pixel = [(rgb >> 16) & OPAQUE, (rgb >> 8) & OPAQUE, rgb & OPAQUE, alpha];
    return SpriteImage.fromPixels(width, height, Uint8Array.from(Array.from({length: width * height}, () => pixel).flat()), 1);
}

type Blit = readonly [image: SpriteImage, x: number, halfRow: number, depth: number, tint?: Color];

function drawn(blits: readonly Blit[], config: Partial<SpriteCellRasterizerConfig> = {}, prepare: (buffer: ScreenBuffer) => void = () => undefined): ScreenBuffer {
    const buffer = new ScreenBuffer();
    buffer.beginFrame({screenSize: Object.assign(new ScreenSize(), {x: WIDTH, y: HEIGHT})}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
    prepare(buffer);
    const rasterizer = new SpriteCellRasterizer();
    rasterizer.beginFrame(buffer, WIDTH, HEIGHT, {...PLAIN, ...config});
    for (const [image, x, halfRow, depth, tint] of blits) rasterizer.blitSprite(image, x, halfRow, depth, tint);
    rasterizer.endFrame();
    return buffer;
}

describe("SpriteCellRasterizer", () => {
    test("an even half-row is a cell's top half, an odd one its bottom half, and two rows fill a cell", () => {
        const buffer = drawn([[solid(1, 1, RED), 1, 0, NEAR], [solid(1, 1, GREEN), 0, 3, NEAR], [solid(1, 2, BLUE), 2, 0, NEAR]]);
        expect([buffer.splitRgbAt(1, 0), buffer.splitRgbAt(0, 1), buffer.rgbAt(2, 0), buffer.rgbAt(0, 0)]).toEqual([[RED, undefined], [undefined, GREEN], BLUE, undefined]);
    });

    test("nearer depth wins per half, whichever is drawn first", () => {
        const [far, near, below]: readonly Blit[] = [[solid(1, 1, BLUE), 0, 0, FAR], [solid(1, 1, RED), 0, 0, NEAR], [solid(1, 1, GREEN), 0, 1, FAR]];
        for (const blits of [[far, near, below], [near, far, below]]) expect(drawn(blits).splitRgbAt(0, 0)).toEqual([RED, GREEN]);
    });

    test("tint, alpha over the background, depth fade and the quantisation mask set a pixel's colour, and a clear pixel draws nothing", () => {
        const topOf = (blit: Blit, config?: Partial<SpriteCellRasterizerConfig>) => drawn([blit], config).splitRgbAt(0, 0)?.[0];
        expect(topOf([solid(1, 1, WHITE), 0, 0, NEAR, Color.hex("#336699")])).toBe(Color.hex("#336699"));
        expect(topOf([solid(1, 1, RED, 127), 0, 0, NEAR], {backgroundColor: BLUE})).toBe(Color.hex("#7f0080"));
        expect(topOf([solid(1, 1, RED), 0, 0, NEAR], {maxDepthFade: FAR})).toBe(Color.hex("#800000"));
        expect(topOf([solid(1, 1, WHITE), 0, 0, NEAR], {colorQuantMask: 0xFCFCFC})).toBe(Color.hex("#fcfcfc"));
        expect(topOf([solid(1, 1, RED, 0), 0, 0, NEAR])).toBeUndefined();
    });

    test("blits clip against all four frame edges", () => {
        const buffer = drawn([[solid(3, 4, RED), -1, -2, NEAR], [solid(2, 2, BLUE), WIDTH - 1, HEIGHT * 2 - 1, NEAR]]);
        expect([buffer.rgbAt(0, 0), buffer.rgbAt(1, 0), buffer.rgbAt(2, 0), buffer.splitRgbAt(3, 1)]).toEqual([RED, RED, undefined, [undefined, BLUE]]);
    });

    test("without half blocks a cell is the average of its halves, an uncovered one counting as the background", () => {
        expect(drawn([[solid(1, 1, RED), 0, 0, NEAR], [solid(1, 1, BLUE), 0, 1, FAR]], AVERAGED).rgbAt(0, 0)).toBe(Color.hex("#7f007f"));
        expect(drawn([[solid(1, 1, RED), 0, 0, NEAR]], {...AVERAGED, backgroundColor: GREEN}).rgbAt(0, 0)).toBe(Color.hex("#7f7f00"));
    });

    test("sprites depth-composite against an RGB layer already in the buffer", () => {
        const depth = new Float32Array(WIDTH * HEIGHT).fill(Number.POSITIVE_INFINITY), color = new Int32Array(WIDTH * HEIGHT);
        depth[0] = 3;
        color[0] = GREEN;
        const buffer = drawn([[solid(2, 2, RED), 0, 0, NEAR]], {}, target => target.mergeRgbLayer(depth, color));
        expect([buffer.rgbAt(0, 0), buffer.rgbAt(1, 0)]).toEqual([GREEN, RED]);
    });
});
