import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, centreOf, changesAfter, componentOf, createUiTestWorld, drawnTextsOf, focusOn, labelled, pointerAt, spawnRoot, tapKey} from "../../testing/uiTestRig";
import type {Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiFoldout} from "./uiFoldout";
import {UiFoldoutState} from "./uiFoldoutState";
import {UI_FOLDOUT_SYSTEMS} from "./uiFoldoutSystem";
import {UiFoldoutTheme} from "./uiFoldoutTheme";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiToggle} from "../controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../controls/uiToggleSystem";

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

describe("UiFoldoutSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let foldout: Entity;
    let first: Entity;
    let second: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        return changesAfter(world, events);
    }

    function header(): Entity {
        return componentOf(entityManager, foldout, UiFoldoutState).header;
    }

    function click(entity: Entity): string[] {
        const [x, y] = centreOf(entityManager, entity);
        return [...frame(pointerAt("pointerDown", x, y)), ...frame(pointerAt("pointerUp", x, y))];
    }

    function bodyShown(): boolean[] {
        return [entityManager.isEnabled(first), entityManager.isEnabled(second)];
    }

    function drawn(): string[] {
        world.step();
        return drawnTextsOf(world.resources.get(UiDrawList)).map(text => `${text.x},${text.y} ${text.text}`);
    }

    function isOpen(): boolean {
        return componentOf(entityManager, foldout, UiFoldout).open;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_FOLDOUT_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        first = entityManager.createEntity("first", [labelled("first")]);
        second = entityManager.createEntity("second", [labelled("second")]);
        foldout = entityManager.createEntity("transform", [Object.assign(new UiFoldout(), {label: LABEL})]);
        attachChildren(entityManager, foldout, [first, second]);
        spawnRoot(entityManager, [foldout], {align: "stretch"});
        world.step();
        world.step();
    });

    test("an open foldout draws a header row with the open glyph and its label above its body", () => {
        expect(drawn()).toEqual([`0,${HEADER_ROW} ▾ ${LABEL}`, `0,${FIRST_BODY_ROW} first`, `0,${SECOND_BODY_ROW} second`]);
        expect(componentOf(entityManager, foldout, Children).children[0]).toBe(header());
    });

    test("a click on the header closes the foldout, hides its body and emits one change; another click opens it again", () => {
        expect([click(header()), isOpen(), bodyShown()]).toEqual([["change transform"], false, [false, false]]);
        expect(drawn()).toEqual([`0,${HEADER_ROW} ▸ ${LABEL}`]);
        expect([click(header()), isOpen(), bodyShown()]).toEqual([["change transform"], true, [true, true]]);
    });

    test("Left closes and Right opens the focused header, Enter and Space toggle it, and a key that changes nothing is left alone", () => {
        focusOn(world, header());
        const seen = [frame(...tapKey(Key.Left)), frame(...tapKey(Key.Left)), frame(...tapKey(Key.Right)), frame(...tapKey(Key.Enter)), frame(...tapKey(Key.Space))];
        expect([seen, isOpen()]).toEqual([[["change transform"], [], ["change transform"], ["change transform"], ["change transform"]], true]);
    });

    test("a body child the owner disabled stays disabled when the foldout opens again", () => {
        entityManager.setEnabledState(second, false);
        componentOf(entityManager, foldout, UiFoldout).open = false;
        world.step();
        expect(bodyShown()).toEqual([false, false]);
        componentOf(entityManager, foldout, UiFoldout).open = true;
        world.step();
        expect(bodyShown()).toEqual([true, false]);
    });

    test("a child added while closed is hidden too, and every hidden child is remembered for the next open", () => {
        componentOf(entityManager, foldout, UiFoldout).open = false;
        world.step();
        const late = entityManager.createEntity("late", [Object.assign(new UiText(), {text: "late"}), new Parent(foldout)]);
        componentOf(entityManager, foldout, Children).addChild(late);
        world.step();
        expect([entityManager.isEnabled(late), componentOf(entityManager, foldout, UiFoldoutState).hiddenBody]).toEqual([false, [first, second, late]]);
        componentOf(entityManager, foldout, UiFoldout).open = true;
        world.step();
        expect([entityManager.isEnabled(late), ...bodyShown()]).toEqual([true, true, true]);
    });

    test("the trailing node moves into the header after the label, stays shown when closed, and clicking it does not fold", () => {
        const enabled = entityManager.createEntity("enabled", [new UiToggle(), Object.assign(new UiButton(), {border: "none", paddingX: 0})]);
        componentOf(entityManager, foldout, UiFoldout).trailing = enabled;
        world.step();
        world.step();
        expect(componentOf(entityManager, header(), Children).children).toEqual([componentOf(entityManager, foldout, UiFoldoutState).title, enabled]);
        expect([click(enabled), isOpen(), componentOf(entityManager, enabled, UiToggle).on]).toEqual([["change enabled"], true, true]);
        componentOf(entityManager, foldout, UiFoldout).open = false;
        world.step();
        expect(entityManager.isEnabled(enabled)).toBe(true);
    });

    test("the theme's header padding insets the title and makes the header taller, while the body keeps its place below", () => {
        world.resources.insert(Object.assign(new UiFoldoutTheme(), {headerPaddingLeft: HEADER_PADDING_LEFT, headerPaddingRight: HEADER_PADDING_RIGHT, headerPaddingY: HEADER_PADDING_Y}));
        world.step();
        world.step();
        const headerRect = componentOf(entityManager, header(), UiRect), title = componentOf(entityManager, componentOf(entityManager, foldout, UiFoldoutState).title, UiRect);
        expect([headerRect.height, title.x - headerRect.x, title.y - headerRect.y, headerRect.x + headerRect.width - (title.x + title.width)])
            .toEqual([TEXT_ROW + PADDED_SIDES * HEADER_PADDING_Y, HEADER_PADDING_LEFT, HEADER_PADDING_Y, HEADER_PADDING_RIGHT]);
        expect(componentOf(entityManager, first, UiRect).y).toBe(headerRect.y + headerRect.height);
    });

    test("a foldout's own title colour wins over the theme's, and the default colour leaves the theme's", () => {
        const titleOf = () => componentOf(entityManager, componentOf(entityManager, foldout, UiFoldoutState).title, UiText).foreground;
        expect(titleOf()).toBe(new UiFoldoutTheme().titleForeground);
        componentOf(entityManager, foldout, UiFoldout).titleForeground = MUTED_TITLE;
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
