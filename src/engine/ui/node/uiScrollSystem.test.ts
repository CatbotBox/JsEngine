import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {attachChildren, componentOf, labelled, pointerAt} from "../../testing/uiTestRig";
import {createSystems, World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {UiEvents} from "../input/uiEvents";
import {UiFocusSystem} from "../input/uiFocusSystem";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiLayout} from "./uiLayout";
import {POINTER_NODE_DECLARES_DRAG, POINTER_NODE_DECLARES_PRESS, POINTER_NODE_DECLARES_WHEEL, POINTER_SCROLLBAR_ACCEPTS} from "../input/uiPointerNodes";
import {UiPointerSystem} from "../input/uiPointerSystem";
import {UiRect} from "./uiRect";
import {UiScroll} from "./uiScroll";
import {scrollIntoView} from "./uiScrollIntoView";
import {UiScrollSystem} from "./uiScrollSystem";
import {UiSize} from "./uiSize";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const LIST_WIDTH = 10;
const LIST_HEIGHT = 4;
const ROWS = 10;
const MAX_SCROLL = ROWS - LIST_HEIGHT;
const BAR_X = LIST_WIDTH - 1;
const NOTCH_UP = 1;
const NOTCH_DOWN = -1;
const BUTTON_EVENTS: ReadonlySet<string> = new Set(["press", "release", "click", "drag"]);

function fixedSize(width: number, height: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    size.heightMode = "fixed";
    size.height = height;
    return size;
}

function startAligned(direction: "row" | "column" = "column"): UiLayout {
    const layout = new UiLayout();
    layout.direction = direction;
    layout.align = "start";
    return layout;
}

function scrolling(fields: Partial<UiScroll> = {}): UiScroll {
    return Object.assign(new UiScroll(), fields);
}

function clickable(): UiInteractable {
    const interactable = new UiInteractable();
    interactable.click = true;
    return interactable;
}

function wheel(x: number, y: number, delta: number): InputEvent {
    return {type: "wheel", delta, x, y, ...NO_MODIFIERS};
}

