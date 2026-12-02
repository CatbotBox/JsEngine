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
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiOffset} from "../node/uiOffset";
import {UiPopup} from "./uiPopup";
import {closeUiPopupChain} from "./uiPopupChain";
import {closeUiPopup, EMITS_CANCEL, WITHOUT_CANCEL} from "./uiPopupClose";
import {UI_POPUP_MENU_SYSTEMS} from "./uiPopupMenuSystems";
import {UiPopupSidePlacementSystem} from "./uiPopupSidePlacementSystem";
import {UI_POPUP_SYSTEMS} from "./uiPopupSystems";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const BUTTON_WIDTH = 6;
const BUTTON_HEIGHT = 1;
const POPUP_WIDTH = 10;
const POPUP_HEIGHT = 3;
const ANCHOR_X = 2;
const ANCHOR_Y = 1;
const OTHER_X = 25;
const EMPTY_X = 35;
const EMPTY_Y = 10;
const TYPED_TEXT = "ab";
const WATCHED_EVENTS: ReadonlySet<string> = new Set(["cancel", "click"]);

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function pointer(type: "pointerDown" | "pointerUp", x: number, y: number): InputEvent {
    return {type, button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

interface MenuChain {
    readonly menu: Entity;
    readonly opener: Entity;
    readonly plain: Entity;
    readonly submenu: Entity;
    readonly subItem: Entity;
}

describe("UiPopupDismissSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let anchor: Entity;
    let other: Entity;
    let names: Map<Entity, string>;

    function named(name: string, entity: Entity): Entity {
        names.set(entity, name);
        return entity;
    }

    function button(name: string, x: number, y: number): Entity {
        return named(name, entityManager.createEntity(name, [Object.assign(new UiOffset(), {x, y}), fixedSize(BUTTON_WIDTH, BUTTON_HEIGHT), new UiInteractable(), new UiFocusable()]));
    }

    function popup(fields: Partial<UiPopup> = {}): {popup: Entity, item: Entity} {
        const root = named("popup", entityManager.createEntity("popup", [Object.assign(new UiPopup(), {anchor}, fields), fixedSize(POPUP_WIDTH, POPUP_HEIGHT)]));
        const item = named("item", entityManager.createEntity("item", [new UiInteractable(), new UiFocusable(), fixedSize(POPUP_WIDTH, BUTTON_HEIGHT)]));
        entityManager.addComponent(root, new Children(item));
        entityManager.addComponent(item, new Parent(root));
        world.step();
        return {popup: root, item};
    }

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events.filter(event => WATCHED_EVENTS.has(event.type)).map(event => `${event.type} ${names.get(event.target)}`);
    }

    function pressAndRelease(x: number, y: number): string[] {
        return [...frame(pointer("pointerDown", x, y)), ...frame(pointer("pointerUp", x, y))];
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
    }

    function focus(entity: Entity): void {
        world.resources.get(UiFocus).focus(entity);
        world.step();
    }

    function focused(): string {
        const entity = world.resources.get(UiFocus).focused;
        return entity === NULL_ENTITY ? "none" : names.get(entity) ?? String(entity);
    }

    function item(name: string): Entity {
        return named(name, entityManager.createEntity(name, [new UiInteractable(), new UiFocusable(), fixedSize(POPUP_WIDTH, BUTTON_HEIGHT)]));
    }

    function popupWith(name: string, fields: Partial<UiPopup>, items: readonly Entity[]): Entity {
        const root = named(name, entityManager.createEntity(name, [Object.assign(new UiPopup(), fields), fixedSize(POPUP_WIDTH, POPUP_HEIGHT), new UiLayout()]));
        entityManager.addComponent(root, new Children(...items));
        for (const child of items) entityManager.addComponent(child, new Parent(root));
        world.step();
        return root;
    }

    function menuChain(): MenuChain {
        const opener = item("opener"), plain = item("plain");
        const menu = popupWith("menu", {anchor}, [opener, plain]);
        const subItem = item("subItem");
        const submenu = popupWith("submenu", {anchor: opener, placement: "rightOf", parentPopup: menu}, [subItem]);
        return {menu, opener, plain, submenu, subItem};
    }

    function cancelled(): string[] {
        return world.resources.get(UiEvents).of("cancel").map(event => names.get(event.target) ?? String(event.target));
    }

    function open(...entities: readonly Entity[]): boolean[] {
        return entities.map(entity => entityManager.exists(entity));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        names = new Map();
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        anchor = button("anchor", ANCHOR_X, ANCHOR_Y);
        other = button("other", OTHER_X, ANCHOR_Y);
    });

    test("a press on another control closes the popup, emits cancel at its root once, and the press still clicks that control", () => {
        const opened = popup();
        focus(opened.item);
        const [x, y] = centreOf(other);
        expect(pressAndRelease(x, y)).toEqual(["cancel popup", "click other"]);
        expect([entityManager.exists(opened.popup), entityManager.exists(opened.item), focused()]).toEqual([false, false, "other"]);
    });

    test("a press on empty space closes the popup and leaves nothing focused", () => {
        const opened = popup();
        focus(opened.item);
        expect(frame(pointer("pointerDown", EMPTY_X, EMPTY_Y))).toEqual(["cancel popup"]);
        expect([entityManager.exists(opened.popup), focused()]).toEqual([false, "none"]);
    });

    test("presses inside the popup or on its anchor leave it open", () => {
        const opened = popup();
        const [itemX, itemY] = centreOf(opened.item);
        const [anchorX, anchorY] = centreOf(anchor);
        expect([...pressAndRelease(itemX, itemY), ...pressAndRelease(anchorX, anchorY)]).toEqual(["click item", "click anchor"]);
        expect(entityManager.exists(opened.popup)).toBe(true);
    });

    test("Esc with focus inside closes the popup and hands focus back to its anchor, and Esc with focus outside leaves it open", () => {
        const opened = popup();
        focus(other);
        expect([frame(...tap(Key.Escape)), entityManager.exists(opened.popup)]).toEqual([[], true]);
        focus(opened.item);
        expect([frame(...tap(Key.Escape)), input.keyboardClaimed]).toEqual([["cancel popup"], true]);
        expect([entityManager.exists(opened.popup), focused()]).toEqual([false, "anchor"]);
    });

    test("a focused text field in the popup takes Esc to revert its edit first, and the next Esc closes the popup", () => {
        const opened = popup();
        const field = named("field", entityManager.createEntity("field", [new UiTextField(), fixedSize(POPUP_WIDTH, BUTTON_HEIGHT)]));
        entityManager.setComponent(opened.popup, new Children(opened.item, field));
        entityManager.addComponent(field, new Parent(opened.popup));
        world.step();
        focus(field);
        frame({type: "text", text: TYPED_TEXT});
        expect([frame(...tap(Key.Escape)), component(entityManager, field, UiTextField).text, entityManager.exists(opened.popup)]).toEqual([["cancel field"], "", true]);
        expect([frame(...tap(Key.Escape)), entityManager.exists(opened.popup), focused()]).toEqual([["cancel popup"], false, "anchor"]);
    });

    test("a popup that ignores outside presses and Esc stays open through both", () => {
        const opened = popup({dismissOnOutsidePress: false, dismissOnEscape: false});
        focus(opened.item);
        const [x, y] = centreOf(other);
        expect([...pressAndRelease(x, y), ...frame(...tap(Key.Escape))]).toEqual(["click other"]);
        expect(entityManager.exists(opened.popup)).toBe(true);
    });

    test("a popup whose anchor is destroyed closes and drops the focus it held", () => {
        const opened = popup();
        focus(opened.item);
        entityManager.destroyEntity(anchor);
        expect(frame()).toEqual(["cancel popup"]);
        expect([entityManager.exists(opened.popup), focused()]).toEqual([false, "none"]);
    });

    test("a popup whose anchor ends up wholly outside its clip closes with a cancel on the next frame, even one that ignores outside presses", () => {
        const opened = popup({dismissOnOutsidePress: false, dismissOnEscape: false});
        component(entityManager, anchor, UiOffset).y = SCREEN_HEIGHT + BUTTON_HEIGHT;
        expect([...frame(), ...frame()]).toEqual(["cancel popup"]);
        expect(entityManager.exists(opened.popup)).toBe(false);
    });

    test("a popup whose anchor is only partly clipped stays open", () => {
        const opened = popup();
        component(entityManager, anchor, UiOffset).y = SCREEN_HEIGHT - BUTTON_HEIGHT / 2;
        expect([...frame(), ...frame()]).toEqual([]);
        expect(entityManager.exists(opened.popup)).toBe(true);
    });

    test("a point popup with no anchor stays open until a press lands outside it", () => {
        createSystems(world, [UiPopupSidePlacementSystem]);
        const freeItem = item("freeItem");
        const free = popupWith("free", {placement: "point", pointX: 20, pointY: 6}, [freeItem]);
        const [x, y] = centreOf(freeItem);
        expect([...frame(), ...frame(), ...pressAndRelease(x, y)]).toEqual(["click freeItem"]);
        expect(entityManager.exists(free)).toBe(true);
        expect(frame(pointer("pointerDown", EMPTY_X, EMPTY_Y))).toEqual(["cancel free"]);
        expect(entityManager.exists(free)).toBe(false);
    });

    test("without the chain system a parent popup ignores its children: a press in the child closes the parent, and the child goes with its anchor", () => {
        createSystems(world, [UiPopupSidePlacementSystem]);
        const chain = menuChain();
        const [x, y] = centreOf(chain.subItem);
        expect(pressAndRelease(x, y)).toEqual(["cancel menu", "click subItem", "cancel submenu"]);
        expect(open(chain.menu, chain.submenu)).toEqual([false, false]);
    });

    describe("with the menu popup systems", () => {
        beforeEach(() => {
            createSystems(world, UI_POPUP_MENU_SYSTEMS);
        });

        test("presses inside a child popup or on its anchor in the parent keep the whole chain open", () => {
            const chain = menuChain();
            const [subX, subY] = centreOf(chain.subItem);
            const [openerX, openerY] = centreOf(chain.opener);
            expect([...pressAndRelease(subX, subY), ...pressAndRelease(openerX, openerY)]).toEqual(["click subItem", "click opener"]);
            expect(open(chain.menu, chain.submenu)).toEqual([true, true]);
        });

        test("a press in the parent outside the child closes only the child, and the press still clicks there", () => {
            const chain = menuChain();
            const [x, y] = centreOf(chain.plain);
            expect(pressAndRelease(x, y)).toEqual(["cancel submenu", "click plain"]);
            expect(open(chain.menu, chain.submenu, chain.subItem)).toEqual([true, false, false]);
        });

        test("a press outside every popup closes the whole chain, deepest first", () => {
            const chain = menuChain();
            focus(chain.subItem);
            expect(frame(pointer("pointerDown", EMPTY_X, EMPTY_Y))).toEqual(["cancel submenu", "cancel menu"]);
            expect([...open(chain.menu, chain.submenu), focused()]).toEqual([false, false, "none"]);
        });

        test("closing a popup closes the popups chained below it first, deepest first, each emitting cancel only when the call does", () => {
            const chain = menuChain();
            const leaf = popupWith("leaf", {anchor: chain.subItem, placement: "rightOf", parentPopup: chain.submenu}, [item("leafItem")]);
            closeUiPopup(world, chain.submenu, WITHOUT_CANCEL);
            expect(cancelled()).toEqual([]);
            world.step();
            expect(open(chain.menu, chain.submenu, leaf)).toEqual([true, false, false]);
            const deeper = popupWith("deeper", {anchor: chain.opener, placement: "rightOf", parentPopup: chain.menu}, [item("deeperItem")]);
            const deepest = popupWith("deepest", {anchor: deeper, placement: "rightOf", parentPopup: deeper}, [item("deepestItem")]);
            closeUiPopup(world, chain.menu, EMITS_CANCEL);
            expect(cancelled()).toEqual(["deepest", "deeper", "menu"]);
            world.step();
            expect(open(chain.menu, deeper, deepest)).toEqual([false, false, false]);
        });

        test("closing a chain starts at its root whichever of its popups it is given", () => {
            const chain = menuChain();
            const leaf = popupWith("leaf", {anchor: chain.subItem, placement: "rightOf", parentPopup: chain.submenu}, [item("leafItem")]);
            closeUiPopupChain(world, leaf, EMITS_CANCEL);
            expect(cancelled()).toEqual(["leaf", "submenu", "menu"]);
            world.step();
            expect(open(chain.menu, chain.submenu, leaf)).toEqual([false, false, false]);
        });

        test("focus inside a closing chain moves out one anchor per level, ending on the root popup's anchor", () => {
            const chain = menuChain();
            focus(chain.subItem);
            closeUiPopupChain(world, chain.submenu, WITHOUT_CANCEL);
            expect(focused()).toBe("anchor");
        });

        test("Esc closes only the innermost popup holding focus and hands focus to its anchor in the parent; the next Esc closes the parent", () => {
            const chain = menuChain();
            focus(chain.subItem);
            expect(frame(...tap(Key.Escape))).toEqual(["cancel submenu"]);
            expect([...open(chain.menu, chain.submenu), focused()]).toEqual([true, false, "opener"]);
            expect(frame(...tap(Key.Escape))).toEqual(["cancel menu"]);
            expect([...open(chain.menu), focused()]).toEqual([false, "anchor"]);
        });

        test("a popup whose parent popup is closing or destroyed closes too", () => {
            const closingParent = menuChain();
            entityManager.getComponent<UiPopup>(closingParent.menu, UiPopup)!.closing = true;
            expect(frame()).toEqual(["cancel submenu"]);
            expect(open(closingParent.submenu)).toEqual([false]);
            const destroyedParent = menuChain();
            entityManager.destroyEntity(destroyedParent.menu);
            expect(frame()).toEqual(["cancel submenu"]);
            expect(open(destroyedParent.opener, destroyedParent.submenu)).toEqual([true, false]);
        });
    });
});
