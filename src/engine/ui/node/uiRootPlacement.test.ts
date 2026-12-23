import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, labelled, rectOf, scaled} from "../../testing/uiTestRig";
import type {Component, Entity, EntityManager, World} from "../../core";
import type {UiSizeMode} from "../layout/flexStyle";
import {UiLayout} from "./uiLayout";
import {UiLayoutSystem} from "./uiLayoutSystem";
import {UiOffset} from "./uiOffset";
import {UiRect} from "./uiRect";
import {UiSize} from "./uiSize";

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

function anchored(anchorX: number, anchorY: number, x: number = 0, y: number = 0): UiOffset {
    return Object.assign(new UiOffset(), {anchorX, anchorY, x, y});
}

function sized(widthMode: UiSizeMode, heightMode: UiSizeMode, width: number = PANEL_WIDTH, height: number = PANEL_HEIGHT): UiSize {
    return Object.assign(new UiSize(), {widthMode, heightMode, width, height});
}

describe("UI root placement on the screen", () => {
    let world: World;
    let entityManager: EntityManager;

    function rect(entity: Entity): readonly number[] {
        return rectOf(entityManager, entity);
    }

    function clip(entity: Entity): readonly number[] {
        const {clipLeft, clipTop, clipRight, clipBottom} = componentOf(entityManager, entity, UiRect);
        return [clipLeft, clipTop, clipRight, clipBottom];
    }

    function root(components: readonly Component[]): Entity {
        const entity = entityManager.createEntity("root", components);
        world.step();
        return entity;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiLayoutSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("a root with UiOffset is sized to its text and sits at its anchor on the screen", () => {
        const corners: readonly [number, number][] = [[START, START], [END, START], [START, END], [END, END], [CENTER, CENTER]];
        const placed = corners.map(([anchorX, anchorY]) => rect(root([labelled(LABEL), anchored(anchorX, anchorY)])));
        const freeX = SCREEN_WIDTH - LABEL.length, freeY = SCREEN_HEIGHT - LABEL_LINES;
        expect(placed).toEqual(corners.map(([anchorX, anchorY]) => [anchorX * freeX, anchorY * freeY, LABEL.length, LABEL_LINES]));
    });

    test("a root's UiOffset displacement and anchor work in units of its own scale", () => {
        const placed = root([labelled(LABEL), anchored(END, END, INWARD, INWARD), scaled(DOUBLE_SCALE)]);
        const screenWidth = SCREEN_WIDTH / DOUBLE_SCALE, screenHeight = SCREEN_HEIGHT / DOUBLE_SCALE;
        expect(rect(placed)).toEqual([screenWidth - LABEL.length + INWARD, screenHeight - LABEL_LINES + INWARD, LABEL.length, LABEL_LINES]);
    });

    test("a root's clip is its own rect within the screen", () => {
        const placed = root([labelled(LABEL), anchored(START, START, PAST_LEFT_EDGE)]);
        expect(rect(placed)[0]).toBe(PAST_LEFT_EDGE);
        expect(clip(placed)).toEqual([0, 0, PAST_LEFT_EDGE + LABEL.length, LABEL_LINES]);
    });

    test("a root with a fixed UiSize and no UiOffset sits at the top-left at that size", () => {
        const panel = root([new UiLayout(), sized("fixed", "fixed")]);
        expect(rect(panel)).toEqual([0, 0, PANEL_WIDTH, PANEL_HEIGHT]);
        expect(clip(panel)).toEqual([0, 0, PANEL_WIDTH, PANEL_HEIGHT]);
    });

    test("a root's UiSize fill takes the screen on that axis and fit hugs its text on the other", () => {
        const banner = root([labelled(LABEL), sized("fill", "fit")]);
        expect(rect(banner)).toEqual([0, 0, SCREEN_WIDTH, LABEL_LINES]);
        const offsetBanner = root([labelled(LABEL), sized("fit", "fill"), anchored(END, START)]);
        expect(rect(offsetBanner)).toEqual([SCREEN_WIDTH - LABEL.length, 0, LABEL.length, SCREEN_HEIGHT]);
    });

    test("adding UiOffset to a filling root moves it to its anchor and removing it fills the screen again", () => {
        const placed = root([labelled(LABEL)]);
        entityManager.addComponent(placed, anchored(END, END));
        world.step();
        expect(rect(placed)).toEqual([SCREEN_WIDTH - LABEL.length, SCREEN_HEIGHT - LABEL_LINES, LABEL.length, LABEL_LINES]);
        entityManager.removeComponent(placed, UiOffset);
        world.step();
        expect(rect(placed)).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
    });
});
