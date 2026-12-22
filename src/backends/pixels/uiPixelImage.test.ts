import {describe, expect, test} from "../../engine/testing/harness";
import {finerSpriteImage} from "../../engine/testing/finerSpriteImage";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {Entity, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {UiImage} from "../../engine/ui/node/uiImage";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiScale} from "../../engine/ui/node/uiScale";
import {UiSize} from "../../engine/ui/node/uiSize";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {DRAWN_TILE_SIZE_PX} from "./pixelDrawnTiles";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./pixelsUiPasses";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";

const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const WHITE_RGB = 0xFFFFFF;
const TINT_RGB = 0x00FFCC;
const HALF_OPAQUE_TINT_RGB = 0x008066;
const IMAGE_X = 2;
const IMAGE_Y = 1;
const UNSCALED = 1;
const SCALED = 1.5;
const TRANSPARENT = 0;
const HALF_OPAQUE = 0.5;
const DRAWN = 1;
const CROSS_SIDE = 3;
const CROSS_LIT_SPRITE_PIXELS = 5;
const CLIPPED_LIT_SPRITE_PIXELS = 3;
const FINE_PIXELS_PER_UNIT = 4;
const CLIP_WIDTH = 2;
const CLIP_HEIGHT = 1;
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const SPRITE_PIXEL_PX = 8;
const SPRITE_PIXEL_AREA_PX = SPRITE_PIXEL_PX * SPRITE_PIXEL_PX;

interface PixelBounds {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly pixels: number;
}

interface ScaleCase {
    readonly scale: number;
    readonly unitWidthPx: number;
    readonly unitHeightPx: number;
    readonly spritePixelPx: number;
}

const SCALES: readonly ScaleCase[] = [
    {scale: UNSCALED, unitWidthPx: UNIT_WIDTH_PX, unitHeightPx: UNIT_HEIGHT_PX, spritePixelPx: SPRITE_PIXEL_PX},
    {scale: SCALED, unitWidthPx: 12, unitHeightPx: 24, spritePixelPx: 12},
];

interface Rendered {
    readonly frame: PixelFrame;
    readonly world: World;
}

function cross(): SpriteImage {
    return SpriteImage.fromPattern([" # ", "###", " # "], {"#": WHITE_RGB});
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function boundsOf(frame: PixelFrame, rgb: number): PixelBounds {
    let left = frame.widthPx, top = frame.heightPx, right = 0, bottom = 0, pixels = 0;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) {
            if (rgbAt(frame, x, y) !== rgb) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = Math.max(bottom, y + 1);
            pixels++;
        }
    }
    return {left, top, right, bottom, pixels};
}

function uiImage(image: SpriteImage, tint: number = WHITE_RGB, opacity: number = 1): UiImage {
    const component = new UiImage();
    component.image = image;
    component.tint = tint;
    component.opacity = opacity;
    return component;
}

function uiScale(scale: number): UiScale {
    return Object.assign(new UiScale(), {scale});
}

