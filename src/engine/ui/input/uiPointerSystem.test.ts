import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {ALT, attachChildren, componentOf, createUiTestWorld, fixedSize, labelled, pointerAt, scaled, sortedAt, stepWith, wheelAt} from "../../testing/uiTestRig";
import {touchDown, touchUp} from "../../testing/inputEvents";
import {EntityQuery, NULL_ENTITY} from "../../core";
import {RootSystemGroup} from "../../core/rootSystemGroup";
import type {Component, Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {inputMapOf} from "../../input/inputMapDefinitions";
import {UiPointerDowns} from "./uiPointerDowns";
import {InputSystem} from "../../input/inputSystem";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Color} from "../../rendering/color";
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
import {POINTER_NODE_ACCEPTS_PRESS, POINTER_NODE_DECLARES_DRAG, POINTER_NODE_DECLARES_PRESS, POINTER_NODE_DECLARES_WHEEL, POINTER_SCROLLBAR_ACCEPTS} from "./uiPointerNodes";
import {DOUBLE_CLICK_MAX_INTERVAL_MS, UiPointerSystem} from "./uiPointerSystem";
import {UiBlocksGameInput} from "./uiBlocksGameInput";
import {UiRect} from "../node/uiRect";
import {TOUCH_RECT_FIELDS, UiTouchTargets} from "./uiTouchTargets";
import {UiScroll} from "../node/uiScroll";
import {UI_FOCUS_STATE_BITS, UI_POINTER_STATE_BITS, UI_STATE_DISABLED, UI_STATE_FOCUSED, UI_STATE_FOCUS_VISIBLE, UI_STATE_HOVERED, UI_STATE_PRESSED, UiState} from "../node/uiState";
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

type Placement = readonly [x: number, y: number, width: number, height: number];

function interactable(interest: Partial<UiInteractable>): UiInteractable {
    return Object.assign(new UiInteractable(), {click: false}, interest);
}

function placed([x, y, width, height]: Placement): Component[] {
    return [Object.assign(new UiOffset(), {x, y}), fixedSize(width, height)];
}

