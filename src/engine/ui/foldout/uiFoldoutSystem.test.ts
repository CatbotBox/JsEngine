import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystems";
import {UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFoldout} from "./uiFoldout";
import {UiFoldoutState} from "./uiFoldoutState";
import {UI_FOLDOUT_SYSTEMS} from "./uiFoldoutSystems";
import {UiFoldoutTheme} from "./uiFoldoutTheme";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiToggle} from "../controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../controls/uiToggleSystems";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const LABEL = "Transform";
const HEADER_ROW = 0;
const FIRST_BODY_ROW = 1;
const SECOND_BODY_ROW = 2;
const HEADER_PADDING_LEFT = 0.75;
const HEADER_PADDING_RIGHT = 0.5;
const HEADER_PADDING_Y = 0.25;
const TEXT_ROW = 1;
const PADDED_SIDES = 2;
const MUTED_TITLE = TextColor.BRIGHT_BLACK;

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function pointer(type: "pointerDown" | "pointerUp", x: number, y: number): InputEvent {
    return {type, button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

function textsOf(list: UiDrawList): string[] {
    const texts: string[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        const base = command * UI_DRAW_FLOATS;
        texts.push(`${list.geometry[base + UI_DRAW_X]},${list.geometry[base + UI_DRAW_Y]} ${String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command]))}`);
    }
    return texts;
}

describe("UiFoldoutSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let foldout: Entity;
    let first: Entity;
    let second: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function header(): Entity {
        return component(entityManager, foldout, UiFoldoutState).header;
    }

    function click(entity: Entity): string[] {
        const rect = component(entityManager, entity, UiRect);
        const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
        return [...frame(pointer("pointerDown", x, y)), ...frame(pointer("pointerUp", x, y))];
    }

    function bodyShown(): boolean[] {
        return [entityManager.isEnabled(first), entityManager.isEnabled(second)];
    }

    function drawn(): string[] {
        world.step();
        return textsOf(world.resources.get(UiDrawList));
    }

    function isOpen(): boolean {
        return component(entityManager, foldout, UiFoldout).open;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_FOLDOUT_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        foldout = entityManager.createEntity("transform", [Object.assign(new UiFoldout(), {label: LABEL}), new Parent(root)]);
        first = entityManager.createEntity("first", [Object.assign(new UiText(), {text: "first"}), new Parent(foldout)]);
        second = entityManager.createEntity("second", [Object.assign(new UiText(), {text: "second"}), new Parent(foldout)]);
        entityManager.addComponent(root, new Children(foldout));
        entityManager.addComponent(foldout, new Children(first, second));
        world.step();
        world.step();
    });

    test("an open foldout draws a header row with the open glyph and its label above its body", () => {
        expect(drawn()).toEqual([`0,${HEADER_ROW} ▾ ${LABEL}`, `0,${FIRST_BODY_ROW} first`, `0,${SECOND_BODY_ROW} second`]);
        expect(component(entityManager, foldout, Children).children[0]).toBe(header());
    });

    test("a click on the header closes the foldout, hides its body and emits one change; another click opens it again", () => {
        expect([click(header()), isOpen(), bodyShown()]).toEqual([["change transform"], false, [false, false]]);
        expect(drawn()).toEqual([`0,${HEADER_ROW} ▸ ${LABEL}`]);
        expect([click(header()), isOpen(), bodyShown()]).toEqual([["change transform"], true, [true, true]]);
    });

    test("Left closes and Right opens the focused header, Enter and Space toggle it, and a key that changes nothing is left alone", () => {
        world.resources.getOrCreate(UiFocus).focus(header());
        world.step();
        const seen = [frame(...tap(Key.Left)), frame(...tap(Key.Left)), frame(...tap(Key.Right)), frame(...tap(Key.Enter)), frame(...tap(Key.Space))];
        expect([seen, isOpen()]).toEqual([[["change transform"], [], ["change transform"], ["change transform"], ["change transform"]], true]);
    });

    test("a body child the owner disabled stays disabled when the foldout opens again", () => {
        entityManager.setEnabledState(second, false);
        component(entityManager, foldout, UiFoldout).open = false;
        world.step();
        expect(bodyShown()).toEqual([false, false]);
        component(entityManager, foldout, UiFoldout).open = true;
        world.step();
        expect(bodyShown()).toEqual([true, false]);
    });

    test("a child added while closed is hidden too, and every hidden child is remembered for the next open", () => {
        component(entityManager, foldout, UiFoldout).open = false;
        world.step();
        const late = entityManager.createEntity("late", [Object.assign(new UiText(), {text: "late"}), new Parent(foldout)]);
        component(entityManager, foldout, Children).addChild(late);
        world.step();
        expect([entityManager.isEnabled(late), component(entityManager, foldout, UiFoldoutState).hiddenBody]).toEqual([false, [first, second, late]]);
        component(entityManager, foldout, UiFoldout).open = true;
        world.step();
        expect([entityManager.isEnabled(late), ...bodyShown()]).toEqual([true, true, true]);
    });

    test("the trailing node moves into the header after the label, stays shown when closed, and clicking it does not fold", () => {
        const enabled = entityManager.createEntity("enabled", [new UiToggle(), Object.assign(new UiButton(), {border: "none", paddingX: 0})]);
        component(entityManager, foldout, UiFoldout).trailing = enabled;
        world.step();
        world.step();
        expect(component(entityManager, header(), Children).children).toEqual([component(entityManager, foldout, UiFoldoutState).title, enabled]);
        expect([click(enabled), isOpen(), component(entityManager, enabled, UiToggle).on]).toEqual([["change enabled"], true, true]);
        component(entityManager, foldout, UiFoldout).open = false;
        world.step();
        expect(entityManager.isEnabled(enabled)).toBe(true);
    });

    test("the theme's header padding insets the title and makes the header taller, while the body keeps its place below", () => {
        world.resources.insert(Object.assign(new UiFoldoutTheme(), {headerPaddingLeft: HEADER_PADDING_LEFT, headerPaddingRight: HEADER_PADDING_RIGHT, headerPaddingY: HEADER_PADDING_Y}));
        world.step();
        world.step();
        const headerRect = component(entityManager, header(), UiRect), title = component(entityManager, component(entityManager, foldout, UiFoldoutState).title, UiRect);
        expect([headerRect.height, title.x - headerRect.x, title.y - headerRect.y, headerRect.x + headerRect.width - (title.x + title.width)])
            .toEqual([TEXT_ROW + PADDED_SIDES * HEADER_PADDING_Y, HEADER_PADDING_LEFT, HEADER_PADDING_Y, HEADER_PADDING_RIGHT]);
        expect(component(entityManager, first, UiRect).y).toBe(headerRect.y + headerRect.height);
    });

    test("a foldout's own title colour wins over the theme's, and the default colour leaves the theme's", () => {
        const titleOf = () => component(entityManager, component(entityManager, foldout, UiFoldoutState).title, UiText).foreground;
        expect(titleOf()).toBe(new UiFoldoutTheme().titleForeground);
        component(entityManager, foldout, UiFoldout).titleForeground = MUTED_TITLE;
        world.step();
        expect(titleOf()).toBe(MUTED_TITLE);
    });

    test("a theme edit restyles the glyphs on the next frame", () => {
        const theme = world.resources.insert(new UiFoldoutTheme());
        theme.openGlyph = "-";
        theme.glyphGap = 2;
        expect(drawn()[0]).toBe(`0,${HEADER_ROW} -  ${LABEL}`);
    });
});
