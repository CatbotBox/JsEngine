import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {
    UI_DRAW_CARET,
    UI_DRAW_CLIP_LEFT,
    UI_DRAW_CLIP_RIGHT,
    UI_DRAW_FILL,
    UI_DRAW_FLOATS,
    UI_DRAW_TEXT,
    UI_DRAW_WIDTH,
    UI_DRAW_X,
    UI_DRAW_Y,
    UiDrawList,
} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiFocus} from "../input/uiFocus";
import {UiLayout} from "../node/uiLayout";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "./uiTextField";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const NARROW_WIDTH = 4;
const WIDE_WIDTH = 10;
const SELECTION = TextColor.MAGENTA;
const CARET = TextColor.YELLOW;
const PLACEHOLDER = TextColor.CYAN;
const FOREGROUND = TextColor.GREEN;

interface Drawn {
    readonly kind: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly color: number;
    readonly text: string;
    readonly clipLeft: number;
    readonly clipRight: number;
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

function textField(text: string, placeholder: string = ""): UiTextField {
    const field = new UiTextField();
    field.text = text;
    field.placeholder = placeholder;
    field.foreground = FOREGROUND;
    field.placeholderColor = PLACEHOLDER;
    field.selectionBackground = SELECTION;
    field.caretColor = CARET;
    return field;
}

function key(pressed: Key): InputEvent[] {
    return [{type: "keyDown", key: pressed, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key: pressed, ...NO_MODIFIERS}];
}

function composing(text: string, caret: number = 0): InputEvent {
    return {type: "composition", text, caret};
}

function drawnOf(list: UiDrawList): Drawn[] {
    const drawn: Drawn[] = [];
    for (let command = 0; command < list.count; command++) {
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        const start = list.glyphStarts[command];
        drawn.push({
            kind: list.kinds[command],
            x: geometry[base + UI_DRAW_X],
            y: geometry[base + UI_DRAW_Y],
            width: geometry[base + UI_DRAW_WIDTH],
            color: list.colors[command],
            text: String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command])),
            clipLeft: geometry[base + UI_DRAW_CLIP_LEFT],
            clipRight: geometry[base + UI_DRAW_CLIP_RIGHT],
        });
    }
    return drawn;
}

function summary(drawn: readonly Drawn[]): string[] {
    return drawn.map(command => {
        if (command.kind === UI_DRAW_TEXT) return `text ${command.x} "${command.text}" ${command.color}`;
        if (command.kind === UI_DRAW_CARET) return `caret ${command.x} ${command.color}`;
        if (command.kind === UI_DRAW_FILL) return `fill ${command.x} ${command.width} ${command.color}`;
        return `kind ${command.kind}`;
    });
}

