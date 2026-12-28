import {beforeEach, describe, expect, test} from "../../testing/harness";
import {engineRegistry} from "../../testing/engineRegistry";
import {attachChildren, centreOf, clickAt, componentOf, createUiTestWorld, CTRL, drawnTextsOf, labelled, stepWith, tapKey} from "../../testing/uiTestRig";
import type {DrawnText} from "../../testing/uiTestRig";
import {carryWorldOver} from "../../testing/worldRoundTrip";
import {EntityQuery} from "../../core";
import type {Entity, EntityManager, World} from "../../core";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {UiDrawList} from "../node/uiDrawList";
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
import {UiTabsPart} from "./uiTabsPart";
import {NOT_DRAGGABLE, UiTabsState} from "./uiTabsState";
import {UiDraggable} from "../input/uiDraggable";
import {UI_TABS_SYSTEMS} from "./uiTabsSystem";
import {builtInUiTabsTheme, DEFAULT_TAB_CLOSE_GLYPH, DEFAULT_TAB_SEPARATOR_GLYPH} from "./uiTabsTheme";
import {UiBox} from "../node/uiBox";
import {TextColor} from "../../rendering/textColor";
import {UiText} from "../node/uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 8;
const NARROW_WIDTH = 16;
const SHORT_MS = 16;
const CELL_CENTRE = 0.5;

