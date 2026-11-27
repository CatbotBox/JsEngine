import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {Entity, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {HudElement} from "../../engine/rendering/hudElement";
import {RenderBoundsOffset} from "../../engine/rendering/renderBoundsOffset";
import {ScreenAnchor} from "../../engine/rendering/screenAnchor";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {UiImage} from "../../engine/ui/uiImage";
import {UiLayout} from "../../engine/ui/uiLayout";
import {UiOffset} from "../../engine/ui/uiOffset";
import {UiScale} from "../../engine/ui/uiScale";
import {UiSize} from "../../engine/ui/uiSize";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {DRAWN_TILE_SIZE_PX} from "./pixelDrawnTiles";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./pixelsUiPasses";
import {PIXELS_HUD_SPRITE_PASSES} from "./2d/pixelsHudSpritePasses";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";

const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const WHITE_RGB = 0xFFFFFF;
const TINT_RGB = 0x00FFCC;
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
    installPixelsBackend(world, presenter, [...PIXELS_HUD_SPRITE_PASSES, ...PIXELS_UI_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    world.entityManager.createEntity("settings", [new SpritePixelPassSettings()]);
    build(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, world};
}

function renderUiCross(scale: number, tint: number = WHITE_RGB, opacity: number = 1): Rendered {
    return render(em => {
        em.createEntity("cross", [uiScale(scale), uiImage(cross(), tint, opacity), offset(IMAGE_X, IMAGE_Y)]);
    });
}

function renderHudCross(tint: number, opacity: number): PixelFrame {
    return render(em => {
        const sprite = new Sprite(cross(), tint);
        sprite.opacity = opacity;
        const anchor = new ScreenAnchor();
        anchor.anchorPosition = "top-left";
        em.createEntity("cross", [sprite, new HudElement(), anchor, Object.assign(new RenderBoundsOffset(), {x: IMAGE_X, y: IMAGE_Y})]);
    }).frame;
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

    test("at scale 1 a UiImage at the same top-left draws exactly the pixels the legacy HUD sprite pass draws", () => {
        const legacy = renderHudCross(WHITE_RGB, 1);
        expect(boundsOf(legacy, WHITE_RGB).pixels).toBe(CROSS_LIT_SPRITE_PIXELS * SPRITE_PIXEL_AREA_PX);
        expect(renderUiCross(UNSCALED).frame.rgba).toEqual(legacy.rgba);
        expect(renderUiCross(UNSCALED, TINT_RGB, HALF_OPAQUE).frame.rgba).toEqual(renderHudCross(TINT_RGB, HALF_OPAQUE).rgba);
    });
});
