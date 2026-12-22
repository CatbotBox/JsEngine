import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {attachChildren, componentOf, labelled, pointerAt} from "../../testing/uiTestRig";
import {EntityQuery, NULL_ENTITY, World} from "../../core";
import {RootSystemGroup} from "../../core/rootSystemGroup";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS, PointerKind} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {UiPointerDowns} from "./uiPointerDowns";
import {InputSystem} from "../../input/inputSystem";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {UiBox} from "../node/uiBox";
import {contextMenuOn} from "../menu/uiContextMenuKeys";
import {UiEvents} from "./uiEvents";
import type {UiEvent} from "./uiEvents";
import {UiHitTest} from "./uiHitTest";
import {UiHost} from "../node/uiHost";
import {UiImage} from "../node/uiImage";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiOffset} from "../node/uiOffset";
import {POINTER_NODE_ACCEPTS_PRESS, POINTER_NODE_DECLARES_DRAG, POINTER_NODE_DECLARES_PRESS} from "./uiPointerNodes";
import {DOUBLE_CLICK_MAX_INTERVAL_MS, UiPointerSystem} from "./uiPointerSystem";
import {UiBlocksGameInput} from "./uiBlocksGameInput";
import {UiRect} from "../node/uiRect";
import {UiScale} from "../node/uiScale";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UiSortOrder} from "../node/uiSortOrder";
import {UI_POINTER_STATE_BITS, UI_STATE_DISABLED, UI_STATE_HOVERED, UI_STATE_PRESSED, UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const DOUBLE_SCALE = 2;
const HALF_SCALE = 0.5;
const FAR_FROM_UI = 30;
const PAST_DOUBLE_CLICK_MS = DOUBLE_CLICK_MAX_INTERVAL_MS + 1;
const NOTCH = 1;
const CARD_SHIFT = 10;

interface Interest {
    readonly click?: boolean;
    readonly press?: boolean;
    readonly drag?: boolean;
    readonly wheel?: boolean;
    readonly disabled?: boolean;
}

interface Placement {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

interface RootSettings {
    readonly scale?: number;
    readonly sortOrder?: number;
    readonly blocksGameInput?: boolean;
}

function rootSettingComponents({scale, sortOrder, blocksGameInput}: RootSettings): Component[] {
    const components: Component[] = [];
    if (scale !== undefined) components.push(Object.assign(new UiScale(), {scale}));
    if (sortOrder !== undefined) components.push(Object.assign(new UiSortOrder(), {order: sortOrder}));
    if (blocksGameInput === true) components.push(new UiBlocksGameInput());
    return components;
}

function interactable(interest: Interest): UiInteractable {
    const component = new UiInteractable();
    component.click = interest.click ?? false;
    component.press = interest.press ?? false;
    component.drag = interest.drag ?? false;
    component.wheel = interest.wheel ?? false;
    component.disabled = interest.disabled ?? false;
    return component;
}

function placed({x, y, width, height}: Placement): Component[] {
    const offset = new UiOffset();
    offset.x = x;
    offset.y = y;
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    size.heightMode = "fixed";
    size.height = height;
    return [offset, size];
}

function filled(background: TextColor = TextColor.BLUE): UiBox {
    const box = new UiBox();
    box.background = background;
    return box;
}

function padded(): UiLayout {
    const layout = new UiLayout();
    layout.paddingLeft = 1;
    layout.paddingTop = 1;
    layout.align = "start";
    return layout;
}

function down(x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent {
    return {type: "pointerDown", button, x, y, ...NO_MODIFIERS};
}

function touchDown(x: number, y: number): InputEvent {
    return {type: "pointerDown", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};
}

function wheel(x: number, y: number, delta: number): InputEvent {
    return {type: "wheel", delta, x, y, ...NO_MODIFIERS};
}

describe("UiPointerSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let root: Entity;
    const names = new Map<Entity, string>();

    function named(name: string, components: readonly Component[]): Entity {
        const entity = entityManager.createEntity(name, components);
        names.set(entity, name);
        return entity;
    }

    function nameOf(entity: Entity): string {
        return names.get(entity) ?? `#${entity}`;
    }

    function uiEvents(): readonly UiEvent[] {
        return world.resources.get(UiEvents).events;
    }

    function frame(...events: InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return uiEvents().map(event => `${event.type} ${nameOf(event.target)}`);
    }

    function stateOf(entity: Entity): {hovered: boolean, pressed: boolean, disabled: boolean} {
        const state = componentOf(entityManager, entity, UiState);
        return {hovered: state.hovered, pressed: state.pressed, disabled: state.disabled};
    }

    function rootWith(name: string, settings: RootSettings, children: readonly Entity[]): Entity {
        const entity = named(name, [...rootSettingComponents(settings), new UiLayout()]);
        attachChildren(entityManager, entity, children);
        return entity;
    }

    function button(name: string, placement: Placement, interest: Interest = {click: true}, children: readonly Entity[] = []): Entity {
        const entity = named(name, [...placed(placement), filled(), interactable(interest), padded()]);
        if (children.length > 0) attachChildren(entityManager, entity, children);
        return entity;
    }

    function settle(): void {
        world.step();
    }

    beforeEach(() => {
        names.clear();
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiPointerSystem);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("the UI input group runs right after InputSystem, before any game system", () => {
        const systems = world.getOrCreateSystem(RootSystemGroup).systems;
        expect(systems[0]).toBeInstanceOf(InputSystem);
        expect(systems[1]).toBeInstanceOf(UiInputSystemGroup);
    });

    test("the combined flag constants, written as literals so bundles can drop their modules, are the unions they name", () => {
        expect(UI_POINTER_STATE_BITS).toBe(UI_STATE_HOVERED | UI_STATE_PRESSED | UI_STATE_DISABLED);
        expect(POINTER_NODE_ACCEPTS_PRESS).toBe(POINTER_NODE_DECLARES_PRESS | POINTER_NODE_DECLARES_DRAG);
    });

    test("the deepest drawn node under the pointer is the origin, and a click bubbles to the nearest clickable ancestor", () => {
        const ok = named("okLabel", [labelled("OK")]);
        const okButton = button("ok", {x: 2, y: 2, width: 10, height: 3}, {click: true}, [ok]);
        root = rootWith("root", {}, [okButton]);
        settle();
        expect(frame(down(3, 3), pointerAt("pointerUp", 3, 3))).toEqual(["pointerEnter ok", "click ok"]);
        const click = uiEvents()[1];
        expect([nameOf(click.origin), click.x, click.y]).toEqual(["okLabel", 3, 3]);
        expect(frame(down(5, 4), pointerAt("pointerUp", 5, 4)).at(-1)).toBe("click ok");
        expect(nameOf(uiEvents().at(-1)!.origin)).toBe("ok");
    });

    test("an image is drawn, so it is the origin of a click on it, and a UiImage without one is not", () => {
        const image = new UiImage();
        image.image = SpriteImage.solid(4, 2, 0xFFFFFF);
        const icon = named("icon", [image]);
        const blank = named("blank", [new UiImage(), ...placed({x: 5, y: 0, width: 3, height: 1})]);
        const layout = new UiLayout();
        layout.align = "start";
        const target = named("target", [...placed({x: 0, y: 0, width: 10, height: 3}), interactable({click: true}), layout]);
        attachChildren(entityManager, target, [icon, blank]);
        root = rootWith("root", {}, [target]);
        settle();
        frame(down(1, 0), pointerAt("pointerUp", 1, 0));
        expect(nameOf(uiEvents().at(-1)!.origin)).toBe("icon");
        frame(down(5, 0), pointerAt("pointerUp", 5, 0));
        expect(nameOf(uiEvents().at(-1)!.origin)).toBe("target");
    });

    test("a text with a background is drawn even when empty, so it is the origin of a click on it", () => {
        const text = new UiText();
        text.background = TextColor.BLUE;
        const swatch = named("swatch", [text, ...placed({x: 0, y: 0, width: 3, height: 1})]);
        const target = named("target", [...placed({x: 0, y: 0, width: 10, height: 3}), interactable({click: true})]);
        attachChildren(entityManager, target, [swatch]);
        root = rootWith("root", {}, [target]);
        settle();
        frame(down(1, 0), pointerAt("pointerUp", 1, 0));
        expect(nameOf(uiEvents().at(-1)!.origin)).toBe("swatch");
    });

    test("a node's clip rect bounds where it can be hit", () => {
        const layout = new UiLayout();
        layout.clip = true;
        layout.align = "start";
        const wide = button("wide", {x: 0, y: 0, width: 12, height: 1});
        const clipper = named("clipper", [layout, ...placed({x: 0, y: 0, width: 6, height: 3})]);
        attachChildren(entityManager, clipper, [wide]);
        root = rootWith("root", {}, [clipper]);
        settle();
        expect(frame(down(8, 0), pointerAt("pointerUp", 8, 0))).toEqual([]);
        expect(frame(down(5, 0), pointerAt("pointerUp", 5, 0))).toEqual(["pointerEnter wide", "click wide"]);
    });

    test("roots hit in reverse sort order and their undrawn areas let the pointer through to the roots below", () => {
        const front = button("front", {x: 5, y: 0, width: 10, height: 3});
        rootWith("frontRoot", {sortOrder: 1}, [front]);
        const back = button("back", {x: 0, y: 0, width: 10, height: 3});
        rootWith("backRoot", {sortOrder: 0}, [back]);
        settle();
        expect(frame(down(6, 1), pointerAt("pointerUp", 6, 1))).toEqual(["pointerEnter front", "click front"]);
        expect(frame(down(2, 1), pointerAt("pointerUp", 2, 1))).toEqual(["pointerLeave front", "pointerEnter back", "click back"]);
    });

    test("UiHitTest always makes an undrawn node catch the pointer, and never lets it through a node and everything inside", () => {
        const back = button("back", {x: 0, y: 0, width: 10, height: 3});
        rootWith("backRoot", {sortOrder: 0}, [back]);
        const blocker = named("blocker", [...placed({x: 0, y: 0, width: 4, height: 3}), Object.assign(new UiHitTest(), {mode: "always"})]);
        rootWith("blockerRoot", {sortOrder: 1}, [blocker]);
        const glassButton = button("glassButton", {x: 0, y: 0, width: 2, height: 1});
        const glass = named("glass", [...placed({x: 5, y: 0, width: 5, height: 3}), filled(), Object.assign(new UiHitTest(), {mode: "never"})]);
        attachChildren(entityManager, glass, [glassButton]);
        rootWith("glassRoot", {sortOrder: 2}, [glass]);
        settle();
        expect(frame(down(1, 1), pointerAt("pointerUp", 1, 1))).toEqual([]);
        expect(frame(down(6, 0), pointerAt("pointerUp", 6, 0))).toEqual(["pointerEnter back", "click back"]);
    });

    test("each event goes to the nearest ancestor of the origin that declared interest in it", () => {
        const text = named("text", [labelled("go")]);
        const inner = button("inner", {x: 1, y: 1, width: 6, height: 3}, {press: true}, [text]);
        const card = button("card", {x: 0, y: 0, width: 20, height: 8}, {click: true}, [inner]);
        root = rootWith("root", {}, [card]);
        settle();
        expect(frame(down(3, 3), pointerAt("pointerUp", 3, 3))).toEqual(["pointerEnter card", "pointerEnter inner", "press inner", "release inner", "click card"]);
        const press = uiEvents()[2];
        expect([nameOf(press.target), nameOf(press.origin)]).toEqual(["inner", "text"]);
    });

    test("pointerEnter and pointerLeave follow the hover path, and hovered marks every node on it", () => {
        const aLabel = named("aLabel", [labelled("a")]);
        const a = button("a", {x: 0, y: 0, width: 5, height: 3}, {click: true}, [aLabel]);
        const b = button("b", {x: 6, y: 0, width: 5, height: 3});
        root = rootWith("root", {}, [a, b]);
        settle();
        expect(frame(pointerAt("pointerMove", 1, 1))).toEqual(["pointerEnter a"]);
        expect([stateOf(aLabel).hovered, stateOf(a).hovered, stateOf(root).hovered, stateOf(b).hovered]).toEqual([true, true, true, false]);
        expect(frame(pointerAt("pointerMove", 0, 0))).toEqual([]);
        expect(stateOf(aLabel).hovered).toBe(false);
        expect(frame(pointerAt("pointerMove", 7, 1))).toEqual(["pointerLeave a", "pointerEnter b"]);
        expect(frame(pointerAt("pointerMove", FAR_FROM_UI, 1))).toEqual(["pointerLeave b"]);
        expect([stateOf(a).hovered, stateOf(b).hovered, stateOf(root).hovered]).toEqual([false, false, false]);
    });

    test("a press and a release over different targets is no click; the press target still gets its release", () => {
        const a = button("a", {x: 0, y: 0, width: 5, height: 3}, {press: true, click: true});
        const b = button("b", {x: 6, y: 0, width: 5, height: 3}, {press: true, click: true});
        root = rootWith("root", {}, [a, b]);
        settle();
        expect(frame(down(1, 1))).toEqual(["pointerEnter a", "press a"]);
        expect([stateOf(a).pressed, stateOf(root).pressed, stateOf(b).pressed]).toEqual([true, true, false]);
        expect(frame(pointerAt("pointerMove", 7, 1), pointerAt("pointerUp", 7, 1))).toEqual(["pointerLeave a", "pointerEnter b", "release a"]);
        expect(nameOf(uiEvents()[2].origin)).toBe("b");
        expect([stateOf(a).pressed, stateOf(root).pressed]).toEqual([false, false]);
    });

    test("a second click on the same target soon enough and near enough is a double click", () => {
        const target = button("target", {x: 0, y: 0, width: 10, height: 3});
        root = rootWith("root", {}, [target]);
        settle();
        expect(frame(down(1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["pointerEnter target", "click target"]);
        expect(frame(down(1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click target", "doubleClick target"]);
        expect(frame(down(1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click target"]);
        world.step(PAST_DOUBLE_CLICK_MS);
        expect(frame(down(1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click target"]);
        expect(frame(down(3, 1), pointerAt("pointerUp", 3, 1))).toEqual(["click target"]);
        expect(frame(down(3, 1, PointerButton.Right), pointerAt("pointerUp", 3, 1, PointerButton.Right))).toEqual(["click target", "contextMenu target"]);
        expect(world.resources.get(UiEvents).clicked(target)).toBe(false);
        expect(world.resources.get(UiEvents).clicked(target, PointerButton.Right)).toBe(true);
    });

    test("a right-button click also asks its target for a context menu at the pointer in the root's units; other buttons and releases elsewhere do not", () => {
        const icon = named("icon", [labelled("ic")]);
        const target = button("target", {x: 2, y: 1, width: 6, height: 2}, {click: true}, [icon]);
        const other = button("other", {x: 10, y: 1, width: 4, height: 2});
        root = rootWith("root", {scale: DOUBLE_SCALE}, [target, other]);
        settle();
        expect(frame(down(7, 5, PointerButton.Right), pointerAt("pointerUp", 7, 5, PointerButton.Right))).toEqual(["pointerEnter target", "click target", "contextMenu target"]);
        const request = contextMenuOn(world.resources.get(UiEvents), target)!;
        expect([request.type, request.x, request.y, nameOf(request.origin)]).toEqual(["contextMenu", 3.5, 2.5, "icon"]);
        expect(frame(down(7, 5, PointerButton.Middle), pointerAt("pointerUp", 7, 5, PointerButton.Middle))).toEqual(["click target"]);
        expect(frame(down(7, 5, PointerButton.Right), pointerAt("pointerMove", 22, 5), pointerAt("pointerUp", 22, 5, PointerButton.Right))).toEqual(["pointerLeave target", "pointerEnter other"]);
        expect([contextMenuOn(world.resources.get(UiEvents), target), contextMenuOn(world.resources.get(UiEvents), other)]).toEqual([undefined, undefined]);
    });

    test("a drag target keeps the pointer until release, outside itself and outside every root", () => {
        const slider = button("slider", {x: 0, y: 0, width: 4, height: 1}, {drag: true, click: true});
        root = rootWith("root", {}, [slider]);
        settle();
        expect(frame(down(1, 0))).toEqual(["pointerEnter slider", "press slider"]);
        expect(frame(pointerAt("pointerMove", 20, 5))).toEqual(["pointerLeave slider", "drag slider"]);
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y, drag.origin]).toEqual([19, 5, 20, 5, 0]);
        expect(input.buttonHeld(PointerButton.Left)).toBe(false);
        expect(frame(pointerAt("pointerMove", 22, 6), pointerAt("pointerUp", 22, 6))).toEqual(["drag slider", "release slider"]);
        expect(input.buttonReleased(PointerButton.Left)).toBe(false);
        expect(frame(down(22, 6))).toEqual([]);
        expect(input.buttonPressed(PointerButton.Left)).toBe(true);
    });

    test("disabled interactables get nothing, show as disabled and swallow the events they declare", () => {
        const off = button("off", {x: 1, y: 1, width: 5, height: 2}, {click: true, disabled: true});
        const card = button("card", {x: 0, y: 0, width: 20, height: 6}, {click: true, wheel: true}, [off]);
        root = rootWith("root", {}, [card]);
        settle();
        expect(frame(down(3, 2), pointerAt("pointerUp", 3, 2))).toEqual(["pointerEnter card"]);
        expect(stateOf(off)).toEqual({hovered: true, pressed: false, disabled: true});
        expect(frame(wheel(3, 2, NOTCH))).toEqual(["wheel card"]);
        expect(input.pointerClaimed).toBe(true);
        componentOf(entityManager, off, UiInteractable).disabled = false;
        expect(frame()).toEqual(["pointerEnter off"]);
        expect(frame(down(3, 2), pointerAt("pointerUp", 3, 2))).toEqual(["click off"]);
        expect(stateOf(off).disabled).toBe(false);
        componentOf(entityManager, off, UiInteractable).disabled = true;
        expect(frame()).toEqual(["pointerLeave off"]);
        expect(stateOf(off).disabled).toBe(true);
    });

    test("a captured target destroyed mid-drag gets nothing more, and the UI keeps the pointer until the button is up", () => {
        const slider = button("slider", {x: 0, y: 0, width: 4, height: 1}, {drag: true});
        root = rootWith("root", {}, [slider]);
        settle();
        frame(down(1, 0));
        entityManager.destroyEntity(slider);
        expect(frame(pointerAt("pointerMove", 10, 3))).toEqual([]);
        expect([input.pointerClaimed, input.buttonHeld(PointerButton.Left)]).toEqual([true, false]);
        expect(frame(pointerAt("pointerUp", 12, 3))).toEqual([]);
        expect([input.pointerClaimed, input.buttonReleased(PointerButton.Left)]).toEqual([true, false]);
        expect(frame(down(12, 3))).toEqual([]);
        expect(input.pointerClaimed).toBe(false);
    });

    test("losing focus releases the press target without a click", () => {
        const target = button("target", {x: 0, y: 0, width: 10, height: 3}, {press: true, click: true});
        root = rootWith("root", {}, [target]);
        settle();
        frame(down(1, 1));
        expect(frame({type: "focus", focused: false})).toEqual(["release target"]);
        expect(frame(down(1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["press target", "release target", "click target"]);
    });

    test("the wheel goes to the nearest scroll region, and the game sees none of it", () => {
        const item = named("item", [labelled("item")]);
        const list = named("list", [new UiScroll(), ...placed({x: 0, y: 0, width: 10, height: 4})]);
        attachChildren(entityManager, list, [item]);
        root = rootWith("root", {}, [list]);
        settle();
        expect(frame(wheel(1, 0, -NOTCH))).toEqual(["wheel list"]);
        const event = world.resources.get(UiEvents).of("wheel")[0];
        expect([event.delta, nameOf(event.origin)]).toEqual([-NOTCH, "item"]);
        expect(input.wheelDelta).toBe(0);
        expect(frame(wheel(FAR_FROM_UI, 0, NOTCH))).toEqual([]);
        expect(input.wheelDelta).toBe(NOTCH);
    });

    test("positions are in the target root's UI units and hits snap to the root's units", () => {
        const target = button("target", {x: 2, y: 1, width: 4, height: 2}, {click: true, drag: true});
        root = rootWith("root", {scale: DOUBLE_SCALE}, [target]);
        settle();
        expect(frame(down(3.9, 3), pointerAt("pointerUp", 3.9, 3))).toEqual([]);
        expect(frame(down(5, 3))).toEqual(["pointerEnter target", "press target"]);
        expect([uiEvents()[1].x, uiEvents()[1].y]).toEqual([2.5, 1.5]);
        frame(pointerAt("pointerMove", 9, 4));
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y]).toEqual([2, 0.5, 4.5, 2]);
    });

    test("a scaled subtree is hit where it is drawn, and its events are in the subtree's own units", () => {
        const target = button("target", {x: 4, y: 2, width: 4, height: 2}, {click: true, drag: true});
        const panel = named("panel", [...placed({x: 0, y: 0, width: 20, height: 10}), Object.assign(new UiScale(), {scale: HALF_SCALE})]);
        attachChildren(entityManager, panel, [target]);
        root = rootWith("root", {}, [panel]);
        settle();
        expect(frame(down(1.5, 1), pointerAt("pointerUp", 1.5, 1))).toEqual([]);
        expect(frame(down(3, 1.5))).toEqual(["pointerEnter target", "press target"]);
        expect([uiEvents()[1].x, uiEvents()[1].y]).toEqual([6, 3]);
        frame(pointerAt("pointerMove", 4, 2));
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y]).toEqual([2, 1, 8, 4]);
    });

    test("UiState is written only when a bit changes", () => {
        const target = button("target", {x: 0, y: 0, width: 10, height: 3});
        root = rootWith("root", {}, [target]);
        settle();
        frame(pointerAt("pointerMove", 1, 1));
        const states = new EntityQuery(world, [UiState]);
        const mark = world.changeStamps.advance();
        frame(pointerAt("pointerMove", 2, 1));
        world.step();
        expect(states.stream({read: {state: UiState}}, {filterLastUpdated: mark}).hasAny()).toBe(false);
        frame(pointerAt("pointerMove", FAR_FROM_UI, 1));
        expect(states.stream({read: {state: UiState}}, {filterLastUpdated: mark}).hasAny()).toBe(true);
    });

    test("a node that appears under a still pointer is entered without the pointer moving", () => {
        root = rootWith("root", {}, []);
        settle();
        expect(frame(pointerAt("pointerMove", 1, 1))).toEqual([]);
        attachChildren(entityManager, root, [button("late", {x: 0, y: 0, width: 5, height: 3})]);
        settle();
        expect(frame()).toEqual(["pointerEnter late"]);
    });

    test("a captured drag hears, without the pointer moving, that the node under the still pointer changed, and only once", () => {
        const slider = button("slider", {x: 0, y: 0, width: 4, height: 1}, {drag: true});
        const card = button("card", {x: 10, y: 0, width: 4, height: 1});
        root = rootWith("root", {}, [slider, card]);
        settle();
        const sliderRect = componentOf(entityManager, slider, UiRect), cardRect = componentOf(entityManager, card, UiRect);
        const cardX = cardRect.x + 1, cardY = cardRect.y;
        frame(down(sliderRect.x + 1, sliderRect.y));
        expect(frame(pointerAt("pointerMove", cardX, cardY))).toEqual(["pointerLeave slider", "pointerEnter card", "drag slider"]);
        componentOf(entityManager, card, UiOffset).x += CARD_SHIFT;
        settle();
        expect(frame()).toEqual(["pointerLeave card", "drag slider"]);
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y, drag.origin]).toEqual([0, 0, cardX, cardY, NULL_ENTITY]);
        expect(frame()).toEqual([]);
    });

    test("within lists the events aimed at a node or its subtree", () => {
        const a = button("a", {x: 0, y: 0, width: 5, height: 3});
        const panel = named("panel", [new UiLayout()]);
        attachChildren(entityManager, panel, [a]);
        const b = button("b", {x: 6, y: 0, width: 5, height: 3});
        root = rootWith("root", {}, [panel, b]);
        settle();
        frame(down(1, 1), pointerAt("pointerUp", 1, 1));
        const events = world.resources.get(UiEvents);
        expect(events.within(panel).map(event => `${event.type} ${nameOf(event.target)}`)).toEqual(["pointerEnter a", "click a"]);
        expect(events.within(b)).toEqual([]);
        expect(events.of("click").map(event => nameOf(event.target))).toEqual(["a"]);
    });
});

describe("UiPointerSystem and the Input claim", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiPointerSystem);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    function rootOf(blocksGameInput: boolean, children: readonly Entity[]): Entity {
        const entity = entityManager.createEntity("root", [...rootSettingComponents({blocksGameInput}), new UiLayout()]);
        attachChildren(entityManager, entity, children);
        return entity;
    }

    test("a press on a UI button hides the pointer from the game, a key still drives a shared action, raw events stay", () => {
        input.useInputMap(inputMapOf({fire: {keys: [Key.Space], buttons: [PointerButton.Left]}, aim: {buttons: [PointerButton.Left]}}));
        const fire = input.action("fire"), aim = input.action("aim");
        rootOf(false, [entityManager.createEntity("button", [...placed({x: 0, y: 0, width: 5, height: 3}), filled(), interactable({click: true})])]);
        world.step();
        frame(down(1, 1), {type: "keyDown", key: Key.Space, repeat: false, ...NO_MODIFIERS});
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left), input.buttonHeld(PointerButton.Left)]).toEqual([true, false, false]);
        expect([input.actionPressed(fire), input.actionHeld(fire), input.actionPressed(aim), input.actionHeld(aim)]).toEqual([true, true, false, false]);
        expect(input.events.map(event => event.type)).toEqual(["pointerDown", "keyDown"]);
        frame(pointerAt("pointerUp", 1, 1));
        expect([input.buttonReleased(PointerButton.Left), input.actionReleased(aim), input.actionHeld(fire)]).toEqual([false, false, true]);
    });

    test("a press outside the UI reaches the game, and a gesture the game began stays the game's over UI", () => {
        rootOf(false, [entityManager.createEntity("button", [...placed({x: 0, y: 0, width: 5, height: 3}), filled(), interactable({click: true})])]);
        world.step();
        frame(down(FAR_FROM_UI, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left)]).toEqual([false, true]);
        frame(pointerAt("pointerMove", 1, 1));
        expect([input.pointerClaimed, input.buttonHeld(PointerButton.Left)]).toEqual([false, true]);
        frame(pointerAt("pointerUp", 1, 1));
        expect([input.pointerClaimed, input.buttonReleased(PointerButton.Left)]).toEqual([false, true]);
        expect(world.resources.get(UiEvents).of("click")).toEqual([]);
        frame();
        expect(input.pointerClaimed).toBe(true);
    });

    test("a root that blocks game input claims the pointer over its drawn nodes only", () => {
        const panel = (): Entity => entityManager.createEntity("panel", [...placed({x: 0, y: 0, width: 5, height: 3}), filled()]);
        rootOf(true, [panel()]);
        world.step();
        frame(down(1, 1), pointerAt("pointerUp", 1, 1));
        expect(input.pointerClaimed).toBe(true);
        frame(down(FAR_FROM_UI, 1), pointerAt("pointerUp", FAR_FROM_UI, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left)]).toEqual([false, true]);
    });

    test("UiBlocksGameInput on a non-UI ancestor blocks game input over the roots under it, and removing it lets presses through", () => {
        const blocker = entityManager.createEntity("blocker", [new UiBlocksGameInput()]);
        attachChildren(entityManager, blocker, [rootOf(false, [entityManager.createEntity("panel", [...placed({x: 0, y: 0, width: 5, height: 3}), filled()])])]);
        world.step();
        frame(down(1, 1), pointerAt("pointerUp", 1, 1));
        expect(input.pointerClaimed).toBe(true);
        entityManager.removeComponent(blocker, UiBlocksGameInput);
        world.step();
        frame(down(1, 1), pointerAt("pointerUp", 1, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left)]).toEqual([false, true]);
    });

    test("a touch that misses every interactive node passes its tap through and leaves the focus, even over a blocking root", () => {
        input.useInputMap(inputMapOf({confirm: {taps: true}}));
        const confirm = input.action("confirm");
        rootOf(true, [entityManager.createEntity("panel", [...placed({x: 0, y: 0, width: 5, height: 3}), filled()])]);
        world.step();
        frame(touchDown(1, 1));
        expect([input.pointerClaimed, input.tapped, input.actionPressed(confirm)]).toEqual([true, true, true]);
        expect(world.resources.get(UiPointerDowns).origins).toEqual([]);
    });

    test("a touch on a button claims its tap and records its press like a click", () => {
        input.useInputMap(inputMapOf({confirm: {taps: true}}));
        const confirm = input.action("confirm");
        rootOf(false, [entityManager.createEntity("button", [...placed({x: 0, y: 0, width: 5, height: 3}), filled(), interactable({click: true})])]);
        world.step();
        frame(touchDown(1, 1));
        expect([input.tapped, input.actionPressed(confirm)]).toEqual([false, false]);
        expect(world.resources.get(UiPointerDowns).origins.length).toBe(1);
    });

    test("a root that does not block game input lets a press on a plain panel through", () => {
        const panel = entityManager.createEntity("panel", [...placed({x: 0, y: 0, width: 5, height: 3}), filled()]);
        rootOf(false, [panel]);
        world.step();
        frame(down(1, 1), pointerAt("pointerUp", 1, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left)]).toEqual([false, true]);
        expect(componentOf(entityManager, panel, UiState).hovered).toBe(true);
    });
});

