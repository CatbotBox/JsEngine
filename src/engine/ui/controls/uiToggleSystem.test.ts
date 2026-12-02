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
import {UiButton} from "./uiButton";
import {UI_BUTTON_SYSTEMS} from "./uiButtonSystems";
import {UiButtonTheme} from "./uiButtonTheme";
import {UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_X, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiToggle} from "./uiToggle";
import {TOGGLE_LABEL_GAP_COLUMNS} from "./uiToggleIndicator";
import {UI_TOGGLE_SYSTEMS} from "./uiToggleSystems";
import {UiToggleTheme} from "./uiToggleTheme";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const LABEL = "Sound";
const CHECKBOX_COLUMNS = 3;
const SWITCH_COLUMNS = 4;
const INSIDE_X = 1;
const INSIDE_Y = 0;

interface DrawnText {
    readonly x: number;
    readonly color: number;
    readonly text: string;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

function pointer(type: "pointerDown" | "pointerUp", button: PointerButton = PointerButton.Left): InputEvent {
    return {type, button, x: INSIDE_X, y: INSIDE_Y, ...NO_MODIFIERS};
}

function textsOf(list: UiDrawList): DrawnText[] {
    const texts: DrawnText[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        const glyphs = Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]));
        texts.push({x: list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_X], color: list.colors[command], text: String.fromCodePoint(...glyphs)});
    }
    return texts;
}

describe("UiToggleSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function toggle(label: string = LABEL, fields: Partial<UiToggle> = {}): Entity {
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
        const entity = entityManager.createEntity("sound", [Object.assign(new UiToggle(), fields), button, Object.assign(new UiText(), {text: label})]);
        const layout = new UiLayout();
        layout.align = "start";
        const root = entityManager.createEntity("root", [layout]);
        entityManager.addComponent(root, new Children(entity));
        entityManager.addComponent(entity, new Parent(root));
        world.step();
        return entity;
    }

    function isOn(entity: Entity): boolean {
        return component(entityManager, entity, UiToggle).on;
    }

    function drawn(): DrawnText[] {
        world.step();
        return textsOf(world.resources.get(UiDrawList));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a left click flips the toggle and emits one change at it in the same frame", () => {
        const sound = toggle();
        expect(frame(pointer("pointerDown"))).toEqual([]);
        expect([frame(pointer("pointerUp")), isOn(sound)]).toEqual([["change sound"], true]);
        expect(world.resources.get(UiEvents).changed(sound)).toBe(true);
        frame(pointer("pointerDown"));
        expect([frame(pointer("pointerUp")), isOn(sound)]).toEqual([["change sound"], false]);
        frame(pointer("pointerDown", PointerButton.Right));
        expect([frame(pointer("pointerUp", PointerButton.Right)), isOn(sound)]).toEqual([[], false]);
    });

    test("Enter and Space on the focused toggle flip it, each with one change", () => {
        const sound = toggle();
        world.resources.getOrCreate(UiFocus).focus(sound);
        world.step();
        expect([frame(...tap(Key.Enter)), isOn(sound)]).toEqual([["change sound"], true]);
        expect([frame(...tap(Key.Space)), isOn(sound)]).toEqual([["change sound"], false]);
    });

    test("a disabled toggle flips neither on a click nor on Enter", () => {
        const sound = toggle();
        world.resources.getOrCreate(UiFocus).focus(sound);
        world.step();
        component(entityManager, sound, UiInteractable).disabled = true;
        world.step();
        frame(pointer("pointerDown"));
        expect([frame(pointer("pointerUp")), frame(...tap(Key.Enter)), isOn(sound)]).toEqual([[], [], false]);
    });

    test("setting on from code emits no change and redraws the indicator", () => {
        const sound = toggle();
        expect(drawn()[0].text).toBe("[ ]");
        component(entityManager, sound, UiToggle).on = true;
        expect(frame()).toEqual([]);
        expect(textsOf(world.resources.get(UiDrawList))[0].text).toBe("[x]");
    });

    test("the indicator is drawn before the label, which starts after the indicator and a gap, and the node fits both", () => {
        const sound = toggle();
        const labelX = CHECKBOX_COLUMNS + TOGGLE_LABEL_GAP_COLUMNS;
        expect(drawn().map(text => [text.text, text.x])).toEqual([["[ ]", 0], [LABEL, labelX]]);
        expect(component(entityManager, sound, UiRect).width).toBe(labelX + LABEL.length);
        const unlabelled = toggle("");
        expect(component(entityManager, unlabelled, UiRect).width).toBe(CHECKBOX_COLUMNS);
    });

    test("the theme's indicator colours and look apply until a toggle overrides them, and a theme edit restyles on the next frame", () => {
        const theme = world.resources.insert(new UiToggleTheme());
        theme.onColor = TextColor.GREEN;
        const themed = toggle(LABEL, {on: true});
        const own = toggle(LABEL, {on: true, onColor: TextColor.YELLOW, look: "checkbox"});
        const indicators = () => drawn().filter(text => text.text !== LABEL);
        expect(indicators().map(text => text.color)).toEqual([TextColor.GREEN, TextColor.YELLOW]);
        theme.look = "switch";
        theme.onColor = TextColor.CYAN;
        world.step();
        expect(indicators().map(text => [text.text, text.color])).toEqual([["( \u2588)", TextColor.CYAN], ["[x]", TextColor.YELLOW]]);
        expect(component(entityManager, themed, UiRect).width).toBe(SWITCH_COLUMNS + TOGGLE_LABEL_GAP_COLUMNS + LABEL.length);
        expect(component(entityManager, own, UiRect).width).toBe(CHECKBOX_COLUMNS + TOGGLE_LABEL_GAP_COLUMNS + LABEL.length);
    });

    test("an indicator colour left to a default theme colour follows the label's colour", () => {
        toggle();
        expect(drawn()[0].color).toBe(TextColor.WHITE);
    });

    test("a disabled toggle draws its indicator in the theme's disabled colour and its label in the button's, and enabling restores both", () => {
        const theme = world.resources.insert(new UiToggleTheme());
        theme.onColor = TextColor.GREEN;
        theme.disabledColor = TextColor.BRIGHT_BLACK;
        world.resources.insert(new UiButtonTheme()).disabledForeground = TextColor.BLUE;
        const sound = toggle(LABEL, {on: true});
        const colors = () => drawn().map(text => text.color);
        expect(colors()).toEqual([TextColor.GREEN, TextColor.WHITE]);
        component(entityManager, sound, UiInteractable).disabled = true;
        world.step();
        expect(colors()).toEqual([TextColor.BRIGHT_BLACK, TextColor.BLUE]);
        component(entityManager, sound, UiInteractable).disabled = false;
        world.step();
        expect(colors()).toEqual([TextColor.GREEN, TextColor.WHITE]);
    });
});
