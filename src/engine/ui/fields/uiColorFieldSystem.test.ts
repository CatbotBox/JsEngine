import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystems";
import {UiColorField} from "./uiColorField";
import {HEX_COLOR_COLUMNS} from "./uiColorFieldColumns";
import {UiColorFieldState} from "./uiColorFieldState";
import {UI_COLOR_FIELD_SYSTEMS} from "./uiColorFieldSystems";
import {DEFAULT_COLOR_SWATCH_COLUMNS, DEFAULT_COLOR_SWATCH_GAP_COLUMNS, UiColorFieldTheme} from "./uiColorFieldTheme";
import {UiColorPicker} from "./uiColorPicker";
import {offsetAtFraction} from "./uiColorPickerAxis";
import {COLOR_PICKER_SHIFT_STEP, COLOR_PICKER_STEP} from "./uiColorPickerKeys";
import {closeColorPicker, colorPickerOf, openColorPicker} from "./uiColorPickerPopup";
import {hexColorText, rgbOfHsv} from "./uiColorValue";
import {UiContentBox} from "../node/uiContentBox";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_TEXT, UI_DRAW_WIDTH, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupSystems";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {HALF} from "../../math/units";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 30;
const RED = 0xFF0000;
const GREEN = 0x00FF00;
const BLACK = 0x000000;
const MID_GREY = 0x808080;
const PURPLE = 0x8040C0;
const DIMMED_RED = 0x7F0000;
const RED_HUE = 0;
const QUARTER = 0.25;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const EMPTY_X = SCREEN_WIDTH - 1;
const EMPTY_Y = SCREEN_HEIGHT - 1;
const FIELD_ROW_Y = 0;
const HEX_LEFT = DEFAULT_COLOR_SWATCH_COLUMNS + DEFAULT_COLOR_SWATCH_GAP_COLUMNS;
const PRECISION_DIGITS = 9;
const HEX_WIDE_DIGIT = "d";
const HEX_DIGITS = 6;
const WIDE_ADVANCE = 0.75;
const NARROW_ADVANCE = 0.5;

interface DrawnText {
    readonly x: number;
    readonly y: number;
    readonly text: string;
    readonly color: number;
}

interface DrawnFill {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly color: number;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function typed(text: string): InputEvent {
    return {type: "text", text};
}

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number, y: number): InputEvent {
    if (type === "pointerMove") return {type, x, y, ...NO_MODIFIERS};
    return {type, button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

function textsOf(list: UiDrawList): DrawnText[] {
    const texts: DrawnText[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        const glyphs = Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]));
        const base = command * UI_DRAW_FLOATS;
        texts.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], text: String.fromCodePoint(...glyphs), color: list.colors[command]});
    }
    return texts;
}

function fillsOf(list: UiDrawList): DrawnFill[] {
    const fills: DrawnFill[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_FILL) continue;
        const base = command * UI_DRAW_FLOATS;
        fills.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], width: list.geometry[base + UI_DRAW_WIDTH], color: list.colors[command]});
    }
    return fills;
}