describe("text field drawing", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function drawn(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return summary(drawnOf(world.resources.get(UiDrawList)));
    }

    function placed(field: UiTextField, width: number, extra: readonly Component[] = []): Entity {
        const entity = entityManager.createEntity("field", [field, fixedWidth(width), ...extra]);
        const layout = new UiLayout();
        layout.align = "start";
        layout.paddingLeft = 2;
        const root = entityManager.createEntity("root", [layout]);
        attach(entityManager, root, [entity]);
        world.step();
        return entity;
    }

    function focusOn(entity: Entity): void {
        world.resources.get(UiFocus).focus(entity);
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, UI_INPUT_SYSTEMS);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("an unfocused field draws only its text, and a focused one adds the selection under the text and the caret over it", () => {
        const field = placed(textField("hello"), WIDE_WIDTH);
        expect(drawn()).toEqual([`text 2 "hello" ${FOREGROUND}`]);
        focusOn(field);
        expect(drawn()).toEqual([`fill 2 5 ${SELECTION}`, `text 2 "hello" ${FOREGROUND}`, `caret 7 ${CARET}`]);
        expect(drawn(...key(Key.End), ...key(Key.Left), ...key(Key.Left))).toEqual([`text 2 "hello" ${FOREGROUND}`, `caret 5 ${CARET}`]);
    });

    test("an empty field shows its placeholder in the placeholder colour, with the caret on its first column while focused", () => {
        const field = placed(textField("", "name"), WIDE_WIDTH);
        expect(drawn()).toEqual([`text 2 "name" ${PLACEHOLDER}`]);
        focusOn(field);
        expect(drawn()).toEqual([`text 2 "name" ${PLACEHOLDER}`, `caret 2 ${CARET}`]);
    });

    test("the text scrolls to keep the caret in view, and the field clips to its inner rect", () => {
        const field = placed(textField("abcdefgh"), NARROW_WIDTH);
        expect(drawn()).toEqual([`text 2 "abcd" ${FOREGROUND}`]);
        focusOn(field);
        expect(drawn(...key(Key.End))).toEqual([`text 2 "fgh" ${FOREGROUND}`, `caret 5 ${CARET}`]);
        expect(drawn(...key(Key.Home))).toEqual([`text 2 "abcd" ${FOREGROUND}`, `caret 2 ${CARET}`]);
        const commands = drawnOf(world.resources.get(UiDrawList));
        expect(commands.map(command => [command.clipLeft, command.clipRight])).toEqual([[2, 6], [2, 6]]);
    });

    test("text written by game code is clamped into view with the caret at its end", () => {
        const field = placed(textField("abcdefgh"), NARROW_WIDTH);
        focusOn(field);
        drawn(...key(Key.End));
        component(entityManager, field, UiTextField).text = "ab";
        expect(drawn()).toEqual([`text 2 "ab" ${FOREGROUND}`, `caret 4 ${CARET}`]);
    });

    test("a bordered field draws its box first and its content inside the border", () => {
        const box = new UiBox();
        box.background = TextColor.BLUE;
        box.border = "single";
        const field = placed(textField("ok"), WIDE_WIDTH, [box]);
        focusOn(field);
        expect(drawn().slice(2)).toEqual([`fill 3 2 ${SELECTION}`, `text 3 "ok" ${FOREGROUND}`, `caret 5 ${CARET}`]);
        const caret = drawnOf(world.resources.get(UiDrawList)).find(command => command.kind === UI_DRAW_CARET)!;
        expect([caret.y, caret.width, caret.clipLeft, caret.clipRight]).toEqual([1, 1, 3, 11]);
    });

    test("a composition draws its preedit inline at the caret in the field's colours, with the caret at the composition caret", () => {
        const field = placed(textField("hello"), WIDE_WIDTH);
        focusOn(field);
        drawn(...key(Key.End), ...key(Key.Left), ...key(Key.Left));
        expect(drawn(composing("XY", 1))).toEqual([`text 2 "helXYlo" ${FOREGROUND}`, `caret 6 ${CARET}`]);
        expect(drawn(composing(""))).toEqual([`text 2 "hello" ${FOREGROUND}`, `caret 5 ${CARET}`]);
    });

    test("a composition over a selection replaces it on screen, so no selection is drawn", () => {
        const field = placed(textField("hello"), WIDE_WIDTH);
        focusOn(field);
        expect(drawn(composing("Z", 1))).toEqual([`text 2 "Z" ${FOREGROUND}`, `caret 3 ${CARET}`]);
    });

    test("a composition in an empty field replaces the placeholder, and a long one scrolls to keep its caret in view", () => {
        const empty = placed(textField("", "name"), WIDE_WIDTH);
        focusOn(empty);
        expect(drawn(composing("ka", 2))).toEqual([`text 2 "ka" ${FOREGROUND}`, `caret 4 ${CARET}`]);
        const narrow = placed(textField("abcdefgh"), NARROW_WIDTH);
        focusOn(narrow);
        expect(drawn(...key(Key.End), composing("XYZ", 3)).slice(-2)).toEqual([`text 2 "XYZ" ${FOREGROUND}`, `caret 5 ${CARET}`]);
    });
});

describe("text field drawing without the UI input systems", () => {
    function displayOnlyWorld(): World {
        const world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const box = new UiBox();
        box.background = TextColor.BLUE;
        entityManager.createEntity("field", [textField("hello"), fixedWidth(WIDE_WIDTH), box]);
        world.step();
        return world;
    }

    function drawnIn(world: World): string[] {
        return summary(drawnOf(world.resources.get(UiDrawList)));
    }

    test("a display-only world draws a field's box but not its content", () => {
        const world = displayOnlyWorld();
        expect(drawnIn(world)).toEqual([`fill 0 ${WIDE_WIDTH} ${TextColor.BLUE}`]);
    });

    test("creating the text field system later draws the field's content after its box", () => {
        const world = displayOnlyWorld();
        createSystems(world, UI_INPUT_SYSTEMS);
        world.step();
        expect(drawnIn(world)).toEqual([`fill 0 ${WIDE_WIDTH} ${TextColor.BLUE}`, `text 0 "hello" ${FOREGROUND}`]);
    });
});
