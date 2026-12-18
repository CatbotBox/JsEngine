import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "./uiBox";
import {UI_DRAW_CLIP_BOTTOM, UI_DRAW_CLIP_LEFT, UI_DRAW_CLIP_RIGHT, UI_DRAW_CLIP_TOP, UI_DRAW_FLOATS, UI_DRAW_HEIGHT, UI_DRAW_IMAGE, UI_DRAW_TEXT, UI_DRAW_WIDTH, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "./uiDrawList";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiImage} from "./uiImage";
import {UiLayout} from "./uiLayout";
import {UiRect} from "./uiRect";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const CROSS_RGB = 0xFFFFFF;
const TINT_RGB = 0x00FFCC;
const HALF_OPAQUE = 0.5;
const CROSS_SIDE = 3;
const WIDE_SIDE = 6;
const OUT_OF_RANGE_RGB = 0x1FFFFFF;
const FRAMED_WIDTH = 4;
const FRAMED_HEIGHT = 3;

interface DrawnImage {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly clip: readonly number[];
    readonly image: SpriteImage | undefined;
    readonly tint: number;
    readonly opacity: number;
}

function cross(): SpriteImage {
    return SpriteImage.fromPattern([" # ", "###", " # "], {"#": CROSS_RGB});
}

function imageOf(image: SpriteImage | undefined, tint: number = CROSS_RGB, opacity: number = 1): UiImage {
    const component = new UiImage();
    component.image = image;
    component.tint = tint;
    component.opacity = opacity;
    return component;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function imagesOf(list: UiDrawList): DrawnImage[] {
    const drawn: DrawnImage[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_IMAGE) continue;
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        drawn.push({
            x: geometry[base + UI_DRAW_X],
            y: geometry[base + UI_DRAW_Y],
            width: geometry[base + UI_DRAW_WIDTH],
            height: geometry[base + UI_DRAW_HEIGHT],
            clip: [geometry[base + UI_DRAW_CLIP_LEFT], geometry[base + UI_DRAW_CLIP_TOP], geometry[base + UI_DRAW_CLIP_RIGHT], geometry[base + UI_DRAW_CLIP_BOTTOM]],
            image: list.images[command],
            tint: list.tints[command],
            opacity: list.opacities[command],
        });
    }
    return drawn;
}

describe("UiImage", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;

    function rectOf(entity: Entity): readonly number[] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x, rect.y, rect.width, rect.height];
    }

    function list(): UiDrawList {
        world.step();
        return world.resources.get(UiDrawList);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        root = entityManager.createEntity("root", [rootLayout]);
    });

    test("an image node fits one unit per sprite column and one unit per two sprite rows", () => {
        const icon = entityManager.createEntity("icon", [imageOf(cross())]);
        const label = entityManager.createEntity("label", [new UiText()]);
        attach(entityManager, root, [icon, label]);
        world.step();
        expect(rectOf(icon)).toEqual([0, 0, CROSS_SIDE, CROSS_SIDE / 2]);
        expect(rectOf(label)[1]).toBe(CROSS_SIDE / 2);
    });

    test("changing the image lays the tree out again, and changing tint or opacity draws it again", () => {
        const icon = entityManager.createEntity("icon", [imageOf(cross())]);
        attach(entityManager, root, [icon]);
        const drawList = list();
        component(entityManager, icon, UiImage).image = SpriteImage.solid(WIDE_SIDE, WIDE_SIDE, CROSS_RGB);
        world.step();
        expect(rectOf(icon)).toEqual([0, 0, WIDE_SIDE, WIDE_SIDE / 2]);
        const built = drawList.version;
        component(entityManager, icon, UiImage).tint = TINT_RGB;
        world.step();
        expect(drawList.version).toBe(built + 1);
        component(entityManager, icon, UiImage).opacity = HALF_OPAQUE;
        world.step();
        expect(imagesOf(drawList).map(drawn => [drawn.tint, drawn.opacity])).toEqual([[TINT_RGB, HALF_OPAQUE]]);
    });

    test("an image draws at its content box's top-left at natural size, clipped to its clip and content box, before its text", () => {
        const sprite = cross();
        const box = new UiBox();
        box.border = "single";
        const size = new UiSize();
        size.widthMode = "fixed";
        size.width = FRAMED_WIDTH;
        size.heightMode = "fixed";
        size.height = FRAMED_HEIGHT;
        const text = new UiText();
        text.text = "x";
        const icon = entityManager.createEntity("icon", [imageOf(sprite, TINT_RGB, HALF_OPAQUE), box, size, text]);
        attach(entityManager, root, [icon]);
        const drawList = list();
        expect(imagesOf(drawList)).toEqual([{x: 1, y: 1, width: CROSS_SIDE, height: CROSS_SIDE / 2, clip: [1, 1, 3, 2], image: sprite, tint: TINT_RGB, opacity: HALF_OPAQUE}]);
        const kinds = Array.from(drawList.kinds.subarray(0, drawList.count));
        expect(kinds.indexOf(UI_DRAW_IMAGE)).toBeLessThan(kinds.indexOf(UI_DRAW_TEXT));
    });

    test("a stretched image fills its content box instead of drawing at natural size", () => {
        const sprite = cross();
        const size = Object.assign(new UiSize(), {widthMode: "fixed", width: WIDE_SIDE, heightMode: "fixed", height: FRAMED_HEIGHT});
        const icon = entityManager.createEntity("icon", [Object.assign(imageOf(sprite), {fit: "stretch"}), size]);
        attach(entityManager, root, [icon]);
        expect(imagesOf(list()).map(drawn => [drawn.x, drawn.y, drawn.width, drawn.height, drawn.image])).toEqual([[0, 0, WIDE_SIDE, FRAMED_HEIGHT, sprite]]);
    });

    test("a UiImage without an image draws nothing and takes no space", () => {
        const icon = entityManager.createEntity("icon", [imageOf(undefined)]);
        attach(entityManager, root, [icon]);
        expect(list().count).toBe(0);
        expect(rectOf(icon)).toEqual([0, 0, 0, 0]);
    });

    test("tint keeps only the packed RGB bits, like Sprite.tint", () => {
        expect(imageOf(cross(), OUT_OF_RANGE_RGB).tint).toBe(CROSS_RGB);
    });
});