describe("UiTabs", () => {
    let world: World;
    let entityManager: EntityManager;
    let screenSize: ScreenSize;
    let tabs: Entity;
    let pages: Entity[];

    function frame(...events: readonly InputEvent[]): string[] {
        stepWith(world, events, SHORT_MS);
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
        return componentOf(entityManager, tabs, UiTabsState);
    }

    function title(index: number): Entity {
        return stateOf().titles[index];
    }

    function shownPages(): string[] {
        return pages.filter(page => entityManager.isEnabled(page)).map(page => entityManager.nameOf(page) ?? "");
    }

    function active(): number {
        return componentOf(entityManager, tabs, UiTabs).active;
    }

    function createTabs(titles: string[], closable: boolean): void {
        pages = titles.map(label => entityManager.createEntity(`page${label}`, [
            labelled(`${label} page`),
            Object.assign(new UiSize(), {widthMode: "fill", heightMode: "fill"}),
            new UiInteractable(),
            new UiFocusable(),
        ]));
        tabs = entityManager.createEntity("tabs", [Object.assign(new UiTabs(), {titles, closable})]);
        attachChildren(entityManager, tabs, pages);
        settle();
        settle();
    }

    function startWorld(): void {
        ({world, entityManager, screenSize} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_TABS_SYSTEMS, UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    }

    function reload(): void {
        const before = world, pageNames = pages.map(page => entityManager.nameOf(page));
        startWorld();
        carryWorldOver(engineRegistry(), before, world);
        screenSize = componentOf(entityManager, new EntityQuery(world, [ScreenSize]).getSingleton({}, {includeEntity: true}).entity, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        tabs = new EntityQuery(world, [UiTabs]).getSingleton({}, {includeEntity: true}).entity;
        pages = componentOf(entityManager, tabs, Children).children.filter(child => pageNames.includes(entityManager.nameOf(child)));
        settle();
        settle();
    }

    beforeEach(startWorld);

    test("a strip of padded titles sits above the pages and only the active page is shown", () => {
        createTabs(["One", "Two", "Three"], false);
        const state = stateOf();
        expect(componentOf(entityManager, tabs, Children).children[0]).toBe(state.strip);
        expect(state.titles.map(entity => componentOf(entityManager, entity, UiText).text)).toEqual(["One", "Two", "Three"]);
        expect(state.titles.map(entity => [componentOf(entityManager, entity, UiRect).x, componentOf(entityManager, entity, UiRect).width])).toEqual([[0, 5], [6, 5], [12, 7]]);
        expect(shownPages()).toEqual(["pageOne"]);
        expect(componentOf(entityManager, pages[0], UiRect).y).toBe(1);
        const separators = drawnTextsOf(world.resources.get(UiDrawList)).filter(text => text.text === DEFAULT_TAB_SEPARATOR_GLYPH);
        expect(separators.map(text => [text.x, text.y])).toEqual([[5, 0], [11, 0]]);
    });

    test("a click selects a tab and reports a change, and the next frame shows its page", () => {
        createTabs(["One", "Two", "Three"], false);
        const [x, y] = centreOf(entityManager, title(1));
        expect(frame(...clickAt(x, y))).toEqual(["change tabs"]);
        expect(active()).toBe(1);
        frame();
        expect(shownPages()).toEqual(["pageTwo"]);
        expect(settle(...clickAt(x, y))).toEqual([]);
        componentOf(entityManager, tabs, UiTabs).active = 2;
        expect(settle()).toEqual([]);
        expect(shownPages()).toEqual(["pageThree"]);
    });

    test("a clicked tab's title takes the active look and the previous one gives it up, like the page and the close glyph", () => {
        createTabs(["One", "Two", "Three"], true);
        const theme = builtInUiTabsTheme();
        const [x, y] = centreOf(entityManager, title(1));
        settle(...clickAt(x, y));
        const backgrounds = stateOf().titles.map(entity => componentOf(entityManager, entity, UiBox).background);
        expect([shownPages(), backgrounds]).toEqual([["pageTwo"], [TextColor.DEFAULT, theme.activeBackground, TextColor.DEFAULT]]);
    });

    test("closable tabs show their close glyph on the active and hovered tab; it and a middle click ask to close by index", () => {
        createTabs(["One", "Two", "Three"], true);
        expect(stateOf().titles.map(entity => componentOf(entityManager, entity, UiRect).width)).toEqual([7, 7, 9]);
        const closes = (): DrawnText[] => drawnTextsOf(world.resources.get(UiDrawList)).filter(text => text.text === DEFAULT_TAB_CLOSE_GLYPH);
        expect(closes().map(text => text.x)).toEqual([5]);
        const rect = componentOf(entityManager, title(1), UiRect);
        const closeX = rect.x + rect.width - 2 + CELL_CENTRE;
        expect(settle(...clickAt(closeX, CELL_CENTRE))).toEqual(["close tabs 1"]);
        expect(closes().map(text => text.x).sort()).toEqual([13, 5]);
        expect([active(), stateOf().titles.length]).toEqual([0, 3]);
        const [x, y] = centreOf(entityManager, title(2));
        expect(settle(...clickAt(x, y, PointerButton.Middle))).toEqual(["close tabs 2"]);
        componentOf(entityManager, tabs, UiTabs).closable = false;
        expect(settle(...clickAt(x, y, PointerButton.Middle))).toEqual([]);
    });

    test("Left, Right, Home and End on a focused strip and Ctrl+PageUp/PageDown within the tabs switch tabs, wrapping; a page switch from inside a page focuses the strip", () => {
        createTabs(["One", "Two", "Three"], false);
        world.resources.getOrCreate(UiFocus).focus(stateOf().strip);
        expect(settle(...tapKey(Key.Right))).toEqual(["change tabs"]);
        expect(active()).toBe(1);
        settle(...tapKey(Key.Left));
        settle(...tapKey(Key.Left));
        expect(active()).toBe(2);
        settle(...tapKey(Key.Home));
        expect(active()).toBe(0);
        settle(...tapKey(Key.End));
        expect(active()).toBe(2);
        world.resources.getOrCreate(UiFocus).focus(pages[2]);
        settle();
        expect(settle(...tapKey(Key.PageDown, CTRL))).toEqual(["change tabs"]);
        expect([active(), world.resources.get(UiFocus).focused]).toEqual([0, stateOf().strip]);
        settle(...tapKey(Key.PageUp, CTRL));
        expect(active()).toBe(2);
        world.resources.getOrCreate(UiFocus).focus(pages[2]);
        settle();
        expect(settle(...tapKey(Key.Right))).toEqual([]);
    });

    test("Ctrl+PageDown with the focus outside every tabs switches nothing", () => {
        createTabs(["One", "Two"], false);
        world.resources.getOrCreate(UiFocus).focus(entityManager.createEntity("outside", [new UiBox()]));
        expect(settle(...tapKey(Key.PageDown, CTRL))).toEqual([]);
        expect(active()).toBe(0);
    });

    test("an overflowing strip scrolls to keep the active tab in view and the wheel scrolls it", () => {
        screenSize.x = NARROW_WIDTH;
        createTabs(["One", "Two", "Three", "Four"], false);
        const scroll = (): number => componentOf(entityManager, stateOf().strip, UiScroll).scrollX;
        expect(scroll()).toBe(0);
        world.resources.getOrCreate(UiFocus).focus(stateOf().strip);
        settle(...tapKey(Key.End));
        settle();
        const last = componentOf(entityManager, title(3), UiRect);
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
        componentOf(entityManager, tabs, UiTabs).dragKind = "panel";
        settle();
        expect(stateOf().titles.map(title => [componentOf(entityManager, title, UiDraggable).kind, componentOf(entityManager, title, UiInteractable).drag])).toEqual([["panel", true], ["panel", true]]);
        componentOf(entityManager, tabs, UiTabs).dragKind = NOT_DRAGGABLE;
        settle();
        expect(stateOf().titles.map(title => entityManager.hasComponent(title, UiDraggable))).toEqual([false, false]);
    });

    test("after a reload the tabs keep their strip, their titles and the page they show", () => {
        createTabs(["One", "Two", "Three"], false);
        settle(...clickAt(...centreOf(entityManager, title(1))));
        const parts = new EntityQuery(world, [UiTabsPart]).entityCountIncludingDisabled();
        reload();
        expect([new EntityQuery(world, [UiTabsPart]).entityCountIncludingDisabled(), stateOf().titles.map(entity => componentOf(entityManager, entity, UiText).text)]).toEqual([parts, ["One", "Two", "Three"]]);
        expect([componentOf(entityManager, tabs, Children).children[0], shownPages()]).toEqual([stateOf().strip, ["pageTwo"]]);
        settle(...clickAt(...centreOf(entityManager, title(2))));
        expect(shownPages()).toEqual(["pageThree"]);
    });

    test("new labels retitle the tabs in place and a new count rebuilds them", () => {
        createTabs(["One", "Two", "Three"], false);
        const before = [...stateOf().titles];
        componentOf(entityManager, tabs, UiTabs).titles = ["Uno", "Dos", "Tres"];
        settle();
        expect([stateOf().titles, stateOf().titles.map(entity => componentOf(entityManager, entity, UiText).text)]).toEqual([before, ["Uno", "Dos", "Tres"]]);
        componentOf(entityManager, tabs, UiTabs).titles = ["Uno", "Dos"];
        settle();
        expect([stateOf().titles.length, before.some(entity => entityManager.exists(entity))]).toEqual([2, false]);
    });
});
