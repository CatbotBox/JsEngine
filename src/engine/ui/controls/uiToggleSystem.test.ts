import {beforeEach, describe, expect, test} from "../../testing/harness";
import {changesAfter, clickAt, componentOf, createUiTestWorld, drawnTextsOf, focusOn, labelled, spawnRoot, tapKey} from "../../testing/uiTestRig";
import type {DrawnText} from "../../testing/uiTestRig";
import {UI_TOGGLE_SYSTEMS} from "./uiToggleSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UI_BUTTON_SYSTEMS} from "./uiButtonSystem";
import type {Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {TextColor} from "../../rendering/textColor";
import {UiButton} from "./uiButton";
import {UiButtonTheme} from "./uiButtonTheme";
import {UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiInteractable} from "../input/uiInteractable";
import {UiRect} from "../node/uiRect";
import {UiToggle} from "./uiToggle";
import {TOGGLE_LABEL_GAP_COLUMNS} from "./uiToggleIndicator";
import {UiToggleTheme} from "./uiToggleTheme";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const LABEL = "Sound";
const CHECKBOX_COLUMNS = 3;
const SWITCH_COLUMNS = 4;
const INSIDE_X = 1;
const INSIDE_Y = 0;

describe("UiToggleSystem", () => {
    let world: World;
    let entityManager: EntityManager;

    function changes(...events: readonly InputEvent[]): string[] {
        return changesAfter(world, events);
    }

    function clicked(button: PointerButton = PointerButton.Left): string[] {
        return changes(...clickAt(INSIDE_X, INSIDE_Y, button));
    }

    function toggle(label: string = LABEL, fields: Partial<UiToggle> = {}): Entity {
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
        const entity = entityManager.createEntity("sound", [Object.assign(new UiToggle(), fields), button, labelled(label)]);
        spawnRoot(entityManager, [entity]);
        world.step();
        return entity;
    }

    function isOn(entity: Entity): boolean {
        return componentOf(entityManager, entity, UiToggle).on;
    }

    function drawn(): DrawnText[] {
        world.step();
        return drawnTextsOf(world.resources.get(UiDrawList));
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("a left click flips the toggle and emits one change at it in the same frame", () => {
        const sound = toggle();
        expect([clicked(), isOn(sound), world.resources.get(UiEvents).changed(sound)]).toEqual([["change sound"], true, true]);
        expect([clicked(), isOn(sound)]).toEqual([["change sound"], false]);
        expect([clicked(PointerButton.Right), isOn(sound)]).toEqual([[], false]);
    });

    test("Enter and Space on the focused toggle flip it, each with one change", () => {
        const sound = toggle();
        focusOn(world, sound);
        expect([changes(...tapKey(Key.Enter)), isOn(sound)]).toEqual([["change sound"], true]);
        expect([changes(...tapKey(Key.Space)), isOn(sound)]).toEqual([["change sound"], false]);
    });

    test("a disabled toggle flips neither on a click nor on Enter", () => {
        const sound = toggle();
        focusOn(world, sound);
        componentOf(entityManager, sound, UiInteractable).disabled = true;
        world.step();
        expect([clicked(), changes(...tapKey(Key.Enter)), isOn(sound)]).toEqual([[], [], false]);
    });

    test("setting on from code emits no change and redraws the indicator", () => {
        const sound = toggle();
        expect(drawn()[0].text).toBe("[ ]");
        componentOf(entityManager, sound, UiToggle).on = true;
        expect(changes()).toEqual([]);
        expect(drawnTextsOf(world.resources.get(UiDrawList))[0].text).toBe("[x]");
    });

    test("the indicator is drawn before the label, which starts after the indicator and a gap, and the node fits both", () => {
        const sound = toggle();
        const labelX = CHECKBOX_COLUMNS + TOGGLE_LABEL_GAP_COLUMNS;
        expect(drawn().map(text => [text.text, text.x])).toEqual([["[ ]", 0], [LABEL, labelX]]);
        expect(componentOf(entityManager, sound, UiRect).width).toBe(labelX + LABEL.length);
        const unlabelled = toggle("");
        expect(componentOf(entityManager, unlabelled, UiRect).width).toBe(CHECKBOX_COLUMNS);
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
        expect(componentOf(entityManager, themed, UiRect).width).toBe(SWITCH_COLUMNS + TOGGLE_LABEL_GAP_COLUMNS + LABEL.length);
        expect(componentOf(entityManager, own, UiRect).width).toBe(CHECKBOX_COLUMNS + TOGGLE_LABEL_GAP_COLUMNS + LABEL.length);
    });

    test("a disabled toggle draws its indicator in the theme's disabled colour and its label in the button's, and enabling restores both", () => {
        const theme = world.resources.insert(new UiToggleTheme());
        theme.onColor = TextColor.GREEN;
        theme.disabledColor = TextColor.BRIGHT_BLACK;
        world.resources.insert(new UiButtonTheme()).disabledForeground = TextColor.BLUE;
        const sound = toggle(LABEL, {on: true});
        const colors = () => drawn().map(text => text.color);
        expect(colors()).toEqual([TextColor.GREEN, TextColor.WHITE]);
        componentOf(entityManager, sound, UiInteractable).disabled = true;
        world.step();
        expect(colors()).toEqual([TextColor.BRIGHT_BLACK, TextColor.BLUE]);
        componentOf(entityManager, sound, UiInteractable).disabled = false;
        world.step();
        expect(colors()).toEqual([TextColor.GREEN, TextColor.WHITE]);
    });
});