describe("UiScrollSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let list: Entity;
    let panel: Entity;
    let rows: Entity[];

    function frame(...events: InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events
            .filter(event => BUTTON_EVENTS.has(event.type))
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function scrollY(): number {
        return componentOf(entityManager, list, UiScroll).scrollY;
    }

    function rowsIn(parent: Entity, count: number, prefix: string): Entity[] {
        const created: Entity[] = [];
        for (let i = 0; i < count; i++) created.push(entityManager.createEntity(`${prefix}${i}`, [labelled(`item ${i}`)]));
        attachChildren(entityManager, parent, created);
        return created;
    }

    function root(children: readonly Entity[]): void {
        const rootEntity = entityManager.createEntity("root", [startAligned()]);
        attachChildren(entityManager, rootEntity, children);
        world.step();
    }

    function buildList(scroll: UiScroll = scrolling()): void {
        list = entityManager.createEntity("list", [scroll, fixedSize(LIST_WIDTH, LIST_HEIGHT), new UiLayout()]);
        rows = rowsIn(list, ROWS, "row");
        panel = entityManager.createEntity("panel", [clickable(), startAligned()]);
        attachChildren(entityManager, panel, [list]);
        root([panel]);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, UI_INPUT_SYSTEMS);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("the scroll system runs right after the pointer system in the UI input group, before focus, text fields, keyboard and the text field host", () => {
        const systems = world.getOrCreateSystem(UiInputSystemGroup).systems;
        expect(systems.map(system => system.constructor)).toEqual([UiPointerSystem, UiScrollSystem, UiFocusSystem, UiTextFieldSystem, UiKeyboardSystem, UiTextFieldHostSystem]);
        expect(POINTER_SCROLLBAR_ACCEPTS).toBe(POINTER_NODE_DECLARES_PRESS | POINTER_NODE_DECLARES_DRAG | POINTER_NODE_DECLARES_WHEEL);
    });

    test("a wheel notch down scrolls toward the end by the step, laid out the same frame, and up scrolls back", () => {
        buildList();
        frame(wheel(1, 1, NOTCH_DOWN));
        expect(scrollY()).toBe(3);
        expect(componentOf(entityManager, rows[3], UiRect).y).toBe(0);
        frame(wheel(1, 1, NOTCH_UP));
        expect(scrollY()).toBe(0);
    });

    test("wheeling past the end clamps at once, so the overshoot does not have to be wheeled back", () => {
        buildList();
        frame(wheel(1, 1, NOTCH_DOWN), wheel(1, 1, NOTCH_DOWN), wheel(1, 1, NOTCH_DOWN), wheel(1, 1, NOTCH_DOWN));
        expect(scrollY()).toBe(MAX_SCROLL);
        frame(wheel(1, 1, NOTCH_UP));
        expect(scrollY()).toBe(MAX_SCROLL - 3);
    });

    test("the wheel step is per scroll node, and a horizontal-only node scrolls along x", () => {
        const scroll = scrolling({horizontalScrollEnabled: true, verticalScrollEnabled: false});
        scroll.wheelStepUnits = 2;
        list = entityManager.createEntity("strip", [scroll, fixedSize(5, 2), startAligned("row")]);
        attachChildren(entityManager, list, [entityManager.createEntity("wide", [labelled("abcdefghijkl")])]);
        root([list]);
        frame(wheel(1, 0, NOTCH_DOWN));
        expect([componentOf(entityManager, list, UiScroll).scrollX, scrollY()]).toEqual([2, 0]);
    });

    test("dragging the thumb scrolls in proportion, clamped at both ends, and the release ends the drag", () => {
        buildList();
        expect(frame(pointerAt("pointerDown", BAR_X, 0))).toEqual(["press list"]);
        expect(frame(pointerAt("pointerMove", BAR_X, 1))).toEqual(["drag list"]);
        expect(scrollY()).toBe(MAX_SCROLL / 2);
        frame(pointerAt("pointerMove", BAR_X, 2));
        expect(scrollY()).toBe(MAX_SCROLL);
        frame(pointerAt("pointerMove", BAR_X, SCREEN_HEIGHT - 1));
        expect(scrollY()).toBe(MAX_SCROLL);
        frame(pointerAt("pointerMove", BAR_X, 0));
        expect(scrollY()).toBe(0);
        expect(frame(pointerAt("pointerUp", BAR_X, 0))).toEqual(["release list"]);
        frame(pointerAt("pointerMove", BAR_X, 2));
        expect(scrollY()).toBe(0);
    });

    test("pressing the track beside the thumb pages one viewport toward the pointer", () => {
        buildList();
        frame(pointerAt("pointerDown", BAR_X, 3), pointerAt("pointerUp", BAR_X, 3));
        expect(scrollY()).toBe(LIST_HEIGHT);
        frame(pointerAt("pointerDown", BAR_X, 3), pointerAt("pointerUp", BAR_X, 3));
        expect(scrollY()).toBe(LIST_HEIGHT);
        frame(pointerAt("pointerDown", BAR_X, 0), pointerAt("pointerUp", BAR_X, 0));
        expect(scrollY()).toBe(0);
    });

    test("presses on the scrollbar stay with the scroll node, presses in the content reach the content's acceptors", () => {
        buildList();
        expect(frame(pointerAt("pointerDown", BAR_X, 0), pointerAt("pointerUp", BAR_X, 0))).toEqual(["press list", "release list"]);
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click panel"]);
        frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerMove", 1, 3), pointerAt("pointerUp", 1, 3));
        expect(scrollY()).toBe(0);
    });

    test("scrollIntoView moves the scroll offset the least distance that shows the node, and leaves visible nodes alone", () => {
        buildList();
        scrollIntoView(world, rows[7]);
        expect(scrollY()).toBe(4);
        world.step();
        expect(componentOf(entityManager, rows[7], UiRect).y).toBe(3);
        scrollIntoView(world, rows[1]);
        expect(scrollY()).toBe(1);
        world.step();
        scrollIntoView(world, rows[2]);
        expect(scrollY()).toBe(1);
    });

    test("scrollIntoView scrolls every scrolling ancestor, inner first", () => {
        list = entityManager.createEntity("outer", [scrolling(), fixedSize(LIST_WIDTH, LIST_HEIGHT), new UiLayout()]);
        const inner = entityManager.createEntity("inner", [scrolling(), fixedSize(8, 3), new UiLayout()]);
        attachChildren(entityManager, list, [entityManager.createEntity("spacer", [fixedSize(1, 5)]), inner]);
        const innerRows = rowsIn(inner, 6, "inner");
        root([list]);
        scrollIntoView(world, innerRows[5]);
        expect([componentOf(entityManager, inner, UiScroll).scrollY, scrollY()]).toEqual([3, 4]);
        world.step();
        expect(componentOf(entityManager, innerRows[5], UiRect).y).toBe(3);
    });
});
