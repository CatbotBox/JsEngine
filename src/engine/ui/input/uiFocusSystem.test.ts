import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiEvents} from "./uiEvents";
import {UiFocus} from "./uiFocus";
import {UiFocusable} from "./uiFocusable";
import {UiFocusScope} from "./uiFocusScope";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiFocusSystem} from "./uiFocusSystem";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UI_INPUT_SYSTEMS} from "./uiInputSystems";
import {UiKeyboardSystem} from "./uiKeyboardSystem";
import {UiScrollSystem} from "../node/uiScrollSystem";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {DEFAULT_UI_SORT_ORDER, UiSortOrder} from "../node/uiSortOrder";
import {UI_FOCUS_STATE_BITS, UI_STATE_FOCUS_VISIBLE, UI_STATE_FOCUSED, UiState} from "../node/uiState";
import {UiText} from "../node/uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FAR_FROM_UI = 30;
const LIST_HEIGHT = 3;
const LIST_WIDTH = 10;
const NO_FOCUS = "none";
const DISABLED = false;
const FOCUS_EVENTS: ReadonlySet<string> = new Set(["focus", "blur"]);

interface Stop {
    readonly tabIndex?: number;
    readonly focusOnClick?: boolean;
    readonly disabled?: boolean;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    const ordered = new Children(...children);
    if (entityManager.hasComponent(parent, Children)) entityManager.setComponent(parent, ordered);
    else entityManager.addComponent(parent, ordered);
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function column(): UiLayout {
    const layout = new UiLayout();
    layout.align = "start";
    return layout;
}

function label(value: string): UiText {
    const text = new UiText();
    text.text = value;
    return text;
}

function stop({tabIndex = 0, focusOnClick = true, disabled = false}: Stop): Component[] {
    const focusable = new UiFocusable();
    focusable.tabIndex = tabIndex;
    focusable.focusOnClick = focusOnClick;
    const interactable = new UiInteractable();
    interactable.disabled = disabled;
    return [focusable, interactable];
}

function key(pressed: Key, shift: boolean = false): InputEvent {
    return {type: "keyDown", key: pressed, repeat: false, ...NO_MODIFIERS, shift};
}

function release(released: Key): InputEvent {
    return {type: "keyUp", key: released, ...NO_MODIFIERS};
}

function down(x: number, y: number): InputEvent {
    return {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

function up(x: number, y: number): InputEvent {
    return {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

describe("UiFocusSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let focus: UiFocus;

    function frame(...events: InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events
            .filter(event => FOCUS_EVENTS.has(event.type))
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function focusedName(): string {
        return focus.focused === NULL_ENTITY ? NO_FOCUS : entityManager.nameOf(focus.focused) ?? `#${focus.focused}`;
    }

    function tab(times: number = 1, shift: boolean = false): string[] {
        const visited: string[] = [];
        for (let i = 0; i < times; i++) {
            frame(key(Key.Tab, shift), release(Key.Tab));
            visited.push(focusedName());
        }
        return visited;
    }

    function button(name: string, settings: Stop = {}): Entity {
        return entityManager.createEntity(name, [label(name), ...stop(settings)]);
    }

    function root(name: string, children: readonly Entity[], sortOrder: number = DEFAULT_UI_SORT_ORDER): Entity {
        const order = new UiSortOrder();
        order.order = sortOrder;
        const entity = entityManager.createEntity(name, [order, column()]);
        attach(entityManager, entity, children);
        return entity;
    }

    function stateOf(entity: Entity): [boolean, boolean] {
        const state = component(entityManager, entity, UiState);
        return [state.focused, state.focusVisible];
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, UI_INPUT_SYSTEMS);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        focus = world.resources.getOrCreate(UiFocus);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("focus runs after scrolling and before keyboard routing; the focus bits constant, a literal for bundles, is their union", () => {
        const systems = world.getOrCreateSystem(UiInputSystemGroup).systems.map(system => system.constructor);
        expect([systems.indexOf(UiScrollSystem) < systems.indexOf(UiFocusSystem), systems.indexOf(UiFocusSystem) < systems.indexOf(UiKeyboardSystem)]).toEqual([true, true]);
        expect(UI_FOCUS_STATE_BITS).toBe(UI_STATE_FOCUSED | UI_STATE_FOCUS_VISIBLE);
    });

    test("a press on a focusable focuses it without the focus ring, and a press outside every focusable blurs", () => {
        const first = button("first"), second = button("second");
        root("root", [first, second]);
        world.step();
        expect(frame(down(0, 0), up(0, 0))).toEqual(["focus first"]);
        expect([focusedName(), focus.focusVisible, ...stateOf(first)]).toEqual(["first", false, true, false]);
        expect(frame(down(0, 1), up(0, 1))).toEqual(["blur first", "focus second"]);
        expect(stateOf(first)).toEqual([false, false]);
        expect(frame(down(FAR_FROM_UI, 1), up(FAR_FROM_UI, 1))).toEqual(["blur second"]);
        expect([focusedName(), ...stateOf(second)]).toEqual([NO_FOCUS, false, false]);
    });

    test("a press inside a focusable's subtree focuses it; focusOnClick false and disabled focusables leave focus alone", () => {
        const inner = entityManager.createEntity("inner", [label("inner")]);
        const holder = entityManager.createEntity("holder", [column(), ...stop({})]);
        attach(entityManager, holder, [inner]);
        root("root", [holder, button("noClick", {focusOnClick: false}), button("off", {disabled: true})]);
        world.step();
        frame(down(0, 0), up(0, 0));
        expect(focusedName()).toBe("holder");
        frame(down(0, 1), up(0, 1));
        frame(down(0, 2), up(0, 2));
        expect(focusedName()).toBe("holder");
    });

    test("Tab walks positive tabIndex ascending, then tree order, wraps, skips disabled and negative stops; Shift+Tab walks back", () => {
        root("root", [
            button("a"), button("b", {tabIndex: 2}), button("c", {disabled: true}), button("d", {tabIndex: 1}), button("e", {tabIndex: -1}), button("f"),
        ]);
        world.step();
        expect(tab(5)).toEqual(["d", "b", "a", "f", "d"]);
        expect(tab(2, true)).toEqual(["f", "a"]);
    });

    test("Tab cycles inside the nearest focus scope; with nothing focused it starts in the topmost root", () => {
        const scope = entityManager.createEntity("scope", [column(), new UiFocusScope()]);
        attach(entityManager, scope, [button("inside1"), button("inside2")]);
        root("front", [scope, button("outside")], 1);
        const back = button("back");
        root("backRoot", [back, button("back2")]);
        world.step();
        expect(tab(3)).toEqual(["inside1", "inside2", "inside1"]);
        focus.focus(back);
        world.step();
        expect(tab(2)).toEqual(["back2", "back"]);
    });

    test("keyboard focus shows the ring and claims the keyboard; Tab with no focusable reaches the game", () => {
        const only = button("only");
        root("root", [only]);
        world.step();
        expect(frame(key(Key.Tab), release(Key.Tab))).toEqual(["focus only"]);
        expect([focus.focusVisible, ...stateOf(only), input.keyboardClaimed]).toEqual([true, true, true, true]);
        frame(down(0, 0), up(0, 0));
        expect([focusedName(), ...stateOf(only)]).toEqual(["only", true, false]);
        entityManager.removeComponent(only, UiFocusable);
        frame(key(Key.Tab));
        expect([focusedName(), input.keyboardClaimed, input.keyPressed(Key.Tab)]).toEqual([NO_FOCUS, false, true]);
    });

    test("game focus() shows the ring and reports focus next frame, even for a node laid out only that frame", () => {
        root("root", [button("first")]);
        world.step();
        const late = button("late");
        attach(entityManager, entityManager.createEntity("lateRoot", [column()]), [late]);
        focus.focus(late);
        expect(frame()).toEqual(["focus late"]);
        world.step();
        expect([focusedName(), focus.focusVisible, ...stateOf(late)]).toEqual(["late", true, true, true]);
    });

    test("Tab on a focused node that is not laid out yet keeps the focus there and claims the key, then walks from it once laid out", () => {
        root("root", [button("first"), button("second")]);
        world.step();
        const late = button("late");
        const lateRoot = entityManager.createEntity("lateRoot", [column(), Object.assign(new UiSortOrder(), {order: 1})]);
        attach(entityManager, lateRoot, [late, button("late2")]);
        focus.focus(late);
        expect([...tab(), input.keyboardClaimed]).toEqual(["late", true]);
        expect(tab()).toEqual(["late2"]);
    });

    test("focus clears when the focused node is disabled, destroyed or leaves the tree, and stays on a node detached into a root of its own", () => {
        const first = button("first"), second = button("second"), third = button("third");
        const rootEntity = root("root", [first, second, third]);
        world.step();
        focus.focus(first);
        world.step();
        component(entityManager, first, UiInteractable).disabled = true;
        expect(frame()).toEqual(["blur first"]);
        focus.focus(second);
        world.step();
        entityManager.destroyEntity(second);
        expect([frame(), focusedName()]).toEqual([[], NO_FOCUS]);
        focus.focus(third);
        world.step();
        entityManager.removeComponent(third, Parent);
        entityManager.setComponent(rootEntity, new Children(first));
        world.step();
        expect([frame(), focusedName()]).toEqual([[], "third"]);
        entityManager.setEnabledState(third, DISABLED);
        expect([frame(), focusedName()]).toEqual([["blur third"], NO_FOCUS]);
    });

    test("a keyboard focus change scrolls the node into view; a pointer focus change leaves the scroll alone", () => {
        const scroll = new UiScroll();
        const size = new UiSize();
        size.widthMode = "fixed";
        size.width = LIST_WIDTH;
        size.heightMode = "fixed";
        size.height = LIST_HEIGHT;
        const list = entityManager.createEntity("list", [scroll, size, column()]);
        const rows = ["r0", "r1", "r2", "r3", "r4"].map(name => button(name));
        attach(entityManager, list, rows);
        root("root", [list]);
        world.step();
        tab(4);
        expect([focusedName(), component(entityManager, list, UiScroll).scrollY]).toEqual(["r3", 1]);
        frame(down(0, 0), up(0, 0));
        expect([focusedName(), component(entityManager, list, UiScroll).scrollY]).toEqual(["r1", 1]);
    });
});