describe("UiColorFieldSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let tint: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events.filter(event => event.type === "change" && event.target === tint).map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function field(): UiColorField {
        return component(entityManager, tint, UiColorField);
    }

    function state(): UiColorFieldState {
        return component(entityManager, tint, UiColorFieldState);
    }

    function picker(): UiColorPicker {
        const found = colorPickerOf(world, tint);
        if (found === undefined) throw new Error("the picker is not open");
        return found;
    }

    function pickerOpen(): boolean {
        return state().popup !== NULL_ENTITY && entityManager.exists(state().popup);
    }

    function focused(): Entity {
        return world.resources.get(UiFocus).focused;
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x + rect.width * HALF, rect.y + rect.height * HALF];
    }

    function click(entity: Entity): string[] {
        const [x, y] = centreOf(entity);
        return [...frame(pointer("pointerMove", x, y), pointer("pointerDown", x, y)), ...frame(pointer("pointerUp", x, y))];
    }

    function openByClick(): void {
        click(tint);
        world.step();
    }

    function pointAt(part: Entity, across: number, down: number): [number, number] {
        const content = measuredContentOf(entityManager, part, new UiContentBox());
        return [content.left + offsetAtFraction(across, content.width), content.top + offsetAtFraction(down, content.height)];
    }

    function press(part: Entity, across: number, down: number): string[] {
        const [x, y] = pointAt(part, across, down);
        return frame(pointer("pointerMove", x, y), pointer("pointerDown", x, y));
    }

    function dragTo(part: Entity, across: number, down: number): string[] {
        const [x, y] = pointAt(part, across, down);
        return frame(pointer("pointerMove", x, y));
    }

    function release(part: Entity, across: number, down: number): string[] {
        const [x, y] = pointAt(part, across, down);
        return frame(pointer("pointerUp", x, y));
    }

    function hexText(): string {
        return component(entityManager, picker().hex, UiTextField).text;
    }

    function hsv(): string[] {
        const shown = picker();
        return [shown.hue, shown.saturation, shown.brightness].map(value => value.toFixed(PRECISION_DIGITS));
    }

    function fixed(...values: number[]): string[] {
        return values.map(value => value.toFixed(PRECISION_DIGITS));
    }

    function drawnFieldRow(): {fills: DrawnFill[], texts: DrawnText[]} {
        world.step();
        const list = world.resources.get(UiDrawList);
        return {fills: fillsOf(list).filter(fill => fill.y === FIELD_ROW_Y), texts: textsOf(list).filter(text => text.y === FIELD_ROW_Y)};
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
        tint = entityManager.createEntity("tint", [Object.assign(new UiColorField(), {value: RED}), button]);
        const other = entityManager.createEntity("other", [Object.assign(new UiText(), {text: "other"}), new UiInteractable()]);
        const layout = new UiLayout();
        layout.align = "start";
        layout.gap = 1;
        const root = entityManager.createEntity("root", [layout]);
        entityManager.addComponent(root, new Children(tint, other));
        entityManager.addComponent(tint, new Parent(root));
        entityManager.addComponent(other, new Parent(root));
        world.step();
    });

    test("the field shows a swatch of its colour, then a gap and the #rrggbb text, and fits both", () => {
        const {fills, texts} = drawnFieldRow();
        expect(fills).toEqual([{x: 0, y: FIELD_ROW_Y, width: DEFAULT_COLOR_SWATCH_COLUMNS, color: TextColor.packedRgb(RED) as number}]);
        expect(texts).toEqual([{x: HEX_LEFT, y: FIELD_ROW_Y, text: "#ff0000", color: TextColor.WHITE as number}]);
        expect(component(entityManager, tint, UiRect).width).toBe(HEX_LEFT + HEX_COLOR_COLUMNS);
        field().value = GREEN;
        expect(drawnFieldRow().texts.map(text => text.text)).toEqual(["#00ff00"]);
    });

    test("a label on the field follows the hex text after a gap, and the swatch and gap follow the theme", () => {
        component(entityManager, tint, UiText).text = "Tint";
        world.step();
        expect(component(entityManager, tint, UiText).leadingColumns).toBe(HEX_LEFT + HEX_COLOR_COLUMNS + 1);
        const theme = world.resources.insert(new UiColorFieldTheme());
        theme.swatchColumns = 3;
        theme.swatchGap = 2;
        const {fills, texts} = drawnFieldRow();
        expect([fills[0].width, texts.map(text => [text.text, text.x])]).toEqual([3, [["#ff0000", 5], ["Tint", 5 + HEX_COLOR_COLUMNS + 1]]]);
    });

    test("a theme without the hex text shows only the swatch and fits it, a label following the swatch", () => {
        const theme = world.resources.insert(new UiColorFieldTheme());
        theme.showsHex = false;
        const {fills, texts} = drawnFieldRow();
        expect([fills.map(fill => fill.width), texts]).toEqual([[DEFAULT_COLOR_SWATCH_COLUMNS], []]);
        expect(component(entityManager, tint, UiRect).width).toBe(DEFAULT_COLOR_SWATCH_COLUMNS);
        component(entityManager, tint, UiText).text = "Tint";
        expect(drawnFieldRow().texts.map(text => [text.text, text.x])).toEqual([["Tint", DEFAULT_COLOR_SWATCH_COLUMNS + 1]]);
    });

    test("with font metrics the hex is font text and the label sits after the widest hex the font can draw", () => {
        const digitAdvance = (codePoint: number) => codePoint === HEX_WIDE_DIGIT.codePointAt(0)! ? WIDE_ADVANCE : NARROW_ADVANCE;
        world.resources.getOrCreate(UiLayoutHooks).text = {advanceOf: digitAdvance, caretUnits: NARROW_ADVANCE};
        component(entityManager, tint, UiText).text = "Tint";
        world.step();
        const hexUnits = NARROW_ADVANCE + HEX_DIGITS * WIDE_ADVANCE;
        expect(component(entityManager, tint, UiText).leadingColumns).toBe(HEX_LEFT + hexUnits + 1);
        const list = world.resources.get(UiDrawList);
        const fontTexts = Array.from({length: list.count}, (_, command) => command).filter(command => list.kinds[command] === UI_DRAW_FONT_TEXT && list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_Y] === FIELD_ROW_Y);
        expect(fontTexts.map(command => list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_X])).toEqual([HEX_LEFT, HEX_LEFT + hexUnits + 1]);
    });

    test("a click opens the picker below the field with the square focused and the field's colour shown, and a second click closes it with no change", () => {
        expect(click(tint)).toEqual([]);
        world.step();
        const popup = state().popup;
        const popupRect = component(entityManager, popup, UiRect), fieldRect = component(entityManager, tint, UiRect);
        expect([pickerOpen(), focused() === picker().square, hexText()]).toEqual([true, true, "#ff0000"]);
        expect([popupRect.x, popupRect.y]).toEqual([fieldRect.x, fieldRect.y + fieldRect.height]);
        expect(hsv()).toEqual(fixed(RED_HUE, 1, 1));
        expect(click(tint)).toEqual([]);
        expect([pickerOpen(), state().popup, focused(), field().value]).toEqual([false, NULL_ENTITY, tint, RED]);
    });

    test("Enter and Space on the focused field open the picker", () => {
        for (const key of [Key.Enter, Key.Space]) {
            world.resources.getOrCreate(UiFocus).focus(tint);
            frame(...tap(key));
            world.step();
            expect([key, pickerOpen()]).toEqual([key, true]);
            frame(...tap(Key.Escape));
            world.step();
            expect(pickerOpen()).toBe(false);
        }
    });

    test("an open picker takes a theme edit on the next frame: its box, part borders and sizes, hex colours and gap", () => {
        openByClick();
        const theme = world.resources.insert(new UiColorFieldTheme());
        Object.assign(theme, {popupBackground: TextColor.BLUE, popupBorderColor: TextColor.YELLOW, partBorder: "none", partBorderColor: TextColor.RED});
        Object.assign(theme, {squareColumns: 6, stripColumns: 1, squareRows: 3, partGap: 2, hexForeground: TextColor.CYAN, hexBackground: TextColor.GREEN});
        world.step();
        const shown = picker(), root = state().popup;
        const box = component(entityManager, root, UiBox), squareBox = component(entityManager, shown.square, UiBox);
        const squareRect = component(entityManager, shown.square, UiRect), stripRect = component(entityManager, shown.strip, UiRect);
        expect([box.background, box.borderColor, squareBox.border, squareBox.borderColor]).toEqual([TextColor.BLUE, TextColor.YELLOW, "none", TextColor.RED]);
        expect([squareRect.width, squareRect.height, stripRect.width, stripRect.x - (squareRect.x + squareRect.width)]).toEqual([6, 3, 1, 2]);
        expect([component(entityManager, shown.hex, UiTextField).foreground, component(entityManager, shown.hex, UiBox).background]).toEqual([TextColor.CYAN, TextColor.GREEN]);
    });

    test("a disabled field draws dimmed and does not open, and disabling an open field closes its picker", () => {
        component(entityManager, tint, UiInteractable).disabled = true;
        const {fills, texts} = drawnFieldRow();
        const theme = new UiColorFieldTheme();
        expect([fills[0].color, texts[0].color]).toEqual([TextColor.packedRgb(DIMMED_RED) as number, theme.disabledForeground as number]);
        openByClick();
        expect(pickerOpen()).toBe(false);
        component(entityManager, tint, UiInteractable).disabled = false;
        openByClick();
        expect(pickerOpen()).toBe(true);
        component(entityManager, tint, UiInteractable).disabled = true;
        world.step();
        world.step();
        expect(pickerOpen()).toBe(false);
    });

    test("pressing and dragging on the square sets saturation and brightness live, one change on the field per actual change", () => {
        openByClick();
        const square = picker().square;
        expect(press(square, HALF, HALF)).toEqual(["change tint"]);
        expect([hsv(), field().value]).toEqual([fixed(RED_HUE, HALF, HALF), rgbOfHsv(RED_HUE, HALF, HALF)]);
        expect(dragTo(square, 1, 0)).toEqual(["change tint"]);
        expect(field().value).toBe(RED);
        expect(dragTo(square, 1, 0)).toEqual([]);
        expect(release(square, 1, 0)).toEqual([]);
        expect([pickerOpen(), hexText()]).toEqual([true, "#ff0000"]);
    });

    test("pressing and dragging on the hue strip sets the hue and keeps saturation and brightness", () => {
        openByClick();
        const strip = picker().strip;
        expect(press(strip, HALF, HALF)).toEqual(["change tint"]);
        expect([hsv(), field().value]).toEqual([fixed(HALF, 1, 1), rgbOfHsv(HALF, 1, 1)]);
        expect(dragTo(strip, HALF, 1)).toEqual(["change tint"]);
        expect([field().value, hexText()]).toEqual([RED, "#ff0000"]);
        release(strip, HALF, 1);
    });

    test("a drag that runs past the square clamps to its edges", () => {
        openByClick();
        const square = picker().square;
        press(square, HALF, HALF);
        const content = measuredContentOf(entityManager, square, new UiContentBox());
        frame(pointer("pointerMove", content.left - SCREEN_WIDTH, content.top + content.height + SCREEN_HEIGHT));
        expect([hsv(), field().value]).toEqual([fixed(RED_HUE, 0, 0), BLACK]);
    });

    test("dragging through black and grey keeps the hue and saturation instead of snapping to red", () => {
        field().value = PURPLE;
        openByClick();
        const [hue, saturation] = hsv();
        const square = picker().square;
        press(square, Number(saturation), 1);
        expect(field().value).toBe(BLACK);
        dragTo(square, Number(saturation), QUARTER);
        expect(hsv().slice(0, 2)).toEqual([hue, saturation]);
        dragTo(square, 0, QUARTER);
        expect(field().value).toBe(rgbOfHsv(Number(hue), 0, 1 - QUARTER));
        dragTo(square, 1, QUARTER);
        expect([hsv()[0], field().value]).toEqual([hue, rgbOfHsv(Number(hue), 1, 1 - QUARTER)]);
        release(square, 1, QUARTER);
    });

    test("arrows move the square's marker and Shift takes larger steps, Up and Down move the strip's, and each move changes the field", () => {
        openByClick();
        expect(frame(...tap(Key.Left))).toEqual(["change tint"]);
        expect(frame(...tap(Key.Down, SHIFT))).toEqual(["change tint"]);
        expect(hsv()).toEqual(fixed(RED_HUE, 1 - COLOR_PICKER_STEP, 1 - COLOR_PICKER_SHIFT_STEP));
        expect(frame(...tap(Key.Up, SHIFT))).toEqual(["change tint"]);
        expect(frame(...tap(Key.Up))).toEqual([]);
        expect(hsv()).toEqual(fixed(RED_HUE, 1 - COLOR_PICKER_STEP, 1));
        frame(...tap(Key.Tab));
        expect(focused()).toBe(picker().strip);
        expect(frame(...tap(Key.Down))).toEqual(["change tint"]);
        expect(frame(...tap(Key.Up, SHIFT))).toEqual(["change tint"]);
        expect(hsv()).toEqual(fixed(0, 1 - COLOR_PICKER_STEP, 1));
        expect(frame(...tap(Key.Left))).toEqual([]);
    });

    test("the picker holds focus from the frame it opens, so Tab before it is laid out stays on the square instead of walking the page", () => {
        const page = entityManager.getComponent<Parent>(tint, Parent)!.entity;
        const next = entityManager.createEntity("next", [Object.assign(new UiText(), {text: "next"}), new UiInteractable(), new UiFocusable()]);
        entityManager.getComponent<Children>(page, Children)!.addChild(next);
        entityManager.addComponent(next, new Parent(page));
        world.resources.getOrCreate(UiFocus).focus(tint);
        world.step();
        frame(...tap(Key.Enter));
        expect(focused()).toBe(picker().square);
        frame(...tap(Key.Tab));
        expect([focused() === picker().square, input.keyboardClaimed]).toEqual([true, true]);
    });

    test("a picker opened and closed in one frame hands focus back to the field", () => {
        world.resources.getOrCreate(UiFocus).focus(tint);
        world.step();
        openColorPicker(world, tint);
        closeColorPicker(world, tint, WITHOUT_CANCEL);
        world.step();
        expect([pickerOpen(), focused()]).toEqual([false, tint]);
    });

    test("Tab cycles square, strip and hex field within the picker", () => {
        openByClick();
        const parts = picker();
        const visited: Entity[] = [];
        for (let i = 0; i < 4; i++) {
            visited.push(focused());
            frame(...tap(Key.Tab));
        }
        expect(visited).toEqual([parts.square, parts.strip, parts.hex, parts.square]);
    });

    test("Enter on the square or the strip closes the picker and keeps the colour", () => {
        openByClick();
        frame(...tap(Key.Left, SHIFT));
        const kept = field().value;
        expect(frame(...tap(Key.Enter))).toEqual([]);
        world.step();
        expect([pickerOpen(), field().value, focused()]).toEqual([false, kept, tint]);
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Enter));
        world.step();
        expect([pickerOpen(), field().value]).toEqual([false, kept]);
    });

    test("Esc reverts the colour to the one it opened with, emitting one change, and closes", () => {
        openByClick();
        press(picker().square, HALF, HALF);
        release(picker().square, HALF, HALF);
        expect(frame(...tap(Key.Escape))).toEqual(["change tint"]);
        world.step();
        expect([pickerOpen(), field().value, focused()]).toEqual([false, RED, tint]);
        openByClick();
        expect(frame(...tap(Key.Escape))).toEqual([]);
        world.step();
        expect(pickerOpen()).toBe(false);
    });

    test("a press outside the picker closes it and keeps the colour", () => {
        openByClick();
        press(picker().square, HALF, HALF);
        release(picker().square, HALF, HALF);
        const kept = field().value;
        frame(pointer("pointerMove", EMPTY_X, EMPTY_Y), pointer("pointerDown", EMPTY_X, EMPTY_Y));
        frame(pointer("pointerUp", EMPTY_X, EMPTY_Y));
        world.step();
        expect([pickerOpen(), field().value, kept]).toEqual([false, kept, rgbOfHsv(RED_HUE, HALF, HALF)]);
    });

    test("a press on the picker's own background keeps it open without changing the colour", () => {
        openByClick();
        const square = component(entityManager, picker().square, UiRect);
        const gapX = square.x + square.width + HALF, gapY = square.y + square.height * HALF;
        expect([...frame(pointer("pointerMove", gapX, gapY), pointer("pointerDown", gapX, gapY)), ...frame(pointer("pointerUp", gapX, gapY))]).toEqual([]);
        world.step();
        expect([pickerOpen(), field().value, focused() === state().popup]).toEqual([true, RED, true]);
        frame(...tap(Key.Tab));
        expect(focused()).toBe(picker().square);
    });

    test("the hex field takes #rgb, rrggbb and #rrggbb in any case and shows the colour as #rrggbb", () => {
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        expect(focused()).toBe(picker().hex);
        frame(typed("#0F0"));
        expect(frame(...tap(Key.Tab))).toEqual(["change tint"]);
        world.step();
        expect([field().value, hexText(), hsv(), pickerOpen()]).toEqual([GREEN, "#00ff00", fixed(1 / 3, 1, 1), true]);
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        frame(typed("FF0000"));
        expect(frame(...tap(Key.Tab))).toEqual(["change tint"]);
        world.step();
        expect([field().value, hexText()]).toEqual([RED, "#ff0000"]);
    });

    test("Enter in the hex field applies the typed colour, closes the picker keeping it and hands focus back to the field", () => {
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        frame(typed("#0F0"));
        expect(frame(...tap(Key.Enter))).toEqual(["change tint"]);
        world.step();
        expect([pickerOpen(), field().value, focused()]).toEqual([false, GREEN, tint]);
    });

    test("invalid hex text restores the shown colour without a change when leaving the field, and Enter on it closes the picker with the colour unchanged", () => {
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        frame(typed("#12345"));
        expect(frame(...tap(Key.Tab))).toEqual([]);
        world.step();
        expect([field().value, hexText(), pickerOpen()]).toEqual([RED, "#ff0000", true]);
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        frame(typed("#12345"));
        expect(frame(...tap(Key.Enter))).toEqual([]);
        world.step();
        expect([field().value, pickerOpen()]).toEqual([RED, false]);
    });

    test("a grey typed into the hex field keeps the hue the picker had", () => {
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Down, SHIFT));
        const [hue] = hsv();
        frame(...tap(Key.Tab));
        frame(typed(hexColorText(MID_GREY)));
        frame(...tap(Key.Tab));
        expect([field().value, hsv()[0], hsv()[1]]).toEqual([MID_GREY, hue, fixed(0)[0]]);
    });

    test("leaving the hex field with Tab applies what was typed", () => {
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        frame(typed("#00ff00"));
        expect(frame(...tap(Key.Tab))).toEqual(["change tint"]);
        expect([field().value, focused() === picker().square]).toEqual([GREEN, true]);
    });

    test("pressing the square with hex text still typed applies the text first, then the pressed spot in its hue", () => {
        openByClick();
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        frame(typed("#00ff00"));
        press(picker().square, HALF, HALF);
        expect([hsv(), field().value, hexText()]).toEqual([fixed(1 / 3, HALF, HALF), rgbOfHsv(1 / 3, HALF, HALF), hexColorText(rgbOfHsv(1 / 3, HALF, HALF))]);
        release(picker().square, HALF, HALF);
    });

    test("Esc while editing the hex text restores the text first, and a second Esc reverts and closes", () => {
        openByClick();
        press(picker().square, HALF, HALF);
        release(picker().square, HALF, HALF);
        frame(...tap(Key.Tab));
        frame(...tap(Key.Tab));
        const shown = hexText();
        frame(typed("#00f"));
        expect(frame(...tap(Key.Escape))).toEqual([]);
        expect([hexText(), pickerOpen()]).toEqual([shown, true]);
        expect(frame(...tap(Key.Escape))).toEqual(["change tint"]);
        world.step();
        expect([pickerOpen(), field().value]).toEqual([false, RED]);
    });

    test("a colour the app writes while the picker is open shows in the picker without a change event", () => {
        openByClick();
        field().value = GREEN;
        expect(frame()).toEqual([]);
        expect([hsv(), hexText()]).toEqual([fixed(1 / 3, 1, 1), "#00ff00"]);
    });
});
