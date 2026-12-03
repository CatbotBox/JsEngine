import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {MemoryUiHost} from "../../testing/memoryUiHost";
import {FAKE_CARET_UNITS, FAKE_TEXT_METRICS, NARROW_ADVANCE, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key, keyForCharacter} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiHost} from "../node/uiHost";
import type {UiTextInputState} from "../node/uiHost";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiScale} from "../node/uiScale";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "./uiTextField";
import {fieldEditing} from "./uiTextFieldEditing";
import {UiTextFieldState} from "./uiTextFieldState";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FIELD_WIDTH = 10;
const NARROW_WIDTH = 4;
const DOUBLE_SCALE = 2;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const FIELD_EVENT_TYPES: ReadonlySet<string> = new Set(["change", "submit", "cancel"]);

interface FieldOptions {
    readonly text?: string;
    readonly selectOnFocus?: boolean;
    readonly width?: number;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function fixedWidth(width: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    return size;
}

function key(pressed: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key: pressed, repeat: false, ...modifiers}, {type: "keyUp", key: pressed, ...modifiers}];
}

function typing(text: string): InputEvent[] {
    const events: InputEvent[] = [];
    for (const character of text) {
        const typedKey = keyForCharacter(character);
        if (typedKey !== undefined) events.push({type: "keyDown", key: typedKey.key, repeat: false, ...NO_MODIFIERS, shift: typedKey.shift});
        events.push({type: "text", text: character});
    }
    return events;
}

function composing(text: string, caret: number = [...text].length): InputEvent {
    return {type: "composition", text, caret};
}

const COMPOSITION_END: InputEvent = {type: "composition", text: "", caret: 0};

function caretAt(x: number, y: number, unit: number = 1): UiTextInputState {
    return {caretRect: {x: x * unit, y: y * unit, width: unit, height: unit}};
}

describe("text field composition", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let host: MemoryUiHost;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events
            .filter(event => FIELD_EVENT_TYPES.has(event.type))
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}`);
    }

    function field(name: string, options: FieldOptions = {}): Entity {
        const textField = new UiTextField();
        textField.text = options.text ?? "";
        textField.selectOnFocus = options.selectOnFocus ?? textField.selectOnFocus;
        return entityManager.createEntity(name, [textField, fixedWidth(options.width ?? FIELD_WIDTH)]);
    }

    function rootWith(children: readonly Entity[], scale: number = 1): Entity {
        const rootScale = new UiScale();
        rootScale.scale = scale;
        const layout = new UiLayout();
        layout.align = "start";
        layout.paddingLeft = 1;
        layout.paddingTop = 2;
        const entity = entityManager.createEntity("root", [rootScale, layout]);
        attach(entityManager, entity, children);
        world.step();
        return entity;
    }

    function textOf(entity: Entity): string {
        return component(entityManager, entity, UiTextField).text;
    }

    function stateOf(entity: Entity): UiTextFieldState {
        return component(entityManager, entity, UiTextFieldState);
    }

    function preeditOf(entity: Entity): [string, number] {
        const state = stateOf(entity);
        return [state.preedit, state.preeditCaret];
    }

    function focusOn(entity: Entity): void {
        world.resources.get(UiFocus).focus(entity);
        world.step();
    }

    function blur(): void {
        world.resources.get(UiFocus).blur();
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, UI_INPUT_SYSTEMS);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        host = new MemoryUiHost();
        world.resources.insert(new UiHost(host));
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a composition is a preedit beside the model: no change event, no undo step, and the committed text arrives as text", () => {
        const name = field("name", {text: "ab", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        expect(frame(composing("か"), composing("かな", 1))).toEqual([]);
        expect([textOf(name), preeditOf(name), fieldEditing(stateOf(name)).undoSteps, input.keyboardClaimed]).toEqual(["ab", ["かな", 1], 0, true]);
        expect(frame(COMPOSITION_END, {type: "text", text: "仮名"})).toEqual(["change name"]);
        expect([textOf(name), preeditOf(name)]).toEqual(["ab仮名", ["", 0]]);
        frame(...key(Key.Z, CTRL));
        expect(textOf(name)).toBe("ab");
    });

    test("a composition caret past the preedit is clamped to its end", () => {
        const name = field("name");
        rootWith([name]);
        focusOn(name);
        frame(composing("ab", 7));
        expect(preeditOf(name)).toEqual(["ab", 2]);
    });

    test("Escape ends the composition alone and is claimed, so an edit is only cancelled by the next Escape", () => {
        const name = field("name", {text: "ab", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        frame(...typing("c"), composing("k"));
        expect(frame(...key(Key.Escape))).toEqual([]);
        expect([textOf(name), preeditOf(name), input.keyboardClaimed]).toEqual(["abc", ["", 0], true]);
        expect(frame(...key(Key.Escape))).toEqual(["change name", "cancel name"]);
        expect(textOf(name)).toBe("ab");
    });

    test("leaving the field ends the composition", () => {
        const name = field("name");
        rootWith([name]);
        focusOn(name);
        frame(composing("k"));
        blur();
        expect([preeditOf(name), textOf(name)]).toEqual([["", 0], ""]);
    });

    test("the IME is placed at the drawn caret in screen units when a field is focused and moves only when the caret does", () => {
        const name = field("name", {text: "abc", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        expect(host.textInputStates).toEqual([caretAt(4, 2)]);
        frame(...typing("d"));
        frame();
        frame(...key(Key.Home));
        expect(host.textInputStates).toEqual([caretAt(4, 2), caretAt(5, 2), caretAt(1, 2)]);
        frame(composing("xyz", 2));
        expect(host.textInputStates.at(-1)).toEqual(caretAt(3, 2));
        blur();
        frame();
        expect(host.textInputStates.slice(-2)).toEqual([caretAt(3, 2), null]);
    });

    test("the IME caret follows the field's horizontal scroll and the root's scale", () => {
        const name = field("name", {text: "abcdefgh", width: NARROW_WIDTH});
        rootWith([name], DOUBLE_SCALE);
        focusOn(name);
        expect(host.textInputStates).toEqual([caretAt(4, 2, DOUBLE_SCALE)]);
    });

    test("under proportional text metrics the IME caret sits after the advances before it and is as wide as the metrics' caret", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        const name = field("name", {text: "iW", selectOnFocus: false});
        rootWith([name]);
        focusOn(name);
        const fieldLeft = 1, fieldTop = 2;
        const caretRect = (x: number): UiTextInputState => ({caretRect: {...caretAt(x, fieldTop).caretRect, width: FAKE_CARET_UNITS}});
        expect(host.textInputStates.at(-1)).toEqual(caretRect(fieldLeft + NARROW_ADVANCE + WIDE_ADVANCE));
        frame(composing("Wi", 1));
        expect(host.textInputStates.at(-1)).toEqual(caretRect(fieldLeft + NARROW_ADVANCE + WIDE_ADVANCE + WIDE_ADVANCE));
    });

    test("focus on a field that is not editable leaves the IME inactive", () => {
        const name = field("name");
        const other = entityManager.createEntity("label", [fixedWidth(FIELD_WIDTH)]);
        rootWith([name, other]);
        focusOn(other);
        expect(host.textInputStates).toEqual([]);
        focusOn(name);
        focusOn(other);
        expect(host.textInputStates).toEqual([caretAt(1, 2), null]);
    });
});
