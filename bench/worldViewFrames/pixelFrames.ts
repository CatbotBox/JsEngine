import {WHITE_RGB} from "../../src/engine/rendering/packedRgb";
import {SpritePixelPassSettings} from "../../src/backends/pixels/2d/spritePixelPassSettings";
import {SpritePixelRasterizer} from "../../src/backends/pixels/2d/spritePixelRasterizer";
import {PixelFramebuffer} from "../../src/backends/pixels/pixelFramebuffer";
import {RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../src/backends/pixels/pixelFrame";
import type {FrameDraw, FrameSize} from "./phases";

const OPAQUE_PIXEL = 0xFF000000;
const OPAQUE_GREY_PIXEL = 0xFF808080;
const RGB_MASK = 0xFFFFFF;
const COLOR_STEP_PER_FRAME = 0x010307;
const BAND_ROWS = 16;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const PIXELS_PER_SCREEN_UNIT_Y = 16;
const EDITOR_CHROME_PX = 32;
const EDITOR_BACKGROUND_RGB = 0x202020;
const UI_DEPTH = -Infinity;
const FULL_OPACITY = 1;

export class PixelFrameSource {
    private readonly rgba: Uint8ClampedArray;
    private readonly pixels: Uint32Array;

    public constructor(private readonly size: FrameSize) {
        this.rgba = new Uint8ClampedArray(size.widthPx * size.heightPx * RGBA_BYTES_PER_PIXEL);
        this.pixels = new Uint32Array(this.rgba.buffer);
        this.pixels.fill(OPAQUE_GREY_PIXEL);
    }

    public next(frameIndex: number): PixelFrame {
        const {widthPx, heightPx} = this.size;
        const bandTop = (frameIndex * BAND_ROWS) % Math.max(1, heightPx - BAND_ROWS);
        const pixel = (OPAQUE_PIXEL | ((frameIndex * COLOR_STEP_PER_FRAME) & RGB_MASK)) >>> 0;
        this.pixels.fill(pixel, bandTop * widthPx, (bandTop + BAND_ROWS) * widthPx);
        return {widthPx, heightPx, rgba: this.rgba, pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y};
    }
}

export class PixelFrameTarget {
    private readonly framebuffer = new PixelFramebuffer();
    private readonly rasterizer = new SpritePixelRasterizer();

    public constructor(size: FrameSize, private readonly drawKind: FrameDraw) {
        const editorSize = {widthPx: size.widthPx + 2 * EDITOR_CHROME_PX, heightPx: size.heightPx + 2 * EDITOR_CHROME_PX};
        this.framebuffer.beginFrame(editorSize, EDITOR_BACKGROUND_RGB, PIXELS_PER_SCREEN_UNIT_X);
        this.rasterizer.beginFrame(this.framebuffer, new SpritePixelPassSettings().toRasterizerConfig());
    }

    public draw(frame: PixelFrame): void {
        if (this.drawKind === "uiImage") this.drawAsUiImage(frame);
        else this.copyRows(frame);
    }

    private drawAsUiImage(frame: PixelFrame): void {
        const image = {sizeX: frame.widthPx, sizeY: frame.heightPx, rgba: new Uint8Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.rgba.length)};
        const clip = {left: EDITOR_CHROME_PX, top: EDITOR_CHROME_PX, right: EDITOR_CHROME_PX + frame.widthPx, bottom: EDITOR_CHROME_PX + frame.heightPx};
        this.rasterizer.blitSprite(image, EDITOR_CHROME_PX, EDITOR_CHROME_PX, frame.widthPx, frame.heightPx, UI_DEPTH, WHITE_RGB, FULL_OPACITY, clip);
    }

    private copyRows(frame: PixelFrame): void {
        const framebuffer = this.framebuffer;
        const source = new Uint32Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.widthPx * frame.heightPx);
        const destination = framebuffer.pixels, depth = framebuffer.depth, stride = framebuffer.widthPx;
        for (let row = 0; row < frame.heightPx; row++) {
            const at = (EDITOR_CHROME_PX + row) * stride + EDITOR_CHROME_PX;
            destination.set(source.subarray(row * frame.widthPx, (row + 1) * frame.widthPx), at);
            depth.fill(UI_DEPTH, at, at + frame.widthPx);
        }
        framebuffer.markDrawn(EDITOR_CHROME_PX, EDITOR_CHROME_PX, EDITOR_CHROME_PX + frame.widthPx, EDITOR_CHROME_PX + frame.heightPx);
    }
}
