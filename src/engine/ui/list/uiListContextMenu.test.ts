import {beforeEach, describe, expect, test} from "../../testing/harness";
import {createUiTestWorld, stepWith, tapKey} from "../../testing/uiTestRig";
import type {Entity, EntityManager, World} from "../../core";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {contextMenuOn} from "../menu/uiContextMenuKeys";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "./uiList";
import {listContextRowOf, UiListContextRow} from "./uiListContextMenu";
import {selectListRow} from "./uiListSelecting";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {UI_MENU_SYSTEMS} from "../menu/uiMenuSystems";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 20;
const LIST_WIDTH = 20;
const LIST_HEIGHT = 8;
const ROW_COUNT = 50;
const POINTED_ROW = 3;
const CURSOR_ROW = 5;
const FAR_ROW = 40;
const POINTER_X = 6.5;
const ROW_MIDDLE = 0.5;
const LIST_LEFT = 0;
const SETTLE_STEPS = 3;
const TOP_SCROLL = 0;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};

function rightClick(x: number, y: number): InputEvent[] {
    return [
        {type: "pointerMove", x, y, ...NO_MODIFIERS},
        {type: "pointerDown", button: PointerButton.Right, x, y, ...NO_MODIFIERS},
        {type: "pointerUp", button: PointerButton.Right, x, y, ...NO_MODIFIERS},
    ];
}

describe("listContextRowOf", () => {
    let world: World;
    let entityManager: EntityManager;
    let list: Entity;

    function frame(...events: readonly InputEvent[]): readonly [number, number, number] | undefined {
        stepWith(world, events);
        const request = contextMenuOn(world.resources.get(UiEvents), list);
        if (request === undefined) return undefined;
        const row = listContextRowOf(world, request, new UiListContextRow());
        return [row.index, row.x, row.y];
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_MENU_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        list = entityManager.createEntity("list", [
            Object.assign(new UiList(), {rowCount: ROW_COUNT}),
            Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: LIST_HEIGHT}),
        ]);
        settle();
    });

    test("a right click names the row under the pointer and keeps the pointer position; empty space names no row", () => {
        const pointerY = POINTED_ROW + ROW_MIDDLE;
        expect(frame(...rightClick(POINTER_X, pointerY))).toEqual([POINTED_ROW, POINTER_X, pointerY]);
        entityManager.getComponent<UiList>(list, UiList)!.rowCount = POINTED_ROW;
        settle();
        expect(frame(...rightClick(POINTER_X, pointerY))).toEqual([NO_ROW_INDEX, POINTER_X, pointerY]);
    });

    test("Shift+F10 on a focused list names its cursor row and places the menu under that row, or at the list when the row is scrolled away", () => {
        world.resources.getOrCreate(UiFocus).focus(list);
        selectListRow(world, list, CURSOR_ROW);
        settle();
        expect(frame(...tapKey(Key.F10, SHIFT))).toEqual([CURSOR_ROW, LIST_LEFT, CURSOR_ROW + 1]);
        selectListRow(world, list, FAR_ROW);
        settle();
        entityManager.getComponent<UiScroll>(list, UiScroll)!.scrollY = TOP_SCROLL;
        settle();
        expect(frame(...tapKey(Key.ContextMenu, NO_MODIFIERS))).toEqual([FAR_ROW, LIST_LEFT, LIST_HEIGHT]);
    });
});
