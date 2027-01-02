import {describe, expect, test} from "../../engine/testing/harness";
import {finerSpriteImage} from "../../engine/testing/finerSpriteImage";
import type {Component} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteFoot} from "../../engine/rendering/2d/spriteFoot";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RenderTargetContent} from "../../engine/rendering/renderCameraOverride";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {TextSprite} from "../../engine/rendering/textSprite";
import {LocalPosition, LocalToWorld} from "../../engine/translation";
import {labelled} from "../../engine/testing/uiTestRig";
import type {PixelFrame} from "./pixelFrame";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "./pixelPacking";
import {boundsOf, rgbAt, showsFontGlyph} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";
import {PIXELS_WORLD_TEXT_PASSES} from "./textSpritePixelPassSystem";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";
import {SpritePixelPassSettings} from "./2d/spritePixelPassSettings";
import {PIXELS_SPRITE_PASSES} from "./2d/spritePixelPassSystem";

const SIZE = {widthPx: 64, heightPx: 48};
const GREEN = resolveTextColorRgb(TextColor.GREEN, Color.BLACK);
const WHITE = Color.hex("#ffffff");

function render(entities: readonly Component[][], content: RenderTargetContent = {}): PixelFrame {
    const scene = new PixelScene({size: SIZE, passes: [...PIXELS_WORLD_TEXT_PASSES, ...PIXELS_SPRITE_PASSES, ...PIXELS_UI_PASSES]}), {resources} = scene.world;
    resources.insert(new SpritePixelPassSettings());
    resources.insert(Object.assign(new RenderCameraOverride(scene.camera), content));
    for (const components of entities) scene.entityManager.createEntity(undefined, components);
    return scene.settle();
}

function placed(drawn: Component, x: number = 0, y: number = 0, z: number = 0): Component[] {
    return [drawn, new LocalToWorld(), new LocalPosition(x, y, z)];
}

function greenText(text: string): TextSprite {
    return Object.assign(new TextSprite(), {foreground: TextColor.GREEN, image: [text]});
}

describe("the pixels world passes", () => {
    test("a world text sprite is centred on its position, one glyph per 8x16 screen unit", () => {
        const frame = render([placed(greenText("AB"))]);
        expect([showsFontGlyph(frame, "A", 3, 1, GREEN, Color.BLACK), showsFontGlyph(frame, "B", 4, 1, GREEN, Color.BLACK)]).toEqual([true, true]);
    });

    test("of two sprites with feet at the same depth, the one whose foot is farther down is in front, whatever order they were made in", () => {
        const RED = Color.hex("#ff0000"), standing = (color: Color, y: number, belowUnits: number, z = 0): Component[] => [...placed(new Sprite(SpriteImage.solid(1, 1, color)), 0, y, z), Object.assign(new SpriteFoot(), {belowUnits})];
        const inFront = (entities: readonly Component[][]): Color | undefined => rgbAt(render(entities), SIZE.widthPx / 2, SIZE.heightPx / 2);
        expect([inFront([standing(RED, 0, 1), standing(WHITE, 0, 0)]), inFront([standing(WHITE, 0, 0), standing(RED, 0, 1)])]).toEqual([RED, RED]);
        expect(inFront([standing(WHITE, 0, 0, -1), standing(RED, 0, 1)])).toBe(WHITE);
    });

    test("a world sprite pixel is a square block half a screen unit tall, centred on its position", () => {
        expect(boundsOf(render([placed(new Sprite(SpriteImage.solid(1, 1, WHITE)), 2)]), WHITE)).toEqual({left: 44, top: 20, right: 52, bottom: 28, pixels: 64});
    });

    test("an image with more pixels per unit covers the same pixels as the plain one", () => {
        const plain = SpriteImage.fromPattern(["wg", " w"], {w: WHITE, g: GREEN});
        const [frame, fine] = [plain, finerSpriteImage(plain, 4)].map(image => render([placed(new Sprite(image), 1)]));
        expect([...fine.rgba]).toEqual([...frame.rgba]);
        expect(boundsOf(frame, WHITE).pixels).toBeGreaterThan(0);
    });

    test("a translucent sprite shows what lies behind it whichever was made first", () => {
        const glass = Object.assign(new Sprite(SpriteImage.solid(2, 2, WHITE)), {opacity: 0.5}), wall = new Sprite(SpriteImage.solid(2, 2, GREEN));
        const [nearFirst, farFirst] = [[placed(glass, 0, 0, -1), placed(wall)], [placed(wall), placed(glass, 0, 0, -1)]].map(entities => render(entities));
        expect([...nearFirst.rgba]).toEqual([...farFirst.rgba]);
        const blended = rgbAt(nearFirst, SIZE.widthPx / 2, SIZE.heightPx / 2);
        expect([blended === GREEN, blended === WHITE, blended > GREEN]).toEqual([false, false, true]);
    });

    test("a view without the world or without the UI leaves out just that", () => {
        const entities = () => [placed(new Sprite(SpriteImage.solid(1, 1, WHITE))), placed(greenText("A"), 3), [Object.assign(labelled("u"), {foreground: TextColor.BLUE})]];
        const drawnIn = (content: RenderTargetContent) => {
            const frame = render(entities(), content);
            return [WHITE, GREEN, resolveTextColorRgb(TextColor.BLUE, Color.BLACK)].map(rgb => boundsOf(frame, rgb).pixels > 0);
        };
        expect([drawnIn({}), drawnIn({worldEnabled: false}), drawnIn({uiEnabled: false})]).toEqual([[true, true, true], [false, false, true], [true, true, false]]);
    });

    test("the background is transparent for a presenter that overlays a scene drawn elsewhere, opaque otherwise", () => {
        const alphaFor = (overlaysScene?: boolean) => new PixelScene({size: SIZE, overlaysScene}).settle().rgba[3];
        expect([alphaFor(true), alphaFor(false)]).toEqual([TRANSPARENT_ALPHA, OPAQUE_ALPHA]);
    });
});