function filled(): UiBox {
    return Object.assign(new UiBox(), {background: TextColor.BLUE});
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
        stepWith(world, events);
        return uiEvents().map(event => `${event.type} ${nameOf(event.target)}`);
    }

    function stateOf(entity: Entity): {hovered: boolean, pressed: boolean, disabled: boolean} {
        const state = componentOf(entityManager, entity, UiState);
        return {hovered: state.hovered, pressed: state.pressed, disabled: state.disabled};
    }

    function rootWith(name: string, children: readonly Entity[], ...components: readonly Component[]): Entity {
        const entity = named(name, [...components, new UiLayout()]);
        attachChildren(entityManager, entity, children);
        world.step();
        return entity;
    }

    function button(name: string, placement: Placement, interest: Partial<UiInteractable> = {click: true}, children: readonly Entity[] = []): Entity {
        const entity = named(name, [...placed(placement), filled(), interactable(interest), Object.assign(new UiLayout(), {paddingLeft: 1, paddingTop: 1, align: "start"})]);
        if (children.length > 0) attachChildren(entityManager, entity, children);
        return entity;
    }

    beforeEach(() => {
        names.clear();
        ({world, entityManager} = createUiTestWorld([UiPointerSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
    });

    test("the UI input group runs right after InputSystem, before any game system", () => {
        const systems = world.getOrCreateSystem(RootSystemGroup).systems;
        expect(systems[0]).toBeInstanceOf(InputSystem);
        expect(systems[1]).toBeInstanceOf(UiInputSystemGroup);
    });

    test("the combined flag constants, written as literals so bundles can drop their modules, are the unions they name", () => {
        expect(UI_FOCUS_STATE_BITS).toBe(UI_STATE_FOCUSED | UI_STATE_FOCUS_VISIBLE);
        expect(POINTER_SCROLLBAR_ACCEPTS).toBe(POINTER_NODE_DECLARES_PRESS | POINTER_NODE_DECLARES_DRAG | POINTER_NODE_DECLARES_WHEEL);
        expect(UI_POINTER_STATE_BITS).toBe(UI_STATE_HOVERED | UI_STATE_PRESSED | UI_STATE_DISABLED);
        expect(POINTER_NODE_ACCEPTS_PRESS).toBe(POINTER_NODE_DECLARES_PRESS | POINTER_NODE_DECLARES_DRAG);
    });

    test("tells where a touch belongs to the interface: on parts to tap, switched off or not, and all over a root that blocks the game's input", () => {
        const rects = (): number[][] => {
            frame();
            frame();
            const values = world.resources.get(UiTouchTargets).rects;
            return Array.from({length: values.length / TOUCH_RECT_FIELDS}, (_, index) => values.slice(index * TOUCH_RECT_FIELDS, (index + 1) * TOUCH_RECT_FIELDS).map((value, field) => Math.round(value * (field % 2 === 0 ? SCREEN_WIDTH : SCREEN_HEIGHT) * 100) / 100));
        };
        rootWith("labels", [named("label", [labelled("HELLO")])]);
        expect(rects()).toEqual([]);
        const ok = button("ok", [2, 2, 10, 3]), hud = rootWith("hud", [ok]);
        expect(rects()).toEqual([[2, 2, 10, 3]]);
        entityManager.setComponent(ok, interactable({click: true, disabled: true}));
        expect(rects()).toEqual([[2, 2, 10, 3]]);
        entityManager.setEnabledState(hud, false);
        expect(rects()).toEqual([]);
        rootWith("menu", [], new UiBlocksGameInput());
        expect(rects()).toEqual([[0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]]);
    });

    test("the deepest drawn node under the pointer is the origin, and a click bubbles to the nearest clickable ancestor", () => {
        const ok = named("okLabel", [labelled("OK")]);
        const okButton = button("ok", [2, 2, 10, 3], {click: true}, [ok]);
        root = rootWith("root", [okButton]);
        expect(frame(pointerAt("pointerDown", 3, 3), pointerAt("pointerUp", 3, 3))).toEqual(["pointerEnter ok", "click ok"]);
        const click = uiEvents()[1];
        expect([nameOf(click.origin), click.x, click.y]).toEqual(["okLabel", 3, 3]);
        expect(frame(pointerAt("pointerDown", 5, 4), pointerAt("pointerUp", 5, 4)).at(-1)).toBe("click ok");
        expect(nameOf(uiEvents().at(-1)!.origin)).toBe("ok");
    });

    test("an image and an empty text with a background are drawn, so each is the origin of a click on it, and a UiImage without an image is not", () => {
        const icon = named("icon", [Object.assign(new UiImage(), {image: SpriteImage.solid(4, 2, Color.hex("#ffffff"))}), ...placed([0, 0, 4, 1])]);
        const blank = named("blank", [new UiImage(), ...placed([5, 0, 3, 1])]);
        const swatch = named("swatch", [Object.assign(new UiText(), {background: TextColor.BLUE}), ...placed([0, 1, 3, 1])]);
        const target = named("target", [...placed([0, 0, 10, 3]), interactable({click: true})]);
        attachChildren(entityManager, target, [icon, blank, swatch]);
        root = rootWith("root", [target]);
        const originAt = (x: number, y: number) => {
            frame(pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y));
            return nameOf(uiEvents().at(-1)!.origin);
        };
        expect([originAt(1, 0), originAt(5, 0), originAt(1, 1)]).toEqual(["icon", "target", "swatch"]);
    });

    test("a node's clip rect bounds where it can be hit", () => {
        const wide = button("wide", [0, 0, 12, 1]);
        const clipper = named("clipper", [Object.assign(new UiLayout(), {clip: true, align: "start"}), ...placed([0, 0, 6, 3])]);
        attachChildren(entityManager, clipper, [wide]);
        root = rootWith("root", [clipper]);
        expect(frame(pointerAt("pointerDown", 8, 0), pointerAt("pointerUp", 8, 0))).toEqual([]);
        expect(frame(pointerAt("pointerDown", 5, 0), pointerAt("pointerUp", 5, 0))).toEqual(["pointerEnter wide", "click wide"]);
    });

    test("roots hit in reverse sort order and their undrawn areas let the pointer through to the roots below", () => {
        const front = button("front", [5, 0, 10, 3]);
        rootWith("frontRoot", [front], sortedAt(1));
        const back = button("back", [0, 0, 10, 3]);
        rootWith("backRoot", [back], sortedAt(0));
        expect(frame(pointerAt("pointerDown", 6, 1), pointerAt("pointerUp", 6, 1))).toEqual(["pointerEnter front", "click front"]);
        expect(frame(pointerAt("pointerDown", 2, 1), pointerAt("pointerUp", 2, 1))).toEqual(["pointerLeave front", "pointerEnter back", "click back"]);
    });

    test("UiHitTest always makes an undrawn node catch the pointer, and never lets it through a node and everything inside", () => {
        const back = button("back", [0, 0, 10, 3]);
        rootWith("backRoot", [back], sortedAt(0));
        const blocker = named("blocker", [...placed([0, 0, 4, 3]), Object.assign(new UiHitTest(), {mode: "always"})]);
        rootWith("blockerRoot", [blocker], sortedAt(1));
        const glassButton = button("glassButton", [0, 0, 2, 1]);
        const glass = named("glass", [...placed([5, 0, 5, 3]), filled(), Object.assign(new UiHitTest(), {mode: "never"})]);
        attachChildren(entityManager, glass, [glassButton]);
        rootWith("glassRoot", [glass], sortedAt(2));
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual([]);
        expect(frame(pointerAt("pointerDown", 6, 0), pointerAt("pointerUp", 6, 0))).toEqual(["pointerEnter back", "click back"]);
    });

    describe("a button with a touch reach", () => {
        const REACH = {touchReachX: 2, touchReachY: 1};

        function reaching(name: string, placement: Placement, interest: Partial<UiInteractable> = {click: true}): Entity {
            const entity = button(name, placement, interest);
            entityManager.addComponent(entity, Object.assign(new UiHitTest(), REACH));
            return entity;
        }

        function tapped(x: number, y: number): string[] {
            return frame(touchDown(x, y), touchUp(x, y)).filter(event => event.startsWith("click"));
        }

        test("takes a tap next to it, over the panel it stands on, but no click of a mouse", () => {
            const panel = named("panel", [...placed([0, 0, 30, 10]), filled()]);
            attachChildren(entityManager, panel, [reaching("save", [4, 3, 6, 1])]);
            rootWith("root", [panel]);
            expect(frame(pointerAt("pointerDown", 3, 3), pointerAt("pointerUp", 3, 3))).toEqual([]);
            expect([tapped(2, 3), tapped(11, 4), tapped(6, 2)]).toEqual([["click save"], ["click save"], ["click save"]]);
            expect([tapped(1, 3), tapped(12, 3), tapped(6, 5)]).toEqual([[], [], []]);
        });

        test("leaves a tap on another button to that button, and one between two to the nearer", () => {
            rootWith("root", [reaching("left", [0, 0, 4, 1]), reaching("right", [7, 0, 4, 1]), button("plain", [0, 1, 4, 1])]);
            expect([tapped(2, 1), tapped(4, 0), tapped(6, 0)]).toEqual([["click plain"], ["click left"], ["click right"]]);
        });

        test("takes none when it is disabled or behind something in front", () => {
            rootWith("back", [reaching("covered", [0, 0, 4, 1]), reaching("off", [10, 0, 4, 1], {click: true, disabled: true})], sortedAt(0));
            rootWith("front", [named("cover", [...placed([4, 0, 3, 1]), filled()])], sortedAt(1));
            expect([tapped(4, 0), tapped(15, 0)]).toEqual([[], []]);
        });
    });

    test("each event goes to the nearest ancestor of the origin that declared interest in it", () => {
        const text = named("text", [labelled("go")]);
        const inner = button("inner", [1, 1, 6, 3], {press: true}, [text]);
        const card = button("card", [0, 0, 20, 8], {click: true}, [inner]);
        root = rootWith("root", [card]);
        expect(frame(pointerAt("pointerDown", 3, 3), pointerAt("pointerUp", 3, 3))).toEqual(["pointerEnter card", "pointerEnter inner", "press inner", "release inner", "click card"]);
        const press = uiEvents()[2];
        expect([nameOf(press.target), nameOf(press.origin)]).toEqual(["inner", "text"]);
    });

    test("pointerEnter and pointerLeave follow the hover path, and hovered marks every node on it", () => {
        const aLabel = named("aLabel", [labelled("a")]);
        const a = button("a", [0, 0, 5, 3], {click: true}, [aLabel]);
        const b = button("b", [6, 0, 5, 3]);
        root = rootWith("root", [a, b]);
        expect(frame(pointerAt("pointerMove", 1, 1))).toEqual(["pointerEnter a"]);
        expect([stateOf(aLabel).hovered, stateOf(a).hovered, stateOf(root).hovered, stateOf(b).hovered]).toEqual([true, true, true, false]);
        expect(frame(pointerAt("pointerMove", 0, 0))).toEqual([]);
        expect(stateOf(aLabel).hovered).toBe(false);
        expect(frame(pointerAt("pointerMove", 7, 1))).toEqual(["pointerLeave a", "pointerEnter b"]);
        expect(frame(pointerAt("pointerMove", FAR_FROM_UI, 1))).toEqual(["pointerLeave b"]);
        expect([stateOf(a).hovered, stateOf(b).hovered, stateOf(root).hovered]).toEqual([false, false, false]);
    });

    test("a press and a release over different targets is no click; the press target still gets its release", () => {
        const a = button("a", [0, 0, 5, 3], {press: true, click: true});
        const b = button("b", [6, 0, 5, 3], {press: true, click: true});
        root = rootWith("root", [a, b]);
        expect(frame(pointerAt("pointerDown", 1, 1))).toEqual(["pointerEnter a", "press a"]);
        expect([stateOf(a).pressed, stateOf(root).pressed, stateOf(b).pressed]).toEqual([true, true, false]);
        expect(frame(pointerAt("pointerMove", 7, 1), pointerAt("pointerUp", 7, 1))).toEqual(["pointerLeave a", "pointerEnter b", "release a"]);
        expect(nameOf(uiEvents()[2].origin)).toBe("b");
        expect([stateOf(a).pressed, stateOf(root).pressed]).toEqual([false, false]);
    });

    test("a second click on the same target soon enough and near enough is a double click", () => {
        const target = button("target", [0, 0, 10, 3]);
        root = rootWith("root", [target]);
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["pointerEnter target", "click target"]);
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click target", "doubleClick target"]);
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click target"]);
        world.step(PAST_DOUBLE_CLICK_MS);
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["click target"]);
        expect(frame(pointerAt("pointerDown", 3, 1), pointerAt("pointerUp", 3, 1))).toEqual(["click target"]);
        expect(frame(pointerAt("pointerDown", 3, 1, PointerButton.Right), pointerAt("pointerUp", 3, 1, PointerButton.Right))).toEqual(["click target", "contextMenu target"]);
        expect(world.resources.get(UiEvents).clicked(target)).toBe(false);
        expect(world.resources.get(UiEvents).clicked(target, PointerButton.Right)).toBe(true);
    });

    test("a right-button click also asks its target for a context menu at the pointer in the root's units; other buttons and releases elsewhere do not", () => {
        const icon = named("icon", [labelled("ic")]);
        const target = button("target", [2, 1, 6, 2], {click: true}, [icon]);
        const other = button("other", [10, 1, 4, 2]);
        root = rootWith("root", [target, other], scaled(DOUBLE_SCALE));
        expect(frame(pointerAt("pointerDown", 7, 5, PointerButton.Right), pointerAt("pointerUp", 7, 5, PointerButton.Right))).toEqual(["pointerEnter target", "click target", "contextMenu target"]);
        const request = contextMenuOn(world.resources.get(UiEvents), target)!;
        expect([request.type, request.x, request.y, nameOf(request.origin)]).toEqual(["contextMenu", 3.5, 2.5, "icon"]);
        expect(frame(pointerAt("pointerDown", 7, 5, PointerButton.Middle), pointerAt("pointerUp", 7, 5, PointerButton.Middle))).toEqual(["click target"]);
        expect(frame(pointerAt("pointerDown", 7, 5, PointerButton.Right), pointerAt("pointerMove", 22, 5), pointerAt("pointerUp", 22, 5, PointerButton.Right))).toEqual(["pointerLeave target", "pointerEnter other"]);
        expect([contextMenuOn(world.resources.get(UiEvents), target), contextMenuOn(world.resources.get(UiEvents), other)]).toEqual([undefined, undefined]);
    });

    test("a drag target keeps the pointer until release, outside itself and outside every root", () => {
        const slider = button("slider", [0, 0, 4, 1], {drag: true, click: true});
        root = rootWith("root", [slider]);
        expect(frame(pointerAt("pointerDown", 1, 0))).toEqual(["pointerEnter slider", "press slider"]);
        expect(frame(pointerAt("pointerMove", 20, 5))).toEqual(["pointerLeave slider", "drag slider"]);
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y, drag.origin]).toEqual([19, 5, 20, 5, 0]);
        expect(input.buttonHeld(PointerButton.Left)).toBe(false);
        expect([frame({...pointerAt("pointerMove", 21, 6), ...ALT}), world.resources.get(UiEvents).of("drag").map(({alt, shift}) => [alt, shift])]).toEqual([["drag slider"], [[true, false]]]);
        expect(frame(pointerAt("pointerMove", 22, 6), pointerAt("pointerUp", 22, 6))).toEqual(["drag slider", "release slider"]);
        expect(input.buttonReleased(PointerButton.Left)).toBe(false);
        expect(frame(pointerAt("pointerDown", 22, 6))).toEqual([]);
        expect(input.buttonPressed(PointerButton.Left)).toBe(true);
    });

    test("disabled interactables get nothing, show as disabled and swallow the events they declare", () => {
        const off = button("off", [1, 1, 5, 2], {click: true, disabled: true});
        const card = button("card", [0, 0, 20, 6], {click: true, wheel: true}, [off]);
        root = rootWith("root", [card]);
        expect(frame(pointerAt("pointerDown", 3, 2), pointerAt("pointerUp", 3, 2))).toEqual(["pointerEnter card"]);
        expect(stateOf(off)).toEqual({hovered: true, pressed: false, disabled: true});
        expect(frame(wheelAt(3, 2, NOTCH))).toEqual(["wheel card"]);
        expect(input.pointerClaimed).toBe(true);
        componentOf(entityManager, off, UiInteractable).disabled = false;
        expect(frame()).toEqual(["pointerEnter off"]);
        expect(frame(pointerAt("pointerDown", 3, 2), pointerAt("pointerUp", 3, 2))).toEqual(["click off"]);
        expect(stateOf(off).disabled).toBe(false);
        componentOf(entityManager, off, UiInteractable).disabled = true;
        expect(frame()).toEqual(["pointerLeave off"]);
        expect(stateOf(off).disabled).toBe(true);
    });

    test("a captured target destroyed mid-drag gets nothing more, and the UI keeps the pointer until the button is up", () => {
        const slider = button("slider", [0, 0, 4, 1], {drag: true});
        root = rootWith("root", [slider]);
        frame(pointerAt("pointerDown", 1, 0));
        entityManager.destroyEntity(slider);
        expect(frame(pointerAt("pointerMove", 10, 3))).toEqual([]);
        expect([input.pointerClaimed, input.buttonHeld(PointerButton.Left)]).toEqual([true, false]);
        expect(frame(pointerAt("pointerUp", 12, 3))).toEqual([]);
        expect([input.pointerClaimed, input.buttonReleased(PointerButton.Left)]).toEqual([true, false]);
        expect(frame(pointerAt("pointerDown", 12, 3))).toEqual([]);
        expect(input.pointerClaimed).toBe(false);
    });

    test("losing focus releases the press target without a click", () => {
        const target = button("target", [0, 0, 10, 3], {press: true, click: true});
        root = rootWith("root", [target]);
        frame(pointerAt("pointerDown", 1, 1));
        expect(frame({type: "focus", focused: false})).toEqual(["release target"]);
        expect(frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1))).toEqual(["press target", "release target", "click target"]);
    });

    test("the wheel goes to the nearest scroll region, and the game sees none of it", () => {
        const item = named("item", [labelled("item")]);
        const list = named("list", [new UiScroll(), ...placed([0, 0, 10, 4])]);
        attachChildren(entityManager, list, [item]);
        root = rootWith("root", [list]);
        expect(frame(wheelAt(1, 0, -NOTCH))).toEqual(["wheel list"]);
        const event = world.resources.get(UiEvents).of("wheel")[0];
        expect([event.delta, nameOf(event.origin)]).toEqual([-NOTCH, "item"]);
        expect(input.wheelDelta).toBe(0);
        expect(frame(wheelAt(FAR_FROM_UI, 0, NOTCH))).toEqual([]);
        expect(input.wheelDelta).toBe(NOTCH);
    });

    test("a scaled subtree is hit where it is drawn, and its events are in the subtree's own units", () => {
        const target = button("target", [4, 2, 4, 2], {click: true, drag: true});
        const panel = named("panel", [...placed([0, 0, 20, 10]), scaled(HALF_SCALE)]);
        attachChildren(entityManager, panel, [target]);
        root = rootWith("root", [panel]);
        expect(frame(pointerAt("pointerDown", 1.5, 1), pointerAt("pointerUp", 1.5, 1))).toEqual([]);
        expect(frame(pointerAt("pointerDown", 3, 1.5))).toEqual(["pointerEnter target", "press target"]);
        expect([uiEvents()[1].x, uiEvents()[1].y]).toEqual([6, 3]);
        frame(pointerAt("pointerMove", 4, 2));
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y]).toEqual([2, 1, 8, 4]);
    });

    test("UiState is written only when a bit changes", () => {
        const target = button("target", [0, 0, 10, 3]);
        root = rootWith("root", [target]);
        frame(pointerAt("pointerMove", 1, 1));
        const states = new EntityQuery(world, [UiState]);
        const mark = world.changeStamps.advance();
        frame(pointerAt("pointerMove", 2, 1));
        world.step();
        expect(states.stream({read: {state: UiState}}, {filterLastUpdated: mark}).hasAny()).toBe(false);
        frame(pointerAt("pointerMove", FAR_FROM_UI, 1));
        expect(states.stream({read: {state: UiState}}, {filterLastUpdated: mark}).hasAny()).toBe(true);
    });

    test("a captured drag hears, without the pointer moving, that the node under the still pointer changed, and only once", () => {
        const slider = button("slider", [0, 0, 4, 1], {drag: true});
        const card = button("card", [10, 0, 4, 1]);
        root = rootWith("root", [slider, card]);
        const sliderRect = componentOf(entityManager, slider, UiRect), cardRect = componentOf(entityManager, card, UiRect);
        const cardX = cardRect.x + 1, cardY = cardRect.y;
        frame(pointerAt("pointerDown", sliderRect.x + 1, sliderRect.y));
        expect(frame(pointerAt("pointerMove", cardX, cardY))).toEqual(["pointerLeave slider", "pointerEnter card", "drag slider"]);
        componentOf(entityManager, card, UiOffset).x += CARD_SHIFT;
        world.step();
        expect(frame()).toEqual(["pointerLeave card", "drag slider"]);
        const drag = world.resources.get(UiEvents).of("drag")[0];
        expect([drag.dx, drag.dy, drag.x, drag.y, drag.origin]).toEqual([0, 0, cardX, cardY, NULL_ENTITY]);
        expect(frame()).toEqual([]);
    });

    test("within lists the events aimed at a node or its subtree", () => {
        const a = button("a", [0, 0, 5, 3]);
        const panel = named("panel", [new UiLayout()]);
        attachChildren(entityManager, panel, [a]);
        const b = button("b", [6, 0, 5, 3]);
        root = rootWith("root", [panel, b]);
        frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1));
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
        stepWith(world, events);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiPointerSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
    });

    function clickablePanel(): Entity {
        return entityManager.createEntity("button", [...placed([0, 0, 5, 3]), filled(), interactable({click: true})]);
    }

    function rootOf(blocksGameInput: boolean, children: readonly Entity[]): Entity {
        const entity = entityManager.createEntity("root", [new UiLayout(), ...(blocksGameInput ? [new UiBlocksGameInput()] : [])]);
        attachChildren(entityManager, entity, children);
        return entity;
    }

    test("a press on a UI button hides the pointer from the game, a key still drives a shared action, raw events stay", () => {
        input.useInputMap(inputMapOf({fire: {keys: [Key.Space], buttons: [PointerButton.Left]}, aim: {buttons: [PointerButton.Left]}}));
        const fire = input.action("fire"), aim = input.action("aim");
        rootOf(false, [clickablePanel()]);
        world.step();
        frame(pointerAt("pointerDown", 1, 1), {type: "keyDown", key: Key.Space, repeat: false, ...NO_MODIFIERS});
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left), input.buttonHeld(PointerButton.Left)]).toEqual([true, false, false]);
        expect([input.actionPressed(fire), input.actionHeld(fire), input.actionPressed(aim), input.actionHeld(aim)]).toEqual([true, true, false, false]);
        expect(input.events.map(event => event.type)).toEqual(["pointerDown", "keyDown"]);
        frame(pointerAt("pointerUp", 1, 1));
        expect([input.buttonReleased(PointerButton.Left), input.actionReleased(aim), input.actionHeld(fire)]).toEqual([false, false, true]);
    });

    test("a press outside the UI reaches the game, and a gesture the game began stays the game's over UI", () => {
        rootOf(false, [clickablePanel()]);
        world.step();
        frame(pointerAt("pointerDown", FAR_FROM_UI, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left)]).toEqual([false, true]);
        frame(pointerAt("pointerMove", 1, 1));
        expect([input.pointerClaimed, input.buttonHeld(PointerButton.Left)]).toEqual([false, true]);
        frame(pointerAt("pointerUp", 1, 1));
        expect([input.pointerClaimed, input.buttonReleased(PointerButton.Left)]).toEqual([false, true]);
        expect(world.resources.get(UiEvents).of("click")).toEqual([]);
        frame();
        expect(input.pointerClaimed).toBe(true);
    });

    test("a root that blocks game input claims the pointer over its drawn nodes only, and one that does not lets a press on a plain panel through", () => {
        const panel = entityManager.createEntity("panel", [...placed([0, 0, 5, 3]), filled()]);
        const root = rootOf(true, [panel]);
        world.step();
        frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1));
        expect(input.pointerClaimed).toBe(true);
        frame(pointerAt("pointerDown", FAR_FROM_UI, 1), pointerAt("pointerUp", FAR_FROM_UI, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left)]).toEqual([false, true]);
        entityManager.removeComponent(root, UiBlocksGameInput);
        world.step();
        frame(pointerAt("pointerDown", 1, 1), pointerAt("pointerUp", 1, 1));
        expect([input.pointerClaimed, input.buttonPressed(PointerButton.Left), componentOf(entityManager, panel, UiState).hovered]).toEqual([false, true, true]);
    });

    test("a touch that misses every interactive node passes its tap through and leaves the focus, even over a blocking root", () => {
        input.useInputMap(inputMapOf({confirm: {taps: true}}));
        const confirm = input.action("confirm");
        rootOf(true, [entityManager.createEntity("panel", [...placed([0, 0, 5, 3]), filled()])]);
        world.step();
        frame(touchDown(1, 1));
        expect([input.pointerClaimed, input.tapped, input.actionPressed(confirm)]).toEqual([true, true, true]);
        expect(world.resources.get(UiPointerDowns).origins).toEqual([]);
    });

    test("a touch on a button claims its tap and records its press like a click", () => {
        input.useInputMap(inputMapOf({confirm: {taps: true}}));
        const confirm = input.action("confirm");
        rootOf(false, [clickablePanel()]);
        world.step();
        frame(touchDown(1, 1));
        expect([input.tapped, input.actionPressed(confirm)]).toEqual([false, false]);
        expect(world.resources.get(UiPointerDowns).origins.length).toBe(1);
    });
});

describe("UiPointerSystem pointer shapes", () => {
    let world: World;
    let entityManager: EntityManager;
    let host: MemoryUiHost;

    function frame(...events: InputEvent[]): void {
        stepWith(world, events);
    }

    function textField(placement: Placement, extra: readonly Component[] = []): Entity {
        return entityManager.createEntity("field", [new UiTextField(), ...placed(placement), ...extra]);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiPointerSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        const button = entityManager.createEntity("button", [...placed([0, 0, 5, 2]), filled(), interactable({click: true})]);
        const off = entityManager.createEntity("off", [...placed([6, 0, 5, 2]), filled(), interactable({click: true, disabled: true})]);
        const offField = textField([12, 3, 6, 1], [interactable({disabled: true})]);
        const root = entityManager.createEntity("root", [new UiLayout()]);
        attachChildren(entityManager, root, [button, off, textField([12, 0, 6, 1]), offField]);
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
        frame(pointerAt("pointerDown", 13, 0));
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
