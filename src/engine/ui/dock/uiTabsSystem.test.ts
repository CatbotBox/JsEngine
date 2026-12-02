import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {DEFAULT_WHEEL_STEP_UNITS, UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UiTabs} from "./uiTabs";
import {NOT_DRAGGABLE, UiTabsState} from "./uiTabsState";
import {UiDraggable} from "../input/uiDraggable";
import {UI_TABS_SYSTEMS} from "./uiTabsSystems";
import {builtInUiTabsTheme, DEFAULT_TAB_CLOSE_GLYPH, DEFAULT_TAB_SEPARATOR_GLYPH} from "./uiTabsTheme";
import {UiBox} from "../node/uiBox";
import {TextColor} from "../../rendering/textColor";
import {UiText} from "../node/uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 8;
const NARROW_WIDTH = 16;
const SHORT_MS = 16;
const CELL_CENTRE = 0.5;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};

interface DrawnText {
    readonly x: number;
    readonly y: number;
    readonly text: string;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function clickAt(x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent[] {
    return [{type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button, x, y, ...NO_MODIFIERS}, {type: "pointerUp", button, x, y, ...NO_MODIFIERS}];
}

function textsOf(list: UiDrawList): DrawnText[] {
    const texts: DrawnText[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        const glyphs = Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]));
        const base = command * UI_DRAW_FLOATS;
        texts.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], text: String.fromCodePoint(...glyphs)});
    }
    return texts;
}

