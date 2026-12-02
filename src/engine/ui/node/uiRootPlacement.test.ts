import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import type {UiSizeMode} from "../layout/flexStyle";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiOffset} from "./uiOffset";
import {UiRect} from "./uiRect";
import {UiScale} from "./uiScale";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const DOUBLE_SCALE = 2;
const LABEL = "FPS 60";
const LABEL_LINES = 1;
const START = 0;
const CENTER = 0.5;
const END = 1;
const PANEL_WIDTH = 10;
const PANEL_HEIGHT = 3;
const PAST_LEFT_EDGE = -2;
const INWARD = -1;

interface PlacedRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

interface ClipRect {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

function label(): UiText {
    const component = new UiText();
    component.text = LABEL;
    return component;
}

function anchored(anchorX: number, anchorY: number, x: number = 0, y: number = 0): UiOffset {
    return Object.assign(new UiOffset(), {anchorX, anchorY, x, y});
}

function sized(widthMode: UiSizeMode, heightMode: UiSizeMode, width: number = PANEL_WIDTH, height: number = PANEL_HEIGHT): UiSize {
    return Object.assign(new UiSize(), {widthMode, heightMode, width, height});
}

describe("UI root placement on the screen", () => {
    let world: World;
    let entityManager: EntityManager;

    function rect(entity: Entity): PlacedRect {
        const placed = entityManager.getComponent<UiRect>(entity, UiRect)!;
        return {x: placed.x, y: placed.y, width: placed.width, height: placed.height};
    }

    function clip(entity: Entity): ClipRect {
        const placed = entityManager.getComponent<UiRect>(entity, UiRect)!;
        return {left: placed.clipLeft, top: placed.clipTop, right: placed.clipRight, bottom: placed.clipBottom};
    }

    function root(components: readonly Component[]): Entity {
        const entity = entityManager.createEntity("root", components);
        world.step();
        return entity;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiLayoutSystem);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a root with neither UiSize nor UiOffset fills the screen", () => {
        const filled = root([label()]);
        expect(rect(filled)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
        expect(clip(filled)).toEqual({left: 0, top: 0, right: SCREEN_WIDTH, bottom: SCREEN_HEIGHT});
    });

    test("a root with UiOffset is sized to its text and sits at its anchor on the screen", () => {
        const corners: readonly [number, number][] = [[START, START], [END, START], [START, END], [END, END], [CENTER, CENTER]];
        const placed = corners.map(([anchorX, anchorY]) => rect(root([label(), anchored(anchorX, anchorY)])));
        const freeX = SCREEN_WIDTH - LABEL.length, freeY = SCREEN_HEIGHT - LABEL_LINES;
        expect(placed).toEqual(corners.map(([anchorX, anchorY]) => ({x: anchorX * freeX, y: anchorY * freeY, width: LABEL.length, height: LABEL_LINES})));
    });

    test("a root's UiOffset displacement and anchor work in units of its own scale", () => {
        const placed = root([label(), anchored(END, END, INWARD, INWARD), Object.assign(new UiScale(), {scale: DOUBLE_SCALE})]);
        const screenWidth = SCREEN_WIDTH / DOUBLE_SCALE, screenHeight = SCREEN_HEIGHT / DOUBLE_SCALE;
        expect(rect(placed)).toEqual({x: screenWidth - LABEL.length + INWARD, y: screenHeight - LABEL_LINES + INWARD, width: LABEL.length, height: LABEL_LINES});
    });

    test("a root's clip is its own rect within the screen", () => {
        const placed = root([label(), anchored(START, START, PAST_LEFT_EDGE)]);
        expect(rect(placed).x).toBe(PAST_LEFT_EDGE);
        expect(clip(placed)).toEqual({left: 0, top: 0, right: PAST_LEFT_EDGE + LABEL.length, bottom: LABEL_LINES});
    });

    test("a root with a fixed UiSize and no UiOffset sits at the top-left at that size", () => {
        const panel = root([new UiLayout(), sized("fixed", "fixed")]);
        expect(rect(panel)).toEqual({x: 0, y: 0, width: PANEL_WIDTH, height: PANEL_HEIGHT});
        expect(clip(panel)).toEqual({left: 0, top: 0, right: PANEL_WIDTH, bottom: PANEL_HEIGHT});
    });

    test("a root's UiSize fill takes the screen on that axis and fit hugs its text on the other", () => {
        const banner = root([label(), sized("fill", "fit")]);
        expect(rect(banner)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: LABEL_LINES});
        const offsetBanner = root([label(), sized("fit", "fill"), anchored(END, START)]);
        expect(rect(offsetBanner)).toEqual({x: SCREEN_WIDTH - LABEL.length, y: 0, width: LABEL.length, height: SCREEN_HEIGHT});
    });

    test("adding UiOffset to a filling root moves it to its anchor and removing it fills the screen again", () => {
        const placed = root([label()]);
        entityManager.addComponent(placed, anchored(END, END));
        world.step();
        expect(rect(placed)).toEqual({x: SCREEN_WIDTH - LABEL.length, y: SCREEN_HEIGHT - LABEL_LINES, width: LABEL.length, height: LABEL_LINES});
        entityManager.removeComponent(placed, UiOffset);
        world.step();
        expect(rect(placed)).toEqual({x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
    });
});
