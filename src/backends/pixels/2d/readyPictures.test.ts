import {describe, expect, test} from "../../../engine/testing/harness";
import {Random} from "../../../engine/math";
import {Color} from "../../../engine/rendering/color";
import {PixelFramebuffer} from "../pixelFramebuffer";
import type {ReadyPicture, SpritePixelSource} from "./readyPicture";
import {ReadyPictures} from "./readyPictures";
import {SpritePixelRasterizer} from "./spritePixelRasterizer";
import type {SpritePixelClip} from "./spritePixelRasterizer";

const SIZE = {widthPx: 97, heightPx: 61};
const NO_FADE = {maxDepthFade: Number.POSITIVE_INFINITY};
const SEEDS = 40;
const FRAMES = 6;
const DRAWS = 25;
const CHANNEL_VALUES = 256;
const RGB_VALUES = 0x1000000;
const WHITE = Color.hex("#ffffff");
const WIDE = 100;
const MEGABYTE = 1024 * 1024;

interface Draw {
    readonly image: SpritePixelSource;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly depth: number;
    readonly tint: Color;
    readonly opacity: number;
    readonly clip: SpritePixelClip | undefined;
}

function whole(random: Random, from: number, to: number): number {
    return Math.floor(random.between(from, to));
}

function randomImage(random: Random): SpritePixelSource {
    const sizeX = whole(random, 1, 14), sizeY = whole(random, 1, 14), alphas = [0, 255, 255, whole(random, 1, 255)];
    const rgba = Uint8Array.from({length: sizeX * sizeY * 4}, (_, i) => i % 4 === 3 ? alphas[whole(random, 0, alphas.length)] : whole(random, 0, CHANNEL_VALUES));
    return {sizeX, sizeY, rgba};
}

function randomDraw(random: Random, images: readonly SpritePixelSource[]): Draw {
    const x = whole(random, -30, SIZE.widthPx), y = whole(random, -30, SIZE.heightPx), clips = random.next() < 0.3;
    return {
        image: images[whole(random, 0, images.length)], x, y, width: whole(random, 1, 90), height: whole(random, 1, 60), depth: whole(random, -3, 4),
        tint: random.next() < 0.5 ? WHITE : Color.packedRgb(whole(random, 0, RGB_VALUES)), opacity: random.next() < 0.6 ? 1 : random.between(0, 1.2),
        clip: clips ? {left: x + 2, top: y + 1, right: x + 20, bottom: y + 15} : undefined,
    };
}

function drawAll(framebuffer: PixelFramebuffer, draws: readonly Draw[], pictures: ReadyPictures | undefined, backgroundAlpha: number): void {
    const rasterizer = new SpritePixelRasterizer();
    framebuffer.beginFrame(SIZE, Color.hex("#204060"), 1, backgroundAlpha);
    rasterizer.beginFrame(framebuffer, NO_FADE, pictures);
    for (const {image, x, y, width, height, depth, tint, opacity, clip} of draws) rasterizer.blitSprite(image, x, y, width, height, depth, tint, opacity, clip);
}

function solidImage(sizeX: number, sizeY: number): SpritePixelSource {
    return {sizeX, sizeY, rgba: new Uint8Array(sizeX * sizeY * 4).fill(255)};
}

function drawFrame(pictures: ReadyPictures, frame: number, image: SpritePixelSource, widthPx: number, tint: Color = WHITE): void {
    pictures.beginFrame(frame);
    pictures.pictureOrUndefined(image, widthPx, tint);
}

describe("ReadyPictures", () => {
    test("sprites look the same drawn from ready pictures: any size, tint, opacity, clip, alpha, depth order and background", () => {
        for (let seed = 1; seed <= SEEDS; seed++) {
            const random = new Random(seed), images = Array.from({length: 5}, () => randomImage(random)), draws = Array.from({length: DRAWS}, () => randomDraw(random, images));
            if (seed % 2 === 0) draws.sort((a, b) => b.depth - a.depth);
            const pictures = new ReadyPictures(), ready = new PixelFramebuffer(), plain = new PixelFramebuffer(), backgroundAlpha = seed % 3 === 0 ? 0 : 255;
            drawAll(plain, draws, undefined, backgroundAlpha);
            for (let frame = 1; frame <= FRAMES; frame++) {
                pictures.beginFrame(frame);
                drawAll(ready, draws, pictures, backgroundAlpha);
                expect([seed, frame, ready.pixels, ready.depth]).toEqual([seed, frame, plain.pixels, plain.depth]);
            }
            expect(pictures.bytes > 0).toBe(true);
        }
    });

    test("a size is kept from its third frame on, and one that changes every frame never is", () => {
        const pictures = new ReadyPictures(), steady = solidImage(4, 4), growing = solidImage(4, 4);
        for (let frame = 1; frame <= 2; frame++) drawFrame(pictures, frame, steady, WIDE);
        expect(pictures.bytes).toBe(0);
        drawFrame(pictures, 3, steady, WIDE);
        const kept = pictures.bytes;
        expect(kept > 0).toBe(true);
        for (let frame = 4; frame < 200; frame++) drawFrame(pictures, frame, growing, frame);
        expect(pictures.bytes).toBe(kept);
    });

    test("drawing a picture many times in one frame counts as one frame", () => {
        const pictures = new ReadyPictures(), image = solidImage(4, 4);
        for (let draw = 0; draw < 10; draw++) drawFrame(pictures, 1, image, WIDE);
        expect(pictures.bytes).toBe(0);
    });

    describe("at its limit", () => {
        const FITTING = 11;

        function limited(): {readonly images: readonly SpritePixelSource[], readonly draw: (frames: number, shown: readonly SpritePixelSource[]) => (ReadyPicture | undefined)[]} {
            const pictures = new ReadyPictures(MEGABYTE), images = Array.from({length: 2 * FITTING}, () => solidImage(4, 200));
            let frame = 0;
            const draw = (frames: number, shown: readonly SpritePixelSource[]): (ReadyPicture | undefined)[] => {
                let drawn: (ReadyPicture | undefined)[] = [];
                for (const last = frame + frames; frame < last;) {
                    pictures.beginFrame(++frame);
                    drawn = shown.map(image => pictures.pictureOrUndefined(image, WIDE, WHITE));
                    expect(pictures.bytes <= MEGABYTE).toBe(true);
                }
                return drawn;
            };
            return {images, draw};
        }

        test("the picture unused for the longest time makes room for a new one", () => {
            const {images, draw} = limited(), fitting = images.slice(0, FITTING), added = images[FITTING];
            for (const image of fitting) draw(3, [image]);
            draw(1, [fitting[0]]);
            draw(3, [added]);
            const ready = draw(1, [...fitting, added]).map(picture => picture !== undefined);
            expect(ready.indexOf(false)).toBe(1);
            expect(ready.lastIndexOf(false)).toBe(1);
        });

        test("pictures drawn in this frame or the last one stay, and the others are drawn without", () => {
            const {images, draw} = limited(), first = draw(12, images);
            expect(first.filter(picture => picture !== undefined).length).toBe(FITTING);
            expect(draw(6, images).every((picture, i) => picture === first[i])).toBe(true);
        });
    });

    test("pictures nobody draws any more are dropped", () => {
        const pictures = new ReadyPictures(), image = solidImage(4, 4);
        for (let frame = 1; frame <= 5; frame++) drawFrame(pictures, frame, image, WIDE);
        for (let frame = 6; frame <= 700; frame++) pictures.beginFrame(frame);
        expect(pictures.bytes).toBe(0);
    });
});