describe("UiPointerSystem pointer shapes", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let host: MemoryUiHost;

    function frame(...events: InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
    }

    function textField(placement: Placement, extra: readonly Component[] = []): Entity {
        return entityManager.createEntity("field", [new UiTextField(), ...placed(placement), ...extra]);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiPointerSystem);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const button = entityManager.createEntity("button", [...placed({x: 0, y: 0, width: 5, height: 2}), filled(), interactable({click: true})]);
        const off = entityManager.createEntity("off", [...placed({x: 6, y: 0, width: 5, height: 2}), filled(), interactable({click: true, disabled: true})]);
        const offField = textField({x: 12, y: 3, width: 6, height: 1}, [interactable({disabled: true})]);
        const root = entityManager.createEntity("root", [new UiLayout()]);
        attachChildren(entityManager, root, [button, off, textField({x: 12, y: 0, width: 6, height: 1}), offField]);
        world.step();
    });

    test("the shape is text over an enabled field, pointer over an enabled clickable, default elsewhere, and is sent only when it changes", () => {
        frame(pointerAt("pointerMove", 1, 1));
        frame(pointerAt("pointerMove", 2, 1));
        frame(pointerAt("pointerMove", 7, 1));
        frame(pointerAt("pointerMove", 13, 0));
        frame(pointerAt("pointerMove", 14, 0));
        frame(pointerAt("pointerMove", 13, 3));
        frame(pointerAt("pointerMove", FAR_FROM_UI, 10));
        frame(pointerAt("pointerMove", 1, 0));
        expect(host.pointerShapes).toEqual(["pointer", "default", "text", "default", "pointer"]);
    });

    test("a drag that starts in a field keeps the text shape until the button is released", () => {
        frame(pointerAt("pointerMove", 13, 0));
        frame(down(13, 0));
        frame(pointerAt("pointerMove", FAR_FROM_UI, 10));
        frame(pointerAt("pointerMove", 2, 1));
        expect(host.pointerShapes).toEqual(["text"]);
        frame(pointerAt("pointerUp", 2, 1));
        expect(host.pointerShapes).toEqual(["text", "pointer"]);
    });

    test("disabling the pointer system restores the default shape", () => {
        frame(pointerAt("pointerMove", 1, 1));
        world.getOrCreateSystem(UiPointerSystem).enabled = false;
        expect(host.pointerShapes).toEqual(["pointer", "default"]);
    });
});
