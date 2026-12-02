import {createHash} from "crypto";
import {SpriteImage} from "../src/engine/rendering/2d/spriteImage";
import {PixelFramebuffer} from "../src/backends/pixels/pixelFramebuffer";
import {SpritePixelRasterizer, spritePixelsToPx} from "../src/backends/pixels/2d/spritePixelRasterizer";
import type {SpritePixelRasterizerConfig, SpritePixelSource} from "../src/backends/pixels/2d/spritePixelRasterizer";
import {formatMs, median} from "./_harness";

const FRAMEBUFFER_SIZE = {widthPx: 1280, heightPx: 720};
const BACKGROUND_RGB = 0x101018;
const PX_PER_SPRITE_PIXEL = 8;
const SPRITE_COUNTS = [1000, 10000, 50000];
const SAMPLES = 15;
const WARMUP_FRAMES = 20;
const RANDOM_SEED = 20261202;
const UINT32_RANGE = 4294967296;
const MULBERRY_INCREMENT = 0x6D2B79F5;
const MAX_DEPTH = 10;
const RGB_RANGE = 0x1000000;
const HALF_OPACITY = 0.5;
const TRANSLUCENT_EVERY = 10;
const PATTERN_EVERY = 4;
const HASH_PREVIEW_CHARS = 12;
const DEPTH_FADE: SpritePixelRasterizerConfig = {maxDepthFade: 40};

const SOLID = SpriteImage.solid(1, 1, 0xFFFFFF);
const PATTERN = SpriteImage.fromPattern(["rgr", "g.g", "rgr"], {r: 0xFF4040, g: 0x40FF40});

interface SpriteDraw {
    readonly image: SpritePixelSource;
    readonly xPx: number;
    readonly yPx: number;
    readonly depth: number;
    readonly tint: number;
    readonly opacity: number;
}

function mulberry32(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state + MULBERRY_INCREMENT) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / UINT32_RANGE;
    };
}

function spriteDraws(count: number): SpriteDraw[] {
    const random = mulberry32(RANDOM_SEED);
    return Array.from({length: count}, (_, i) => ({
        image: i % PATTERN_EVERY === 0 ? PATTERN : SOLID,
        xPx: Math.floor(random() * FRAMEBUFFER_SIZE.widthPx) - PX_PER_SPRITE_PIXEL,
        yPx: Math.floor(random() * FRAMEBUFFER_SIZE.heightPx) - PX_PER_SPRITE_PIXEL,
        depth: random() * MAX_DEPTH,
        tint: Math.floor(random() * RGB_RANGE),
        opacity: i % TRANSLUCENT_EVERY === 0 ? HALF_OPACITY : 1,
    }));
}

function drawFrame(framebuffer: PixelFramebuffer, rasterizer: SpritePixelRasterizer, draws: readonly SpriteDraw[]): void {
    framebuffer.beginFrame(FRAMEBUFFER_SIZE, BACKGROUND_RGB, PX_PER_SPRITE_PIXEL);
    rasterizer.beginFrame(framebuffer, DEPTH_FADE);
    for (const draw of draws) {
        const image = draw.image;
        rasterizer.blitSprite(
            image, draw.xPx, draw.yPx,
            spritePixelsToPx(image.sizeX, PX_PER_SPRITE_PIXEL), spritePixelsToPx(image.sizeY, PX_PER_SPRITE_PIXEL),
            draw.depth, draw.tint, draw.opacity,
        );
    }
}

function frameHash(framebuffer: PixelFramebuffer): string {
    return createHash("sha256").update(framebuffer.pixels).update(new Uint8Array(framebuffer.depth.buffer)).digest("hex").slice(0, HASH_PREVIEW_CHARS);
}

function main(): void {
    console.log(`sprite pixel blit bench | ${FRAMEBUFFER_SIZE.widthPx}x${FRAMEBUFFER_SIZE.heightPx} | ${PX_PER_SPRITE_PIXEL} px per sprite pixel`);
    console.log(`1x1 solid + 3x3 pattern sprites, 1 in ${TRANSLUCENT_EVERY} translucent | median of ${SAMPLES} frames`);
    console.log("");
    console.log("sprites   frame ms   hash");
    for (const count of SPRITE_COUNTS) {
        const draws = spriteDraws(count);
        const framebuffer = new PixelFramebuffer();
        const rasterizer = new SpritePixelRasterizer();
        for (let i = 0; i < WARMUP_FRAMES; i++) drawFrame(framebuffer, rasterizer, draws);
        const samples: number[] = [];
        for (let i = 0; i < SAMPLES; i++) {
            const start = performance.now();
            drawFrame(framebuffer, rasterizer, draws);
            samples.push(performance.now() - start);
        }
        console.log(`${String(count).padStart(7)}  ${formatMs(median(samples))}   ${frameHash(framebuffer)}`);
    }
}

main();
