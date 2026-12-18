import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "./uiBox";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "./uiDrawList";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiLayout} from "./uiLayout";
import {UiOffset} from "./uiOffset";
import {UiRect} from "./uiRect";
import {UiScale} from "./uiScale";
import {UiScaleSnapping} from "./uiScaleSnapping";
import type {UiScaleRule} from "./uiScaleSnapping";
import {UiSize} from "./uiSize";
import {UiText} from "./uiText";
import {UiTreeIndex} from "./uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const PANEL_WIDTH = 20;
const PANEL_HEIGHT = 8;
const HALF_SCALE = 0.5;
const QUARTER_SCALE = 0.25;
const CORNER_X = 30;
const CORNER_Y = 14;
const CORNER_WIDTH = 4;
const CORNER_HEIGHT = 2;
const DEVICE_UNITS_PER_SCREEN_UNIT = 9;
const ONE_CELL_PER_UNIT = 1;
const FOOT_TEXT = "foot";

const WHOLE_DEVICE_UNIT_RULE: UiScaleRule = {
    effectiveScale: requested => Math.round(requested * DEVICE_UNITS_PER_SCREEN_UNIT) / DEVICE_UNITS_PER_SCREEN_UNIT,
    deviceUnitsPerUiUnitX: scale => scale * DEVICE_UNITS_PER_SCREEN_UNIT,
    deviceUnitsPerUiUnitY: scale => scale * DEVICE_UNITS_PER_SCREEN_UNIT,
};

const CELL_RULE: UiScaleRule = {
    effectiveScale: () => ONE_CELL_PER_UNIT,
    deviceUnitsPerUiUnitX: scale => scale,
    deviceUnitsPerUiUnitY: scale => scale,
};

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function text(value: string): UiText {
    return Object.assign(new UiText(), {text: value});
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width, heightMode: "fixed", height});
}

function rectOf(rect: UiRect): readonly number[] {
    return [rect.x, rect.y, rect.width, rect.height];
}

describe("a UiScale below a UI root", () => {
    let world: World;
    let entityManager: EntityManager;
    const named = new Map<string, Entity>();

    function entity(name: string, components: readonly Component[]): Entity {
        const created = entityManager.createEntity(name, components);
        named.set(name, created);
        return created;
    }

    function rect(name: string): readonly number[] {
        return rectOf(entityManager.getComponent<UiRect>(named.get(name)!, UiRect)!);
    }

    function scaleOf(name: string): number {
        const index = world.resources.get(UiTreeIndex);
        return index.scaleOf(index.indexOf(named.get(name)!));
    }

    beforeEach(() => {
        named.clear();
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        Object.assign(entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        const root = entity("root", [Object.assign(new UiLayout(), {align: "start"})]);
        const panel = entity("panel", [fixedSize(PANEL_WIDTH, PANEL_HEIGHT), Object.assign(new UiScale(), {scale: HALF_SCALE}), Object.assign(new UiBox(), {background: TextColor.RED})]);
        const corner = entity("corner", [Object.assign(new UiOffset(), {x: CORNER_X, y: CORNER_Y}), fixedSize(CORNER_WIDTH, CORNER_HEIGHT), Object.assign(new UiBox(), {background: TextColor.BLUE})]);
        attach(entityManager, panel, [entity("inside", [text("inside")]), corner]);
        attach(entityManager, root, [entity("head", [text("head")]), panel, entity("foot", [text(FOOT_TEXT)])]);
    });

    test("keeps the node where its parent puts it and lays the node and its subtree out in units scaled by it", () => {
        world.step();
        expect([scaleOf("root"), scaleOf("panel"), scaleOf("inside"), scaleOf("corner"), scaleOf("foot")]).toEqual([1, HALF_SCALE, HALF_SCALE, HALF_SCALE, 1]);
        expect(rect("panel")).toEqual([0, 1 / HALF_SCALE, PANEL_WIDTH / HALF_SCALE, PANEL_HEIGHT / HALF_SCALE]);
        expect(rect("inside")).toEqual([0, 1 / HALF_SCALE, PANEL_WIDTH / HALF_SCALE, 1]);
        expect(rect("corner")).toEqual([CORNER_X, 1 / HALF_SCALE + CORNER_Y, CORNER_WIDTH, CORNER_HEIGHT]);
        expect(rect("foot")).toEqual([0, 1 + PANEL_HEIGHT, FOOT_TEXT.length, 1]);
    });

    test("draws the subtree in its own scale slot and goes back to the root's scale after it", () => {
        world.step();
        const list = world.resources.get(UiDrawList);
        const commands = Array.from({length: list.count}, (_, command) => [list.kinds[command], list.slotScales[list.scaleSlots[command]], list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_X], list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_Y]]);
        expect(commands).toEqual([
            [UI_DRAW_TEXT, 1, 0, 0],
            [UI_DRAW_FILL, HALF_SCALE, 0, 1 / HALF_SCALE],
            [UI_DRAW_TEXT, HALF_SCALE, 0, 1 / HALF_SCALE],
            [UI_DRAW_FILL, HALF_SCALE, CORNER_X, 1 / HALF_SCALE + CORNER_Y],
            [UI_DRAW_TEXT, 1, 0, 1 + PANEL_HEIGHT],
        ]);
    });

    test("a changed scale lays the subtree out again", () => {
        world.step();
        entityManager.getComponent<UiScale>(named.get("panel")!, UiScale)!.scale = QUARTER_SCALE;
        world.step();
        expect([scaleOf("inside"), rect("panel")[2]]).toEqual([QUARTER_SCALE, PANEL_WIDTH / QUARTER_SCALE]);
    });

    test("the backend's scale rule snaps the subtree's scale, and a rule that cannot scale leaves the subtree in the root's units", () => {
        world.resources.getOrCreate(UiScaleSnapping).use(WHOLE_DEVICE_UNIT_RULE);
        world.step();
        const snapped = Math.round(HALF_SCALE * DEVICE_UNITS_PER_SCREEN_UNIT) / DEVICE_UNITS_PER_SCREEN_UNIT;
        expect(scaleOf("panel")).toBe(snapped);
        expect(rect("panel")[2]).toBeCloseTo(PANEL_WIDTH / snapped);
        world.resources.getOrCreate(UiScaleSnapping).use(CELL_RULE);
        world.step();
        expect([scaleOf("panel"), rect("panel")]).toEqual([ONE_CELL_PER_UNIT, [0, 1, PANEL_WIDTH, PANEL_HEIGHT]]);
    });
});
