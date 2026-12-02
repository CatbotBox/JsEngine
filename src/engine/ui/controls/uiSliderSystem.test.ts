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
import {UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_X, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiSlider} from "./uiSlider";
import {SLIDER_PAGE_STEPS} from "./uiSliderKeys";
import {DEFAULT_SLIDER_TRACK_COLUMNS, UiSliderTheme} from "./uiSliderTheme";
import {UI_SLIDER_SYSTEMS} from "./uiSliderSystems";
import {SLIDER_LABEL_GAP_COLUMNS, sliderStartColumns} from "./uiSliderTrack";
import {UiText} from "../node/uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const LABEL = "Vol";
const ROW_Y = 0;
const CAP_COLUMNS = 2;
const TRACK_WIDTH = DEFAULT_SLIDER_TRACK_COLUMNS + CAP_COLUMNS;
const LAST_POSITION = DEFAULT_SLIDER_TRACK_COLUMNS - 1;
const PAST_TRACK_X = SCREEN_WIDTH - 1;
const NARROW_TRACK_COLUMNS = 5;
const MIDDLE = 50;
const FULL = 100;
const FILLED = "█";
const EMPTY = "░";
const DRAG_DISABLED = false;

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

function xOfPosition(position: number): number {
    return sliderStartColumns() + position;
}

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number, button: PointerButton = PointerButton.Left): InputEvent {
    if (type === "pointerMove") return {type, x, y: ROW_Y, ...NO_MODIFIERS};
    return {type, button, x, y: ROW_Y, ...NO_MODIFIERS};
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

describe("UiSliderSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function slider(label: string = "", fields: Partial<UiSlider> = {min: 0, max: LAST_POSITION}, buttonFirst: boolean = false): Entity {
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
        const sliderComponent = Object.assign(new UiSlider(), fields);
        const widget = buttonFirst ? [button, sliderComponent] : [sliderComponent, button];
        const entity = entityManager.createEntity("volume", [...widget, Object.assign(new UiText(), {text: label})]);
        const layout = new UiLayout();
        layout.align = "start";
        const root = entityManager.createEntity("root", [layout]);
        entityManager.addComponent(root, new Children(entity));
        entityManager.addComponent(entity, new Parent(root));
        world.step();
        return entity;
    }

    function valueOf(entity: Entity): number {
        return component(entityManager, entity, UiSlider).value;
    }

    function focused(entity: Entity): void {
        world.resources.getOrCreate(UiFocus).focus(entity);
        world.step();
    }

    function drawn(): DrawnText[] {
        world.step();
        return textsOf(world.resources.get(UiDrawList));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_SLIDER_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("a slider declares the drag interest its track needs, and dragging works, whether UiButton is listed before or after UiSlider", () => {
        for (const buttonFirst of [false, true]) {
            const volume = slider("", {min: 0, max: LAST_POSITION}, buttonFirst);
            expect(component(entityManager, volume, UiInteractable).drag).toBe(true);
            frame(pointer("pointerDown", xOfPosition(2)));
            expect([frame(pointer("pointerMove", xOfPosition(5))), valueOf(volume)]).toEqual([["change volume"], 5]);
            frame(pointer("pointerUp", xOfPosition(5)));
            entityManager.destroyEntity(volume);
        }
    });
    test("pressing the track jumps to that place and dragging moves the value, clamped past the ends, with a change only when it moves", () => {
        const volume = slider();
        expect([frame(pointer("pointerDown", xOfPosition(3))), valueOf(volume)]).toEqual([["change volume"], 3]);
        expect([frame(pointer("pointerMove", xOfPosition(5))), valueOf(volume)]).toEqual([["change volume"], 5]);
        expect([frame(pointer("pointerMove", PAST_TRACK_X)), valueOf(volume)]).toEqual([["change volume"], LAST_POSITION]);
        expect(frame(pointer("pointerMove", PAST_TRACK_X - 1))).toEqual([]);
        expect([frame(pointer("pointerMove", 0)), valueOf(volume)]).toEqual([["change volume"], 0]);
        frame(pointer("pointerUp", 0));
        expect([frame(pointer("pointerMove", xOfPosition(4))), valueOf(volume)]).toEqual([[], 0]);
    });

    test("pressing where the thumb already is emits no change, and the right button moves nothing", () => {
        const volume = slider("", {min: 0, max: LAST_POSITION, value: 3});
        expect(frame(pointer("pointerDown", xOfPosition(3)))).toEqual([]);
        frame(pointer("pointerUp", xOfPosition(3)));
        frame(pointer("pointerDown", xOfPosition(6), PointerButton.Right));
        expect([frame(pointer("pointerMove", xOfPosition(7))), valueOf(volume)]).toEqual([[], 3]);
    });

    test("a press on the label beside the track focuses the slider without moving it, and a drag from there moves nothing", () => {
        const volume = slider(LABEL);
        const labelX = TRACK_WIDTH + SLIDER_LABEL_GAP_COLUMNS;
        expect(frame(pointer("pointerDown", labelX))).toEqual([]);
        expect([frame(pointer("pointerMove", xOfPosition(2))), valueOf(volume), world.resources.get(UiFocus).focused]).toEqual([[], 0, volume]);
    });

    test("arrow keys step, Page keys step ten times, and Home and End go to the ends, each with one change", () => {
        const volume = slider("", {min: 0, max: FULL, value: MIDDLE});
        focused(volume);
        const keyed = (key: Key) => [frame(...tap(key)), valueOf(volume)];
        expect(keyed(Key.Right)).toEqual([["change volume"], MIDDLE + 1]);
        expect(keyed(Key.Up)).toEqual([["change volume"], MIDDLE + 2]);
        expect(keyed(Key.Left)).toEqual([["change volume"], MIDDLE + 1]);
        expect(keyed(Key.Down)).toEqual([["change volume"], MIDDLE]);
        expect(keyed(Key.PageUp)).toEqual([["change volume"], MIDDLE + SLIDER_PAGE_STEPS]);
        expect(keyed(Key.PageDown)).toEqual([["change volume"], MIDDLE]);
        expect(keyed(Key.Home)).toEqual([["change volume"], 0]);
        expect(keyed(Key.End)).toEqual([["change volume"], FULL]);
    });

    test("a key at the end it would pass emits no change but is still the slider's, and keys it does not use reach the game", () => {
        const volume = slider("", {min: 0, max: FULL, value: FULL});
        focused(volume);
        expect([frame(...tap(Key.Right)), valueOf(volume), input.keyboardClaimed]).toEqual([[], FULL, true]);
        expect([frame(...tap(Key.O)), input.keyboardClaimed]).toEqual([[], false]);
        expect([frame(...tap(Key.Escape)), input.keyboardClaimed]).toEqual([[], false]);
    });

    test("a disabled slider moves neither on a press nor on a key", () => {
        const volume = slider();
        focused(volume);
        component(entityManager, volume, UiInteractable).disabled = true;
        world.step();
        expect([frame(pointer("pointerDown", xOfPosition(4))), frame(...tap(Key.Right)), valueOf(volume)]).toEqual([[], [], 0]);
    });

    test("a slider with dragging switched off declares no drag and ignores presses and drags on its track, while keys still move it, and switching it back on restores dragging", () => {
        const volume = slider("", {min: 0, max: LAST_POSITION, dragEnabled: DRAG_DISABLED});
        expect(component(entityManager, volume, UiInteractable).drag).toBe(false);
        expect([frame(pointer("pointerDown", xOfPosition(4))), frame(pointer("pointerMove", xOfPosition(6))), valueOf(volume)]).toEqual([[], [], 0]);
        frame(pointer("pointerUp", xOfPosition(6)));
        focused(volume);
        expect([frame(...tap(Key.Right)), frame(...tap(Key.End)), valueOf(volume)]).toEqual([["change volume"], ["change volume"], LAST_POSITION]);
        frame(...tap(Key.Home));
        component(entityManager, volume, UiSlider).dragEnabled = true;
        world.step();
        expect(component(entityManager, volume, UiInteractable).drag).toBe(true);
        expect([frame(pointer("pointerDown", xOfPosition(2))), frame(pointer("pointerMove", xOfPosition(5))), valueOf(volume)]).toEqual([["change volume"], ["change volume"], 5]);
        frame(pointer("pointerUp", xOfPosition(5)));
        component(entityManager, volume, UiSlider).dragEnabled = DRAG_DISABLED;
        world.step();
        expect(component(entityManager, volume, UiInteractable).drag).toBe(false);
    });

    test("setting the value from code emits no change and moves the drawn thumb", () => {
        const volume = slider();
        expect(drawn().map(text => text.text)).toEqual(["[", FILLED, EMPTY.repeat(LAST_POSITION), "]"]);
        component(entityManager, volume, UiSlider).value = 4;
        expect(frame()).toEqual([]);
        expect(textsOf(world.resources.get(UiDrawList)).map(text => [text.text, text.x])).toEqual([
            ["[", 0],
            [FILLED.repeat(4), xOfPosition(0)],
            [FILLED, xOfPosition(4)],
            [EMPTY.repeat(LAST_POSITION - 4), xOfPosition(5)],
            ["]", xOfPosition(DEFAULT_SLIDER_TRACK_COLUMNS)],
        ]);
    });

    test("the track is drawn before the label, which starts after the track and a gap, and the node fits both", () => {
        const volume = slider(LABEL);
        const labelX = TRACK_WIDTH + SLIDER_LABEL_GAP_COLUMNS;
        const texts = drawn();
        expect(texts[texts.length - 1]).toEqual({x: labelX, color: TextColor.WHITE, text: LABEL});
        expect(component(entityManager, volume, UiRect).width).toBe(labelX + LABEL.length);
        expect(component(entityManager, slider(), UiRect).width).toBe(TRACK_WIDTH);
    });

    test("the theme's track width and colours apply until a slider overrides them, and a theme edit restyles on the next frame", () => {
        const theme = world.resources.insert(new UiSliderTheme());
        theme.fillColor = TextColor.GREEN;
        const themed = slider("", {min: 0, max: LAST_POSITION, value: 4});
        const own = slider("", {min: 0, max: LAST_POSITION, value: 4, fillColor: TextColor.YELLOW});
        const fills = () => drawn().filter(text => text.text === FILLED.repeat(4)).map(text => text.color);
        expect(fills()).toEqual([TextColor.GREEN, TextColor.YELLOW]);
        theme.trackColumns = NARROW_TRACK_COLUMNS;
        theme.fillColor = TextColor.CYAN;
        world.step();
        expect(drawn().filter(text => text.text.startsWith(FILLED) && text.text.length > 1).map(text => [text.text, text.color]))
            .toEqual([[FILLED.repeat(2), TextColor.CYAN], [FILLED.repeat(2), TextColor.YELLOW]]);
        expect(component(entityManager, themed, UiRect).width).toBe(NARROW_TRACK_COLUMNS + CAP_COLUMNS);
        expect(component(entityManager, own, UiRect).width).toBe(NARROW_TRACK_COLUMNS + CAP_COLUMNS);
    });

    test("an unthemed slider fills in its label's colour", () => {
        slider("", {min: 0, max: LAST_POSITION, value: 4});
        expect(drawn().find(text => text.text === FILLED.repeat(4))?.color).toBe(TextColor.WHITE);
    });

    test("a disabled slider draws its whole track in the theme's disabled colour, and enabling restores the track colours", () => {
        const theme = world.resources.insert(new UiSliderTheme());
        theme.fillColor = TextColor.GREEN;
        theme.disabledColor = TextColor.BLUE;
        const volume = slider("", {min: 0, max: LAST_POSITION, value: 4});
        const trackColors = () => [...new Set(drawn().map(text => text.color))];
        expect(trackColors()).toEqual([theme.trackColor, TextColor.GREEN, theme.thumbColor]);
        component(entityManager, volume, UiInteractable).disabled = true;
        world.step();
        expect(trackColors()).toEqual([TextColor.BLUE]);
        component(entityManager, volume, UiInteractable).disabled = false;
        world.step();
        expect(trackColors()).toEqual([theme.trackColor, TextColor.GREEN, theme.thumbColor]);
    });
});