describe("UiTabs", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let screenSize: ScreenSize;
    let tabs: Entity;
    let pages: Entity[];

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step(SHORT_MS);
        const uiEvents = world.resources.get(UiEvents);
        return [
            ...uiEvents.of("change").map(event => `change ${entityManager.nameOf(event.target)}`),
            ...uiEvents.of("close").map(event => `close ${entityManager.nameOf(event.target)} ${event.index}`),
        ];
    }

    function settle(...events: readonly InputEvent[]): string[] {
        const reported = frame(...events);
        frame();
        return reported;
    }

    function stateOf(): UiTabsState {
        return component(entityManager, tabs, UiTabsState);
    }

    function title(index: number): Entity {
        return stateOf().titles[index];
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
    }

    function shownPages(): string[] {
        return pages.filter(page => entityManager.isEnabled(page)).map(page => entityManager.nameOf(page) ?? "");
    }

    function active(): number {
        return component(entityManager, tabs, UiTabs).active;
    }

    function createTabs(titles: string[], closable: boolean): void {
        pages = titles.map(label => entityManager.createEntity(`page${label}`, [
            Object.assign(new UiText(), {text: `${label} page`}),
            Object.assign(new UiSize(), {widthMode: "fill", heightMode: "fill"}),
            new UiInteractable(),
            new UiFocusable(),
        ]));
        tabs = entityManager.createEntity("tabs", [Object.assign(new UiTabs(), {titles, closable}), new Children(...pages)]);
        for (const page of pages) entityManager.addComponent(page, new Parent(tabs));
        settle();
        settle();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_TABS_SYSTEMS, UiDrawListSystem]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a strip of padded titles sits above the pages and only the active page is shown", () => {
        createTabs(["One", "Two", "Three"], false);
        const state = stateOf();
        expect(component(entityManager, tabs, Children).children[0]).toBe(state.strip);
        expect(state.titles.map(entity => component(entityManager, entity, UiText).text)).toEqual(["One", "Two", "Three"]);
        expect(state.titles.map(entity => [component(entityManager, entity, UiRect).x, component(entityManager, entity, UiRect).width])).toEqual([[0, 5], [6, 5], [12, 7]]);
        expect(shownPages()).toEqual(["pageOne"]);
        expect(component(entityManager, pages[0], UiRect).y).toBe(1);
        const separators = textsOf(world.resources.get(UiDrawList)).filter(text => text.text === DEFAULT_TAB_SEPARATOR_GLYPH);
        expect(separators.map(text => [text.x, text.y])).toEqual([[5, 0], [11, 0]]);
    });

    test("a click selects a tab and reports a change, and the next frame shows its page", () => {
        createTabs(["One", "Two", "Three"], false);
        const [x, y] = centreOf(title(1));
        expect(frame(...clickAt(x, y))).toEqual(["change tabs"]);
        expect(active()).toBe(1);
        frame();
        expect(shownPages()).toEqual(["pageTwo"]);
        expect(settle(...clickAt(x, y))).toEqual([]);
        component(entityManager, tabs, UiTabs).active = 2;
        expect(settle()).toEqual([]);
        expect(shownPages()).toEqual(["pageThree"]);
    });

    test("a clicked tab's title takes the active look and the previous one gives it up, like the page and the close glyph", () => {
        createTabs(["One", "Two", "Three"], true);
        const theme = builtInUiTabsTheme();
        const [x, y] = centreOf(title(1));
        settle(...clickAt(x, y));
        const backgrounds = stateOf().titles.map(entity => component(entityManager, entity, UiBox).background);
        expect([shownPages(), backgrounds]).toEqual([["pageTwo"], [TextColor.DEFAULT, theme.activeBackground, TextColor.DEFAULT]]);
    });

    test("closable tabs show their close glyph on the active and hovered tab; it and a middle click ask to close by index", () => {
        createTabs(["One", "Two", "Three"], true);
        expect(stateOf().titles.map(entity => component(entityManager, entity, UiRect).width)).toEqual([7, 7, 9]);
        const closes = (): DrawnText[] => textsOf(world.resources.get(UiDrawList)).filter(text => text.text === DEFAULT_TAB_CLOSE_GLYPH);
        expect(closes().map(text => text.x)).toEqual([5]);
        const rect = component(entityManager, title(1), UiRect);
        const closeX = rect.x + rect.width - 2 + CELL_CENTRE;
        expect(settle(...clickAt(closeX, CELL_CENTRE))).toEqual(["close tabs 1"]);
        expect(closes().map(text => text.x).sort()).toEqual([13, 5]);
        expect([active(), stateOf().titles.length]).toEqual([0, 3]);
        const [x, y] = centreOf(title(2));
        expect(settle(...clickAt(x, y, PointerButton.Middle))).toEqual(["close tabs 2"]);
        component(entityManager, tabs, UiTabs).closable = false;
        expect(settle(...clickAt(x, y, PointerButton.Middle))).toEqual([]);
    });

    test("Left, Right, Home and End on a focused strip and Ctrl+PageUp/PageDown within the tabs switch tabs, wrapping; a page switch from inside a page focuses the strip", () => {
        createTabs(["One", "Two", "Three"], false);
        world.resources.getOrCreate(UiFocus).focus(stateOf().strip);
        expect(settle(...tap(Key.Right))).toEqual(["change tabs"]);
        expect(active()).toBe(1);
        settle(...tap(Key.Left));
        settle(...tap(Key.Left));
        expect(active()).toBe(2);
        settle(...tap(Key.Home));
        expect(active()).toBe(0);
        settle(...tap(Key.End));
        expect(active()).toBe(2);
        world.resources.getOrCreate(UiFocus).focus(pages[2]);
        settle();
        expect(settle(...tap(Key.PageDown, CTRL))).toEqual(["change tabs"]);
        expect([active(), world.resources.get(UiFocus).focused]).toEqual([0, stateOf().strip]);
        settle(...tap(Key.PageUp, CTRL));
        expect(active()).toBe(2);
        world.resources.getOrCreate(UiFocus).focus(pages[2]);
        settle();
        expect(settle(...tap(Key.Right))).toEqual([]);
    });

    test("an overflowing strip scrolls to keep the active tab in view and the wheel scrolls it", () => {
        screenSize.x = NARROW_WIDTH;
        createTabs(["One", "Two", "Three", "Four"], false);
        const scroll = (): number => component(entityManager, stateOf().strip, UiScroll).scrollX;
        expect(scroll()).toBe(0);
        world.resources.getOrCreate(UiFocus).focus(stateOf().strip);
        settle(...tap(Key.End));
        settle();
        const last = component(entityManager, title(3), UiRect);
        expect(scroll()).toBeGreaterThan(0);
        expect(last.x + last.width).toBeLessThan(NARROW_WIDTH + CELL_CENTRE);
        const revealed = scroll();
        settle({type: "wheel", delta: 1, x: 1, y: CELL_CENTRE, ...NO_MODIFIERS});
        expect(scroll()).toBe(revealed - DEFAULT_WHEEL_STEP_UNITS);
        settle({type: "wheel", delta: revealed, x: 1, y: CELL_CENTRE, ...NO_MODIFIERS});
        expect(scroll()).toBe(0);
    });

    test("a drag kind makes every title a draggable of that kind; clearing it rebuilds plain titles", () => {
        createTabs(["One", "Two"], false);
        component(entityManager, tabs, UiTabs).dragKind = "panel";
        settle();
        expect(stateOf().titles.map(title => [component(entityManager, title, UiDraggable).kind, component(entityManager, title, UiInteractable).drag])).toEqual([["panel", true], ["panel", true]]);
        component(entityManager, tabs, UiTabs).dragKind = NOT_DRAGGABLE;
        settle();
        expect(stateOf().titles.map(title => entityManager.hasComponent(title, UiDraggable))).toEqual([false, false]);
    });

    test("new labels retitle the tabs in place and a new count rebuilds them", () => {
        createTabs(["One", "Two", "Three"], false);
        const before = [...stateOf().titles];
        component(entityManager, tabs, UiTabs).titles = ["Uno", "Dos", "Tres"];
        settle();
        expect([stateOf().titles, stateOf().titles.map(entity => component(entityManager, entity, UiText).text)]).toEqual([before, ["Uno", "Dos", "Tres"]]);
        component(entityManager, tabs, UiTabs).titles = ["Uno", "Dos"];
        settle();
        expect([stateOf().titles.length, before.some(entity => entityManager.exists(entity))]).toEqual([2, false]);
    });
});
