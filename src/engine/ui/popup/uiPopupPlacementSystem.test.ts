import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, componentOf, createUiTestWorld, fixedSize, rectOf} from "../../testing/uiTestRig";
import {createSystems, NULL_ENTITY} from "../../core";
import type {Entity, EntityManager, World} from "../../core";
import {NO_COVERED_SCREEN_EDGES} from "../../rendering/coveredScreenEdges";
import {coverScreenEdges} from "../../rendering/screenSafeArea";
import {TextColor} from "../../rendering/textColor";
import {UiBox} from "../node/uiBox";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiOffset} from "../node/uiOffset";
import {UI_POPUP_SORT_ORDER, UiPopup} from "./uiPopup";
import type {UiPopupPlacement} from "./uiPopup";
import {UI_POPUP_MENU_SYSTEMS} from "./uiPopupSidePlacementSystem";
import {UI_POPUP_SYSTEMS} from "./uiPopupDismissSystem";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";
import {UI_SCROLL_LAYOUT_SYSTEMS} from "../node/uiScrollLayoutSystem";
import {UiSize} from "../node/uiSize";
import {UiSortOrder} from "../node/uiSortOrder";
import {UiTreeIndex} from "../node/uiTreeIndex";
import {UiWholeScreen} from "../node/uiWholeScreen";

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
const COVERED_COLUMNS = 5;
const COVERED_ROWS = 3;
const COVERED = {left: COVERED_COLUMNS / SCREEN_WIDTH, top: COVERED_ROWS / SCREEN_HEIGHT, right: COVERED_COLUMNS / SCREEN_WIDTH, bottom: COVERED_ROWS / SCREEN_HEIGHT};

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
        const rect = componentOf(entityManager, entity, UiRect);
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
        ({world, entityManager} = createUiTestWorld([...UI_POPUP_SYSTEMS, UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("on the frame it first appears a popup is laid out and drawn below its anchor, against its left edge, above every other root", () => {
        const anchor = anchorAt(5, 2);
        world.step();
        const popup = popupOf(anchor);
        world.step();
        const below: [number, number] = [5, 2 + ANCHOR_HEIGHT];
        expect([placed(popup), drawnFill(POPUP_COLOR)]).toEqual([below, below]);
        const tree = world.resources.get(UiTreeIndex);
        expect([componentOf(entityManager, popup, UiSortOrder).order, tree.entities[tree.roots[tree.roots.length - 1]]]).toEqual([UI_POPUP_SORT_ORDER, popup]);
    });

    test("a popup placed above sits over its anchor", () => {
        const popup = popupOf(anchorAt(5, SCREEN_HEIGHT - 2), {placement: "above"});
        world.step();
        expect(placed(popup)).toEqual([5, SCREEN_HEIGHT - 2 - POPUP_HEIGHT]);
    });

    test("a popup follows its anchor in the same frame the anchor moves, and stays put while nothing moves", () => {
        const anchor = anchorAt(5, 2);
        const popup = popupOf(anchor);
        world.step();
        const offset = componentOf(entityManager, anchor, UiOffset);
        offset.x = 9;
        offset.y = 6;
        world.step();
        expect([placed(popup), drawnFill(POPUP_COLOR)]).toEqual([[9, 6 + ANCHOR_HEIGHT], [9, 6 + ANCHOR_HEIGHT]]);
        const settledVersion = world.resources.get(UiTreeIndex).version;
        world.step();
        expect(world.resources.get(UiTreeIndex).version).toBe(settledVersion);
    });

    test("a popup stays where it was when its anchor moves fully out of its clip", () => {
        const anchor = anchorAt(5, 2);
        const popup = popupOf(anchor, {dismissOnOutsidePress: false});
        world.step();
        componentOf(entityManager, anchor, UiOffset).y = SCREEN_HEIGHT + ANCHOR_HEIGHT;
        world.step();
        expect(placed(popup)).toEqual([5, 2 + ANCHOR_HEIGHT]);
    });

    test("a popup that matches its anchor's width is at least as wide as the anchor", () => {
        const fitting = Object.assign(new UiSize(), {heightMode: "fixed", height: POPUP_HEIGHT, widthMode: "fixed", width: NARROW_POPUP_WIDTH});
        const anchor = anchorAt(5, 2);
        const popup = entityManager.createEntity("popup", [Object.assign(new UiPopup(), {anchor, matchAnchorWidth: true}), filled(POPUP_COLOR), fitting]);
        fitting.widthMode = "fit";
        world.step();
        expect(componentOf(entityManager, popup, UiRect).width).toBe(ANCHOR_WIDTH);
    });

    test("without the menu popup systems a point or right-of popup is left where its offset puts it, and a child popup sorts like any other", () => {
        const anchor = anchorAt(5, 6);
        const point: UiPopupPlacement = "point", side: UiPopupPlacement = "rightOf";
        const atPoint = popupOf(anchor, {placement: point, pointX: 20, pointY: 1});
        const beside = popupOf(anchor, {placement: side});
        const child = popupOf(anchor, {parentPopup: atPoint});
        world.step();
        expect([placed(atPoint), placed(beside)]).toEqual([[0, 0], [0, 0]]);
        expect([atPoint, child].map(entity => componentOf(entityManager, entity, UiSortOrder).order)).toEqual([UI_POPUP_SORT_ORDER, UI_POPUP_SORT_ORDER]);
    });

    test("a point popup starts at its point whatever its anchor's box and width, and a box popup whose anchor is not laid out stays where it was", () => {
        createSystems(world, UI_POPUP_MENU_SYSTEMS);
        const placement: UiPopupPlacement = "point";
        const atPoint = popupOf(anchorAt(20, 8), {placement, pointX: 2, pointY: 1, matchAnchorWidth: true}, NARROW_POPUP_WIDTH);
        const unanchored = popupOf(NULL_ENTITY);
        world.step();
        expect([placed(atPoint), componentOf(entityManager, atPoint, UiRect).width, placed(unanchored)]).toEqual([[2, 1], NARROW_POPUP_WIDTH, [0, 0]]);
    });

    test("a popup right of its anchor starts at the anchor's right edge and top, and flips left near the screen's right edge", () => {
        createSystems(world, UI_POPUP_MENU_SYSTEMS);
        const placement: UiPopupPlacement = "rightOf";
        const roomy = popupOf(anchorAt(5, 2), {placement});
        const nearRight = popupOf(anchorAt(SCREEN_WIDTH - ANCHOR_WIDTH - 1, 6), {placement});
        world.step();
        expect([placed(roomy), placed(nearRight)]).toEqual([[5 + ANCHOR_WIDTH, 2], [SCREEN_WIDTH - ANCHOR_WIDTH - 1 - POPUP_WIDTH, 6]]);
        const settledVersion = world.resources.get(UiTreeIndex).version;
        world.step();
        expect(world.resources.get(UiTreeIndex).version).toBe(settledVersion);
    });

    test("popups near each covered edge stay inside the safe part of the screen, under an anchor that lies on the covered edge too", () => {
        createSystems(world, UI_POPUP_MENU_SYSTEMS);
        const wholeScreen = (anchor: Entity): Entity => {
            entityManager.addComponent(anchor, new UiWholeScreen());
            return anchor;
        };
        const side: UiPopupPlacement = "rightOf", point: UiPopupPlacement = "point";
        const safeRight = SCREEN_WIDTH - COVERED_COLUMNS, safeBottom = SCREEN_HEIGHT - COVERED_ROWS;
        const popups = [
            popupOf(wholeScreen(anchorAt(0, 0))),
            popupOf(wholeScreen(anchorAt(SCREEN_WIDTH - ANCHOR_WIDTH, COVERED_ROWS + POPUP_HEIGHT)), {placement: "below"}),
            popupOf(wholeScreen(anchorAt(10, COVERED_ROWS + 1)), {placement: "above"}),
            popupOf(wholeScreen(anchorAt(safeRight - ANCHOR_WIDTH, SCREEN_HEIGHT - ANCHOR_HEIGHT)), {placement: side}),
            popupOf(NULL_ENTITY, {placement: point, pointX: SCREEN_WIDTH - 1, pointY: SCREEN_HEIGHT - 1}),
        ];
        coverScreenEdges(world, COVERED);
        world.step();
        world.step();
        expect(popups.map(placed)).toEqual([
            [COVERED_COLUMNS, COVERED_ROWS],
            [safeRight - POPUP_WIDTH, COVERED_ROWS],
            [10, COVERED_ROWS + 1 + ANCHOR_HEIGHT],
            [safeRight - ANCHOR_WIDTH - POPUP_WIDTH, safeBottom - POPUP_HEIGHT],
            [safeRight - POPUP_WIDTH, safeBottom - POPUP_HEIGHT],
        ]);
    });

    test("a popup whose content scrolls is no larger than the safe part of the screen, as it is no larger than an uncovered screen", () => {
        createSystems(world, [...UI_POPUP_MENU_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS]);
        const scrolling = (fields: Partial<UiPopup>): Entity => {
            const popup = entityManager.createEntity("popup", [Object.assign(new UiPopup(), fields), Object.assign(new UiScroll(), {horizontalScrollEnabled: true, scrollbar: "never"}), filled(POPUP_COLOR)]);
            attachChildren(entityManager, popup, [entityManager.createEntity("content", [fixedSize(SCREEN_WIDTH + 1, SCREEN_HEIGHT + 1)])]);
            return popup;
        };
        const popups = [scrolling({anchor: anchorAt(10, COVERED_ROWS + 1)}), scrolling({placement: "point", pointX: SCREEN_WIDTH - 1, pointY: SCREEN_HEIGHT - 1})];
        const shown = () => popups.map(popup => rectOf(entityManager, popup));
        world.step();
        expect(shown()).toEqual(popups.map(() => [0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]));
        coverScreenEdges(world, COVERED);
        world.step();
        expect(shown()).toEqual(popups.map(() => [COVERED_COLUMNS, COVERED_ROWS, SCREEN_WIDTH - 2 * COVERED_COLUMNS, SCREEN_HEIGHT - 2 * COVERED_ROWS]));
        coverScreenEdges(world, NO_COVERED_SCREEN_EDGES);
        world.step();
        expect(shown()).toEqual(popups.map(() => [0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]));
    });

    test("a popup with UiWholeScreen is placed as if nothing covered the screen", () => {
        const popup = popupOf(NULL_ENTITY, {placement: "point"});
        entityManager.addComponent(popup, new UiWholeScreen());
        createSystems(world, UI_POPUP_MENU_SYSTEMS);
        coverScreenEdges(world, COVERED);
        world.step();
        expect(placed(popup)).toEqual([0, 0]);
    });

    test("an open popup moves into the safe part in the frame an edge gets covered and back when it is uncovered", () => {
        const popup = popupOf(anchorAt(0, 1)), covered = [COVERED_COLUMNS, COVERED_ROWS + 1 + ANCHOR_HEIGHT];
        world.step();
        expect(placed(popup)).toEqual([0, 1 + ANCHOR_HEIGHT]);
        coverScreenEdges(world, COVERED);
        world.step();
        expect([placed(popup), drawnFill(POPUP_COLOR)]).toEqual([covered, covered]);
        coverScreenEdges(world, NO_COVERED_SCREEN_EDGES);
        world.step();
        expect(placed(popup)).toEqual([0, 1 + ANCHOR_HEIGHT]);
    });

    test("with the menu popup systems a popup sorts one above the popup it chains to, or else the popup its anchor sits in", () => {
        createSystems(world, UI_POPUP_MENU_SYSTEMS);
        const anchor = anchorAt(5, 2);
        const menu = popupOf(anchor);
        world.step();
        const tip = popupOf(menu);
        world.step();
        const submenu = popupOf(anchor, {parentPopup: menu});
        world.step();
        const leaf = popupOf(anchor, {parentPopup: submenu});
        world.step();
        const orders = [menu, tip, submenu, leaf].map(entity => componentOf(entityManager, entity, UiSortOrder).order);
        expect(orders).toEqual([UI_POPUP_SORT_ORDER, UI_POPUP_SORT_ORDER + 1, UI_POPUP_SORT_ORDER + 1, UI_POPUP_SORT_ORDER + 2]);
        const tree = world.resources.get(UiTreeIndex);
        expect(tree.roots.slice(-4).map(root => tree.entities[root])).toEqual([menu, tip, submenu, leaf]);
    });
});