function offset(x: number, y: number): UiOffset {
    return Object.assign(new UiOffset(), {x, y});
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function render(build: (entityManager: EntityManager) => void): Rendered {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    world.entityManager.createEntity("camera", [new Camera()]);
    world.resources.insert(new SpritePixelPassSettings());
    build(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, world};
}

function renderUiCross(scale: number, tint: number = WHITE_RGB, opacity: number = 1): Rendered {
    return render(em => {
        em.createEntity("cross", [uiScale(scale), uiImage(cross(), tint, opacity), offset(IMAGE_X, IMAGE_Y)]);
    });
}

describe("UiPixelPassSystem images", () => {
    for (const {scale, unitWidthPx, unitHeightPx, spritePixelPx} of SCALES) {
        test(`at scale ${scale} a 3x3 cross covers ${spritePixelPx}px squares from its content box's top-left`, () => {
            const {frame} = renderUiCross(scale);
            const left = IMAGE_X * unitWidthPx, top = IMAGE_Y * unitHeightPx, side = CROSS_SIDE * spritePixelPx;
            expect(boundsOf(frame, WHITE_RGB)).toEqual({left, top, right: left + side, bottom: top + side, pixels: CROSS_LIT_SPRITE_PIXELS * spritePixelPx * spritePixelPx});
            expect(rgbAt(frame, left, top)).not.toBe(WHITE_RGB);
            expect(rgbAt(frame, left + spritePixelPx, top)).toBe(WHITE_RGB);
        });
    }

    test("tint multiplies the sprite's colour and the drawn pixels lie in tiles marked drawn", () => {
        const {frame, world} = renderUiCross(UNSCALED, TINT_RGB);
        expect(boundsOf(frame, TINT_RGB).pixels).toBe(CROSS_LIT_SPRITE_PIXELS * SPRITE_PIXEL_AREA_PX);
        const tiles = world.resources.get(PixelFramebuffer).drawnTiles;
        const lit = boundsOf(frame, TINT_RGB);
        for (let y = lit.top; y < lit.bottom; y += DRAWN_TILE_SIZE_PX) {
            for (let x = lit.left; x < lit.right; x += DRAWN_TILE_SIZE_PX) {
                expect(tiles.drawn[Math.floor(y / DRAWN_TILE_SIZE_PX) * tiles.columns + Math.floor(x / DRAWN_TILE_SIZE_PX)]).toBe(DRAWN);
            }
        }
    });

    test("an image with more pixels per unit takes the same room and covers the same pixels as the plain one", () => {
        const fine = render(em => {
            em.createEntity("cross", [uiScale(UNSCALED), uiImage(finerSpriteImage(cross(), FINE_PIXELS_PER_UNIT)), offset(IMAGE_X, IMAGE_Y)]);
        });
        expect([...fine.frame.rgba]).toEqual([...renderUiCross(UNSCALED).frame.rgba]);
    });

    test("opacity 0 draws nothing", () => {
        expect(boundsOf(renderUiCross(UNSCALED, WHITE_RGB, TRANSPARENT).frame, WHITE_RGB).pixels).toBe(0);
    });

    test("a clipping parent cuts the image at its edges", () => {
        const {frame} = render(em => {
            const layout = new UiLayout();
            layout.clip = true;
            layout.align = "start";
            const size = new UiSize();
            size.widthMode = "fixed";
            size.width = CLIP_WIDTH;
            size.heightMode = "fixed";
            size.height = CLIP_HEIGHT;
            const clipper = em.createEntity("clipper", [uiScale(UNSCALED), layout, size, offset(IMAGE_X, IMAGE_Y)]);
            attach(em, clipper, [em.createEntity("cross", [uiImage(cross())])]);
        });
        const left = IMAGE_X * UNIT_WIDTH_PX, top = IMAGE_Y * UNIT_HEIGHT_PX;
        expect(boundsOf(frame, WHITE_RGB)).toEqual({
            left, top, right: left + CLIP_WIDTH * UNIT_WIDTH_PX, bottom: top + CLIP_HEIGHT * UNIT_HEIGHT_PX, pixels: CLIPPED_LIT_SPRITE_PIXELS * SPRITE_PIXEL_AREA_PX,
        });
    });

    test("half opacity blends the tinted image half over the background", () => {
        const {frame} = renderUiCross(UNSCALED, TINT_RGB, HALF_OPAQUE);
        const left = IMAGE_X * UNIT_WIDTH_PX, top = IMAGE_Y * UNIT_HEIGHT_PX, side = CROSS_SIDE * SPRITE_PIXEL_PX;
        expect(boundsOf(frame, HALF_OPAQUE_TINT_RGB)).toEqual({left, top, right: left + side, bottom: top + side, pixels: CROSS_LIT_SPRITE_PIXELS * SPRITE_PIXEL_AREA_PX});
    });
});
