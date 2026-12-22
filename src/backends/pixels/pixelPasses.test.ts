import {describe, expect, test} from "../../engine/testing/harness";
import {finerSpriteImage} from "../../engine/testing/finerSpriteImage";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {RootSystemGroup} from "../../engine/core/rootSystemGroup";
import type {Component} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {TextSprite} from "../../engine/rendering/textSprite";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {ASCII_PIXEL_FONT} from "../../engine/rendering/text/asciiPixelFont";
import {isGlyphColumnLit} from "../../engine/rendering/text/pixelFont";
import {CHANNEL_MAX} from "../../engine/rendering/packedRgb";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {PixelPresenterResource} from "./pixelPresenterResource";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "./pixelPacking";
import type {PixelFrame} from "./pixelFrame";
import {TextSpritePixelPassSystem} from "./textSpritePixelPassSystem";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {SpritePixelPassSystem} from "./2d/spritePixelPassSystem";

const SIZE = {widthPx: 64, heightPx: 48};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const BACKGROUND_RGB = 0x000000;
const GREEN_RGB = resolveTextColorRgb(TextColor.GREEN, BACKGROUND_RGB);
const WHITE_RGB = 0xFFFFFF;
const SPRITE_PIXEL_SIDE_PX = 8;
const FINE_PIXELS_PER_UNIT = 4;
const HALF_OPAQUE = 0.5;
const SETTLE_UPDATES = 2;
const RED_SHIFT = 16, GREEN_SHIFT = 8;

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function glyphAt(frame: PixelFrame, character: string, left: number, top: number, litRgb: number): boolean {
    const codePoint = character.codePointAt(0)!;
    for (let row = 0; row < UNIT_HEIGHT_PX; row++) {
        const bits = ASCII_PIXEL_FONT.glyphRowBits(codePoint, row);
        for (let column = 0; column < UNIT_WIDTH_PX; column++) {
            const lit = isGlyphColumnLit(bits, column);
            if ((rgbAt(frame, left + column, top + row) === litRgb) !== lit) return false;
        }
    }
    return true;
}

function greenText(text: string): TextSprite {
    const sprite = new TextSprite();
    sprite.foreground = TextColor.GREEN;
    sprite.image = [text];
    return sprite;
}

function render(entities: Component[][]): PixelFrame {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(new PixelPresenterResource(presenter));
    const root = world.getOrCreateSystem(RootSystemGroup);
    const em = world.entityManager;
    em.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
    world.resources.insert(new SpritePixelPassSettings());
    for (const components of entities) em.createEntity(undefined, components);
    world.getOrCreateSystem(TextSpritePixelPassSystem);
    world.getOrCreateSystem(SpritePixelPassSystem);
    for (let update = 0; update < SETTLE_UPDATES; update++) root.update();
    return presenter.lastFrame!;
}

describe("pixel passes", () => {
    test("a world text sprite is centred on its position, one glyph per 8x16 screen unit", () => {
        const frame = render([[greenText("AB"), new LocalToWorld(), new LocalPosition()]]);
        expect(glyphAt(frame, "A", 24, 16, GREEN_RGB)).toBe(true);
        expect(glyphAt(frame, "B", 32, 16, GREEN_RGB)).toBe(true);
    });

    test("an image with more pixels per unit covers the same pixels as the plain one", () => {
        const plain = SpriteImage.fromPattern(["wg", " w"], {w: WHITE_RGB, g: GREEN_RGB});
        const frameOf = (image: SpriteImage) => [...render([[new Sprite(image), new LocalToWorld(), new LocalPosition(1, 0, 0)]]).rgba];
        const frame = frameOf(plain);
        expect(frameOf(finerSpriteImage(plain, FINE_PIXELS_PER_UNIT))).toEqual(frame);
        expect(frame.some(channel => channel === CHANNEL_MAX)).toBe(true);
    });

    test("a translucent sprite shows what lies behind it whichever was made first", () => {
        const glass = Object.assign(new Sprite(SpriteImage.solid(2, 2, WHITE_RGB)), {opacity: HALF_OPAQUE});
        const near = [glass, new LocalToWorld(), new LocalPosition(0, 0, -1)];
        const far = [new Sprite(SpriteImage.solid(2, 2, GREEN_RGB)), new LocalToWorld(), new LocalPosition(0, 0, 0)];
        const frame = render([near, far]);
        expect([...frame.rgba]).toEqual([...render([far, near]).rgba]);
        const blended = rgbAt(frame, SIZE.widthPx / 2, SIZE.heightPx / 2);
        expect([blended === GREEN_RGB, blended === WHITE_RGB, blended > GREEN_RGB]).toEqual([false, false, true]);
    });

    test("a world sprite pixel is a square block half a screen unit tall, centred on its position", () => {
        const frame = render([[new Sprite(SpriteImage.solid(1, 1, WHITE_RGB)), new LocalToWorld(), new LocalPosition(2, 0, 0)]]);
        const left = 44, top = 20;
        expect([rgbAt(frame, left, top), rgbAt(frame, left + SPRITE_PIXEL_SIDE_PX - 1, top + SPRITE_PIXEL_SIDE_PX - 1)]).toEqual([WHITE_RGB, WHITE_RGB]);
        expect([rgbAt(frame, left - 1, top), rgbAt(frame, left, top + SPRITE_PIXEL_SIDE_PX)]).toEqual([BACKGROUND_RGB, BACKGROUND_RGB]);
    });
});

describe("PixelRenderSystemGroup background", () => {
    const ALPHA_BYTE = 3;

    function backgroundAlphaFor(overlaysScene: boolean | undefined): number {
        const presenter = Object.assign(new MemoryPixelPresenter(SIZE), overlaysScene === undefined ? {} : {overlaysScene});
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(new PixelPresenterResource(presenter));
        const root = world.getOrCreateSystem(RootSystemGroup);
        world.entityManager.createEntity("camera", [new Camera(), new LocalToWorld(), new LocalPosition()]);
        world.getOrCreateSystem(TextSpritePixelPassSystem);
        for (let update = 0; update < SETTLE_UPDATES; update++) root.update();
        return presenter.lastFrame!.rgba[ALPHA_BYTE];
    }

    test("is transparent for a presenter that overlays a scene drawn elsewhere, opaque otherwise", () => {
        expect(backgroundAlphaFor(true)).toBe(TRANSPARENT_ALPHA);
        expect(backgroundAlphaFor(false)).toBe(OPAQUE_ALPHA);
        expect(backgroundAlphaFor(undefined)).toBe(OPAQUE_ALPHA);
    });
});
