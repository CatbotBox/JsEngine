import {describe, expect, test} from "../../engine/testing/harness";
import type {EntityManager} from "../../engine/core";
import {finerSpriteImage} from "../../engine/testing/finerSpriteImage";
import {scaled} from "../../engine/testing/uiTestRig";
import {Color} from "../../engine/rendering/color";
import {createClippedCross, crossImage, offsetBy, pictureOf} from "../../engine/testing/uiWidgetScenes";
import {boundsOf, rgbAt, tileMarksOf} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const WHITE = Color.hex("#ffffff");
const TOP_LEFT = offsetBy(2, 1);
const CROSS_LIT_PIXELS = 5;

function render(build: (entityManager: EntityManager) => void): PixelScene {
    const scene = new PixelScene();
    build(scene.entityManager);
    scene.settle();
    return scene;
}

describe("UiPixelPassSystem images", () => {
    test("a 3x3 cross covers squares of a unit width from its content box's top-left at every scale", () => {
        for (const [scale, unitPx] of [[1, 8], [1.5, 12]]) {
            const frame = render(em => em.createEntity("cross", [scaled(scale), pictureOf(crossImage()), TOP_LEFT])).frame();
            const left = 2 * unitPx, top = 2 * unitPx;
            expect(boundsOf(frame, WHITE)).toEqual({left, top, right: left + 3 * unitPx, bottom: top + 3 * unitPx, pixels: CROSS_LIT_PIXELS * unitPx * unitPx});
            expect([rgbAt(frame, left, top), rgbAt(frame, left + unitPx, top)]).toEqual([0, WHITE]);
        }
    });

    test("half opacity blends the tinted image half over the background, in tiles marked drawn", () => {
        const scene = render(em => em.createEntity("cross", [pictureOf(crossImage(), {tint: Color.hex("#00ffcc"), opacity: 0.5}), TOP_LEFT]));
        expect(boundsOf(scene.frame(), Color.hex("#008066"))).toEqual({left: 16, top: 16, right: 40, bottom: 40, pixels: CROSS_LIT_PIXELS * 64});
        expect(tileMarksOf(scene.framebuffer, Color.BLACK).unmarkedDrawnPixels).toBe(0);
    });

    test("an image with more pixels per unit covers the same pixels as the plain one", () => {
        const [plain, fine] = [crossImage(), finerSpriteImage(crossImage(), 4)].map(image => render(em => em.createEntity("cross", [pictureOf(image), TOP_LEFT])).frame());
        expect([...fine.rgba]).toEqual([...plain.rgba]);
    });

    test("a clipping parent cuts the image at its edges", () => {
        expect(boundsOf(render(em => createClippedCross(em, TOP_LEFT, 2, 1)).frame(), WHITE)).toEqual({left: 16, top: 16, right: 32, bottom: 32, pixels: 3 * 64});
    });
});
