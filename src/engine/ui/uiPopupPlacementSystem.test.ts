import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems, World} from "../core";
import type {Component, Entity, EntityManager} from "../core";
import {Camera} from "../rendering/camera";
import {ScreenSize} from "../rendering/screenSize";
import {TextColor} from "../rendering/textColor";
import {UiBox} from "./uiBox";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "./uiDrawList";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UiOffset} from "./uiOffset";
import {UI_POPUP_SORT_ORDER, UiPopup} from "./uiPopup";
import type {UiPopupPlacement} from "./uiPopup";
import {UI_POPUP_SYSTEMS} from "./uiPopupSystems";
import {UiRect} from "./uiRect";
import {UiSize} from "./uiSize";
import {UiSortOrder} from "./uiSortOrder";
import {UiTreeIndex} from "./uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const ANCHOR_WIDTH = 8;
const ANCHOR_HEIGHT = 1;
const POPUP_WIDTH = 12;
const POPUP_HEIGHT = 4;
const NARROW_POPUP_WIDTH = 3;
const ANCHOR_COLOR = TextColor.BLUE;
const POPUP_COLOR = TextColor.GREEN;
const ANCHOR_ORDER = 10;

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

function filled(background: TextColor): UiBox {
    return Object.assign(new UiBox(), {background});
}

describe("UiPopupPlacementSystem", () => {
    let world: World;
    let entityManager: EntityManager;

    function anchorAt(x: number, y: number): Entity {
        const order = Object.assign(new UiSortOrder(), {order: ANCHOR_ORDER});
        return entityManager.createEntity("anchor", [Object.assign(new UiOffset(), {x, y}), fixedSize(ANCHOR_WIDTH, ANCHOR_HEIGHT), filled(ANCHOR_COLOR), order]);
    }

    function popupOf(anchor: Entity, fields: Partial<UiPopup> = {}, width = POPUP_WIDTH): Entity {
        const popup = Object.assign(new UiPopup(), {anchor}, fields);
        return entityManager.createEntity("popup", [popup, fixedSize(width, POPUP_HEIGHT), filled(POPUP_COLOR)]);
    }

    function placed(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x, rect.y];
    }

    function drawnFill(color: TextColor): [number, number] | undefined {
        const list = world.resources.get(UiDrawList);
        for (let command = 0; command < list.count; command++) {
            if (list.kinds[command] !== UI_DRAW_FILL || list.colors[command] !== color) continue;
            const base = command * UI_DRAW_FLOATS;
            return [list.geometry[base + UI_DRAW_X], list.geometry[base + UI_DRAW_Y]];
        }
        return undefined;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_POPUP_SYSTEMS, UiDrawListSystem]);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("on the frame it first appears a popup is laid out and drawn below its anchor, against its left edge, above every other root", () => {
        const anchor = anchorAt(5, 2);
        world.step();
        const popup = popupOf(anchor);
        world.step();
        const below: [number, number] = [5, 2 + ANCHOR_HEIGHT];
        expect([placed(popup), drawnFill(POPUP_COLOR)]).toEqual([below, below]);
        const tree = world.resources.get(UiTreeIndex);
        expect([component(entityManager, popup, UiSortOrder).order, tree.entities[tree.roots[tree.roots.length - 1]]]).toEqual([UI_POPUP_SORT_ORDER, popup]);
    });

    test("a popup that would run off the bottom of the screen flips above its anchor", () => {
        const anchor = anchorAt(5, SCREEN_HEIGHT - 2);
        const popup = popupOf(anchor);
        world.step();
        expect(placed(popup)).toEqual([5, SCREEN_HEIGHT - 2 - POPUP_HEIGHT]);
    });

    test("a popup placed above flips below when its anchor is near the top", () => {
        const placement: UiPopupPlacement = "above";
        const popup = popupOf(anchorAt(5, 1), {placement});
        world.step();
        expect(placed(popup)).toEqual([5, 1 + ANCHOR_HEIGHT]);
    });

    test("a popup is clamped horizontally onto the screen", () => {
        const popup = popupOf(anchorAt(SCREEN_WIDTH - 4, 2));
        world.step();
        expect(placed(popup)).toEqual([SCREEN_WIDTH - POPUP_WIDTH, 2 + ANCHOR_HEIGHT]);
    });

    test("a popup follows its anchor in the same frame the anchor moves, and stays put while nothing moves", () => {
        const anchor = anchorAt(5, 2);
        const popup = popupOf(anchor);
        world.step();
        const offset = component(entityManager, anchor, UiOffset);
        offset.x = 9;
        offset.y = 6;
        world.step();
        expect([placed(popup), drawnFill(POPUP_COLOR)]).toEqual([[9, 6 + ANCHOR_HEIGHT], [9, 6 + ANCHOR_HEIGHT]]);
        const settledVersion = world.resources.get(UiTreeIndex).version;
        world.step();
        expect(world.resources.get(UiTreeIndex).version).toBe(settledVersion);
    });

    test("a popup that matches its anchor's width is at least as wide as the anchor", () => {
        const fitting = Object.assign(new UiSize(), {heightMode: "fixed", height: POPUP_HEIGHT, widthMode: "fixed", width: NARROW_POPUP_WIDTH});
        const anchor = anchorAt(5, 2);
        const popup = entityManager.createEntity("popup", [Object.assign(new UiPopup(), {anchor, matchAnchorWidth: true}), filled(POPUP_COLOR), fitting]);
        fitting.widthMode = "fit";
        world.step();
        expect(component(entityManager, popup, UiRect).width).toBe(ANCHOR_WIDTH);
    });
});
