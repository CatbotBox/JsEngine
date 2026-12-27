import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, componentOf, createUiTestWorld, drawnCommandsOf, fixedSize, labelled, rectOf, spawnRoot} from "../../testing/uiTestRig";
import type {Entity, EntityManager, World} from "../../core";
import {Color} from "../../rendering/color";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {UiBox} from "./uiBox";
import {UI_DRAW_IMAGE, UI_DRAW_TEXT, UiDrawList} from "./uiDrawList";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiImage} from "./uiImage";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const CROSS_RGB = Color.hex("#ffffff");
const TINT_RGB = Color.hex("#00ffcc");
const HALF_OPAQUE = 0.5;
const CROSS_SIDE = 3;
const WIDE_SIDE = 6;
const OUT_OF_RANGE_RGB = 0x1FFFFFF as Color;
const FRAMED_WIDTH = 4;
const FRAMED_HEIGHT = 3;

function cross(): SpriteImage {
    return SpriteImage.fromPattern([" # ", "###", " # "], {"#": CROSS_RGB});
}

function imagesOf(list: UiDrawList) {
    return drawnCommandsOf(list).flatMap(({kind, x, y, width, height, clip}, command) =>
        kind === UI_DRAW_IMAGE ? [{x, y, width, height, clip, image: list.images[command], tint: list.tints[command], opacity: list.opacities[command]}] : []);
}

function imageOf(image: SpriteImage | undefined, tint: Color = CROSS_RGB, opacity: number = 1): UiImage {
    return Object.assign(new UiImage(), {image, tint, opacity});
}

describe("UiImage", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;

    function list(): UiDrawList {
        world.step();
        return world.resources.get(UiDrawList);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        root = spawnRoot(entityManager, []);
    });

    test("changing the image lays the tree out again, and changing tint or opacity draws it again", () => {
        const icon = entityManager.createEntity("icon", [imageOf(cross())]);
        attachChildren(entityManager, root, [icon]);
        const drawList = list();
        componentOf(entityManager, icon, UiImage).image = SpriteImage.solid(WIDE_SIDE, WIDE_SIDE, CROSS_RGB);
        world.step();
        expect(rectOf(entityManager, icon)).toEqual([0, 0, WIDE_SIDE, WIDE_SIDE / 2]);
        const built = drawList.version;
        componentOf(entityManager, icon, UiImage).tint = TINT_RGB;
        world.step();
        expect(drawList.version).toBe(built + 1);
        componentOf(entityManager, icon, UiImage).opacity = HALF_OPAQUE;
        world.step();
        expect(imagesOf(drawList).map(drawn => [drawn.tint, drawn.opacity])).toEqual([[TINT_RGB, HALF_OPAQUE]]);
    });

    test("an image draws at its content box's top-left at natural size, clipped to its clip and content box, before its text", () => {
        const sprite = cross();
        const icon = entityManager.createEntity("icon", [imageOf(sprite, TINT_RGB, HALF_OPAQUE), Object.assign(new UiBox(), {border: "single"}), fixedSize(FRAMED_WIDTH, FRAMED_HEIGHT), labelled("x")]);
        attachChildren(entityManager, root, [icon]);
        const drawList = list();
        expect(imagesOf(drawList)).toEqual([{x: 1, y: 1, width: CROSS_SIDE, height: CROSS_SIDE / 2, clip: [1, 1, 3, 2], image: sprite, tint: TINT_RGB, opacity: HALF_OPAQUE}]);
        const kinds = Array.from(drawList.kinds.subarray(0, drawList.count));
        expect(kinds.indexOf(UI_DRAW_IMAGE)).toBeLessThan(kinds.indexOf(UI_DRAW_TEXT));
    });

    test("a stretched image fills its content box instead of drawing at natural size", () => {
        const sprite = cross();
        const icon = entityManager.createEntity("icon", [Object.assign(imageOf(sprite), {fit: "stretch"}), fixedSize(WIDE_SIDE, FRAMED_HEIGHT)]);
        attachChildren(entityManager, root, [icon]);
        expect(imagesOf(list()).map(drawn => [drawn.x, drawn.y, drawn.width, drawn.height, drawn.image])).toEqual([[0, 0, WIDE_SIDE, FRAMED_HEIGHT, sprite]]);
    });

    test("a UiImage without an image draws nothing and takes no space", () => {
        const icon = entityManager.createEntity("icon", [imageOf(undefined)]);
        attachChildren(entityManager, root, [icon]);
        expect(list().count).toBe(0);
        expect(rectOf(entityManager, icon)).toEqual([0, 0, 0, 0]);
    });

    test("tint keeps only the packed RGB bits, like Sprite.tint", () => {
        expect(imageOf(cross(), OUT_OF_RANGE_RGB).tint).toBe(CROSS_RGB);
    });
});
