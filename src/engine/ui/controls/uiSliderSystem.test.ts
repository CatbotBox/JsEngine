import {beforeEach, describe, expect, test} from "../../testing/harness";
import {changesAfter, componentOf, createUiTestWorld, drawnTextsOf, focusOn, labelled, pointerAt, spawnRoot, tapKey} from "../../testing/uiTestRig";
import type {DrawnText} from "../../testing/uiTestRig";
import {UI_SLIDER_SYSTEMS} from "./uiSliderSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UI_BUTTON_SYSTEMS} from "./uiButtonSystem";
import type {Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {TextColor} from "../../rendering/textColor";
import {UiButton} from "./uiButton";
import {UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiFocus} from "../input/uiFocus";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {UiSlider} from "./uiSlider";
import {SLIDER_PAGE_STEPS} from "./uiSliderKeys";
import {DEFAULT_SLIDER_TRACK_COLUMNS, UiSliderTheme} from "./uiSliderTheme";
import {SLIDER_LABEL_GAP_COLUMNS, sliderStartColumns} from "./uiSliderTrack";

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

function xOfPosition(position: number): number {
    return sliderStartColumns() + position;
}

describe("UiSliderSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function changes(...events: readonly InputEvent[]): string[] {
        return changesAfter(world, events);
    }

    function slider(label: string = "", fields: Partial<UiSlider> = {min: 0, max: LAST_POSITION}, buttonFirst: boolean = false): Entity {
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
        const sliderComponent = Object.assign(new UiSlider(), fields);
        const widget = buttonFirst ? [button, sliderComponent] : [sliderComponent, button];
        const entity = entityManager.createEntity("volume", [...widget, labelled(label)]);
        spawnRoot(entityManager, [entity]);
        world.step();
        return entity;
    }

    function valueOf(entity: Entity): number {
        return componentOf(entityManager, entity, UiSlider).value;
    }

    function drawn(): DrawnText[] {
        world.step();
        return drawnTextsOf(world.resources.get(UiDrawList));
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_SLIDER_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        input = world.resources.getOrCreate(Input);
    });

    test("a slider listed after its UiButton still declares the drag its track needs", () => {
        const volume = slider("", {min: 0, max: LAST_POSITION}, true);
        changes(pointerAt("pointerDown", xOfPosition(2), ROW_Y));
        expect([changes(pointerAt("pointerMove", xOfPosition(5), ROW_Y)), valueOf(volume)]).toEqual([["change volume"], 5]);
    });

    test("pressing the track jumps to that place and dragging moves the value, clamped past the ends, with a change only when it moves", () => {
        const volume = slider();
        expect([changes(pointerAt("pointerDown", xOfPosition(3), ROW_Y)), valueOf(volume)]).toEqual([["change volume"], 3]);
        expect([changes(pointerAt("pointerMove", xOfPosition(5), ROW_Y)), valueOf(volume)]).toEqual([["change volume"], 5]);
        expect([changes(pointerAt("pointerMove", PAST_TRACK_X, ROW_Y)), valueOf(volume)]).toEqual([["change volume"], LAST_POSITION]);
        expect(changes(pointerAt("pointerMove", PAST_TRACK_X - 1, ROW_Y))).toEqual([]);
        expect([changes(pointerAt("pointerMove", 0, ROW_Y)), valueOf(volume)]).toEqual([["change volume"], 0]);
        changes(pointerAt("pointerUp", 0, ROW_Y));
        expect([changes(pointerAt("pointerMove", xOfPosition(4), ROW_Y)), valueOf(volume)]).toEqual([[], 0]);
    });

    test("pressing where the thumb already is emits no change, and the right button moves nothing", () => {
        const volume = slider("", {min: 0, max: LAST_POSITION, value: 3});
        expect(changes(pointerAt("pointerDown", xOfPosition(3), ROW_Y))).toEqual([]);
        changes(pointerAt("pointerUp", xOfPosition(3), ROW_Y));
        changes(pointerAt("pointerDown", xOfPosition(6), ROW_Y, PointerButton.Right));
        expect([changes(pointerAt("pointerMove", xOfPosition(7), ROW_Y)), valueOf(volume)]).toEqual([[], 3]);
    });

    test("a press on the label beside the track focuses the slider without moving it, and a drag from there moves nothing", () => {
        const volume = slider(LABEL);
        const labelX = TRACK_WIDTH + SLIDER_LABEL_GAP_COLUMNS;
        expect(changes(pointerAt("pointerDown", labelX, ROW_Y))).toEqual([]);
        expect([changes(pointerAt("pointerMove", xOfPosition(2), ROW_Y)), valueOf(volume), world.resources.get(UiFocus).focused]).toEqual([[], 0, volume]);
    });

    test("arrow keys step, Page keys step ten times, and Home and End go to the ends, each with one change", () => {
        const volume = slider("", {min: 0, max: FULL, value: MIDDLE});
        focusOn(world, volume);
        const keyed = (key: Key) => [changes(...tapKey(key)), valueOf(volume)];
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
        focusOn(world, volume);
        expect([changes(...tapKey(Key.Right)), valueOf(volume), input.keyboardClaimed]).toEqual([[], FULL, true]);
        expect([changes(...tapKey(Key.O)), input.keyboardClaimed]).toEqual([[], false]);
        expect([changes(...tapKey(Key.Escape)), input.keyboardClaimed]).toEqual([[], false]);
    });

    test("a disabled slider moves neither on a press nor on a key", () => {
        const volume = slider();
        focusOn(world, volume);
        componentOf(entityManager, volume, UiInteractable).disabled = true;
        world.step();
        expect([changes(pointerAt("pointerDown", xOfPosition(4), ROW_Y)), changes(...tapKey(Key.Right)), valueOf(volume)]).toEqual([[], [], 0]);
    });

    test("switching dragging off takes away the drag interest and leaves only the keys to move the slider, and switching it back on restores it", () => {
        const volume = slider();
        componentOf(entityManager, volume, UiSlider).dragEnabled = DRAG_DISABLED;
        world.step();
        expect(componentOf(entityManager, volume, UiInteractable).drag).toBe(false);
        expect([changes(pointerAt("pointerDown", xOfPosition(4), ROW_Y)), changes(pointerAt("pointerMove", xOfPosition(6), ROW_Y)), valueOf(volume)]).toEqual([[], [], 0]);
        changes(pointerAt("pointerUp", xOfPosition(6), ROW_Y));
        focusOn(world, volume);
        expect([changes(...tapKey(Key.Right)), changes(...tapKey(Key.End)), valueOf(volume)]).toEqual([["change volume"], ["change volume"], LAST_POSITION]);
        changes(...tapKey(Key.Home));
        componentOf(entityManager, volume, UiSlider).dragEnabled = true;
        world.step();
        expect([changes(pointerAt("pointerDown", xOfPosition(2), ROW_Y)), changes(pointerAt("pointerMove", xOfPosition(5), ROW_Y)), valueOf(volume)]).toEqual([["change volume"], ["change volume"], 5]);
    });

    test("setting the value from code emits no change and moves the drawn thumb", () => {
        const volume = slider();
        expect(drawn().map(text => text.text)).toEqual(["[", FILLED, EMPTY.repeat(LAST_POSITION), "]"]);
        componentOf(entityManager, volume, UiSlider).value = 4;
        expect(changes()).toEqual([]);
        expect(drawnTextsOf(world.resources.get(UiDrawList)).map(text => [text.text, text.x])).toEqual([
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
        const {x, color, text} = drawn().at(-1)!;
        expect({x, color, text}).toEqual({x: labelX, color: TextColor.WHITE, text: LABEL});
        expect(componentOf(entityManager, volume, UiRect).width).toBe(labelX + LABEL.length);
        expect(componentOf(entityManager, slider(), UiRect).width).toBe(TRACK_WIDTH);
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
        expect([themed, own].map(entity => componentOf(entityManager, entity, UiRect).width)).toEqual([NARROW_TRACK_COLUMNS + CAP_COLUMNS, NARROW_TRACK_COLUMNS + CAP_COLUMNS]);
    });

    test("a disabled slider draws its whole track in the theme's disabled colour, and enabling restores the track colours", () => {
        const theme = world.resources.insert(new UiSliderTheme());
        theme.fillColor = TextColor.GREEN;
        theme.disabledColor = TextColor.BLUE;
        const volume = slider("", {min: 0, max: LAST_POSITION, value: 4});
        const trackColors = () => [...new Set(drawn().map(text => text.color))];
        expect(trackColors()).toEqual([theme.trackColor, TextColor.GREEN, theme.thumbColor]);
        componentOf(entityManager, volume, UiInteractable).disabled = true;
        world.step();
        expect(trackColors()).toEqual([TextColor.BLUE]);
        componentOf(entityManager, volume, UiInteractable).disabled = false;
        world.step();
        expect(trackColors()).toEqual([theme.trackColor, TextColor.GREEN, theme.thumbColor]);
    });
});
