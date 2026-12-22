import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {FAKE_TEXT_METRICS, NARROW_ADVANCE, RescalableFakeTextMetrics, WIDE_ADVANCE} from "../../testing/fakeTextMetrics";
import {centreOf, componentOf, pointerAt, tapKey} from "../../testing/uiTestRig";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UiButtonTheme} from "../controls/uiButtonTheme";
import {UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_TEXT, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiDropdown} from "./uiDropdown";
import {DROPDOWN_INDICATOR_GAP_COLUMNS} from "./uiDropdownIndicator";
import {UiDropdownState} from "./uiDropdownState";
import {UI_DROPDOWN_SYSTEMS} from "./uiDropdownSystem";
import {DEFAULT_DROPDOWN_INDICATOR, UiDropdownTheme} from "./uiDropdownTheme";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UiText} from "../node/uiText";
import {UiTreeIndex} from "../node/uiTreeIndex";
import {TYPE_AHEAD_RESET_MS} from "../list/uiTypeAhead";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const FRUITS = ["Apple", "Banana", "Blueberry", "Cherry", "Date", "Elderberry", "Fig", "Grape", "Kiwi", "Lemon"];
const WIDEST_FRUIT_COLUMNS = "Elderberry".length;
const INDICATOR_COLUMNS = 1;
const DOUBLED_ADVANCES = 2;
const NARROW_OPTION = 0;
const FIXED_WIDTH = 8;
const HALF_ROW = 0.5;
const APPLE = 0;
const BANANA = 1;
const BLUEBERRY = 2;
const CHERRY = 3;
const LAST = FRUITS.length - 1;
const VISIBLE_ROWS = 4;
const EMPTY_X = 35;
const EMPTY_Y = 11;
const DROPDOWN_ROW_Y = 0;
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};

interface DrawnText {
    readonly x: number;
    readonly y: number;
    readonly color: number;
    readonly text: string;
}

function typed(text: string): InputEvent {
    return {type: "text", text};
}

function textsOf(list: UiDrawList): DrawnText[] {
    const texts: DrawnText[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        const glyphs = Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]));
        const base = command * UI_DRAW_FLOATS;
        texts.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], color: list.colors[command], text: String.fromCodePoint(...glyphs)});
    }
    return texts;
}

describe("UiDropdownSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let fruit: Entity;
    let other: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events.filter(event => event.type === "change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function dropdown(name: string, fields: Partial<UiDropdown>): Entity {
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
        return entityManager.createEntity(name, [Object.assign(new UiDropdown(), fields), button]);
    }

    function dropdownOf(entity: Entity): UiDropdown {
        return componentOf(entityManager, entity, UiDropdown);
    }

    function stateOf(entity: Entity): UiDropdownState {
        return componentOf(entityManager, entity, UiDropdownState);
    }

    function selected(): number {
        return dropdownOf(fruit).selected;
    }

    function highlighted(): number {
        return stateOf(fruit).highlighted;
    }

    function listOpen(): boolean {
        const popup = stateOf(fruit).popup;
        return popup !== NULL_ENTITY && entityManager.exists(popup);
    }

    function listFocused(): boolean {
        return listOpen() && world.resources.get(UiFocus).focused === stateOf(fruit).popup;
    }

    function click(entity: Entity): string[] {
        const [x, y] = centreOf(entityManager, entity);
        return [...frame(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y)), ...frame(pointerAt("pointerUp", x, y))];
    }

    function openByClick(): void {
        click(fruit);
        world.step();
    }

    function row(index: number): Entity {
        return stateOf(fruit).optionRows[index];
    }

    function focusFruit(): void {
        world.resources.getOrCreate(UiFocus).focus(fruit);
        world.step();
    }

    function drawn(): DrawnText[] {
        world.step();
        return textsOf(world.resources.get(UiDrawList));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_DROPDOWN_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        world.resources.insert(new UiDropdownTheme()).maxVisibleRows = VISIBLE_ROWS;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        fruit = dropdown("fruit", {options: [...FRUITS], selected: APPLE});
        other = entityManager.createEntity("other", [Object.assign(new UiText(), {text: "other"}), new UiInteractable()]);
        const layout = new UiLayout();
        layout.align = "start";
        layout.gap = 1;
        const root = entityManager.createEntity("root", [layout]);
        entityManager.addComponent(root, new Children(fruit, other));
        entityManager.addComponent(fruit, new Parent(root));
        entityManager.addComponent(other, new Parent(root));
        world.step();
    });

    test("the closed dropdown shows its selected option, then a gap and the indicator, sized to its widest option whatever is selected", () => {
        const indicatorX = WIDEST_FRUIT_COLUMNS + DROPDOWN_INDICATOR_GAP_COLUMNS;
        const shown = () => drawn().filter(text => text.y === DROPDOWN_ROW_Y).map(text => [text.text, text.x]);
        expect(shown()).toEqual([[DEFAULT_DROPDOWN_INDICATOR, indicatorX], [FRUITS[APPLE], 0]]);
        expect(componentOf(entityManager, fruit, UiRect).width).toBe(indicatorX + INDICATOR_COLUMNS);
        dropdownOf(fruit).selected = CHERRY;
        expect(shown()).toEqual([[DEFAULT_DROPDOWN_INDICATOR, indicatorX], [FRUITS[CHERRY], 0]]);
        expect(componentOf(entityManager, fruit, UiRect).width).toBe(indicatorX + INDICATOR_COLUMNS);
    });

    test("options that change resize the closed dropdown to the new widest, and an app-given width wins over the options", () => {
        dropdownOf(fruit).options = ["Fig", "Kiwi"];
        world.step();
        expect(componentOf(entityManager, fruit, UiRect).width).toBe("Kiwi".length + DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS);
        dropdownOf(fruit).options = [...FRUITS];
        entityManager.addComponent(fruit, Object.assign(new UiSize(), {widthMode: "fixed", width: FIXED_WIDTH}));
        world.step();
        world.step();
        expect([componentOf(entityManager, fruit, UiRect).width, componentOf(entityManager, fruit, UiText).trailingColumns])
            .toEqual([FIXED_WIDTH, DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS]);
    });

    test("under proportional text metrics the closed dropdown fits its widest option by advance and draws its label as font text", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        const narrow = "iii", wide = "WW";
        dropdownOf(fruit).options = [narrow, wide, "ab"];
        world.step();
        world.step();
        const widest = wide.length * WIDE_ADVANCE, label = narrow.length * NARROW_ADVANCE;
        expect([componentOf(entityManager, fruit, UiRect).width, componentOf(entityManager, fruit, UiText).trailingColumns])
            .toEqual([widest + DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS, widest - label + DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS]);
        const list = world.resources.get(UiDrawList);
        const kinds = Array.from(list.kinds.subarray(0, list.count));
        expect(kinds.includes(UI_DRAW_FONT_TEXT)).toBe(true);
        expect(textsOf(list).filter(text => text.y === DROPDOWN_ROW_Y).map(text => [text.text, text.x])).toEqual([[DEFAULT_DROPDOWN_INDICATOR, widest + DROPDOWN_INDICATOR_GAP_COLUMNS]]);
    });

    test("a dropdown laid out under column metrics refits its trailing width when the metrics or their version change", () => {
        const narrow = "iii", wide = "WW";
        Object.assign(dropdownOf(fruit), {options: [narrow, wide], selected: NARROW_OPTION});
        world.step();
        world.step();
        const trailing = () => componentOf(entityManager, fruit, UiText).trailingColumns;
        expect(trailing()).toBe(Math.max(narrow.length, wide.length) - narrow.length + DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS);
        const metrics = new RescalableFakeTextMetrics();
        world.resources.getOrCreate(UiLayoutHooks).text = metrics;
        world.step();
        expect(trailing()).toBe(wide.length * WIDE_ADVANCE - narrow.length * NARROW_ADVANCE + DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS);
        metrics.rescale(DOUBLED_ADVANCES);
        world.step();
        expect(trailing()).toBe(DOUBLED_ADVANCES * (wide.length * WIDE_ADVANCE - narrow.length * NARROW_ADVANCE) + DROPDOWN_INDICATOR_GAP_COLUMNS + INDICATOR_COLUMNS);
    });

    test("a disabled dropdown draws its indicator in the theme's disabled colour and its label in the button's, and enabling restores both", () => {
        const theme = world.resources.get(UiDropdownTheme);
        theme.indicatorColor = TextColor.GREEN;
        theme.disabledColor = TextColor.BRIGHT_BLACK;
        world.resources.insert(new UiButtonTheme()).disabledForeground = TextColor.BLUE;
        world.step();
        const colors = () => drawn().filter(text => text.y === DROPDOWN_ROW_Y).map(text => text.color);
        expect(colors()).toEqual([TextColor.GREEN, TextColor.WHITE]);
        componentOf(entityManager, fruit, UiInteractable).disabled = true;
        world.step();
        expect(colors()).toEqual([TextColor.BRIGHT_BLACK, TextColor.BLUE]);
        componentOf(entityManager, fruit, UiInteractable).disabled = false;
        world.step();
        expect(colors()).toEqual([TextColor.GREEN, TextColor.WHITE]);
    });

    test("an open list takes a theme edit on the next frame: its box, border, row colours and visible rows", () => {
        openByClick();
        const popup = stateOf(fruit).popup;
        const theme = world.resources.get(UiDropdownTheme);
        theme.popupBackground = TextColor.MAGENTA;
        theme.popupBorder = "none";
        theme.optionForeground = TextColor.YELLOW;
        theme.maxVisibleRows = VISIBLE_ROWS + 1;
        world.step();
        const box = componentOf(entityManager, popup, UiBox);
        expect([box.background, box.border, componentOf(entityManager, popup, UiSize).maxHeight]).toEqual([TextColor.MAGENTA, "none", VISIBLE_ROWS + 1]);
        expect(componentOf(entityManager, row(CHERRY), UiText).foreground).toBe(TextColor.YELLOW);
    });

    test("scrolling the dropdown out of its scroll region closes the open list with a cancel and no change", () => {
        const root = entityManager.getComponent<Parent>(fruit, Parent)!.entity;
        entityManager.addComponent(root, Object.assign(new UiScroll(), {verticalScrollEnabled: true, scrollbar: "never"}));
        entityManager.addComponent(root, Object.assign(new UiSize(), {heightMode: "fixed", height: 1}));
        world.step();
        openByClick();
        const popup = stateOf(fruit).popup;
        componentOf(entityManager, root, UiScroll).scrollY = 2;
        const seen: string[] = [];
        for (let step = 0; step < 2; step++) {
            seen.push(...frame());
            seen.push(...world.resources.get(UiEvents).events.filter(event => event.type === "cancel" && event.target === popup).map(() => "cancel list"));
        }
        world.step();
        expect([seen, listOpen(), stateOf(fruit).popup, entityManager.exists(popup), selected()]).toEqual([["cancel list"], false, NULL_ENTITY, false, APPLE]);
    });

    test("an open list that is scrolled only partly out of view stays open", () => {
        const root = entityManager.getComponent<Parent>(fruit, Parent)!.entity;
        entityManager.addComponent(root, Object.assign(new UiScroll(), {verticalScrollEnabled: true, scrollbar: "never"}));
        entityManager.addComponent(root, Object.assign(new UiSize(), {heightMode: "fixed", height: 2}));
        world.step();
        openByClick();
        componentOf(entityManager, root, UiScroll).scrollY = HALF_ROW;
        world.step();
        world.step();
        expect(listOpen()).toBe(true);
    });

    test("the list holds focus from the frame it opens, so Tab before it is laid out closes it instead of moving to the next widget", () => {
        entityManager.addComponent(other, new UiFocusable());
        world.step();
        focusFruit();
        frame(...tapKey(Key.Enter));
        const popup = stateOf(fruit).popup;
        expect([world.resources.get(UiFocus).focused, world.resources.get(UiTreeIndex).entities.includes(popup)]).toEqual([popup, false]);
        frame(...tapKey(Key.Tab));
        expect([listOpen(), stateOf(fruit).popup, world.resources.get(UiFocus).focused, input.keyboardClaimed]).toEqual([false, NULL_ENTITY, fruit, true]);
    });

    test("arrows and Enter in the frame the list first exists act on the list", () => {
        focusFruit();
        frame(...tapKey(Key.Enter));
        frame(...tapKey(Key.Down));
        expect([highlighted(), listOpen()]).toEqual([BANANA, true]);
        expect([frame(...tapKey(Key.Enter)), selected(), world.resources.get(UiFocus).focused]).toEqual([["change fruit"], BANANA, fruit]);
    });

    test("a list opened and chosen from in one frame hands focus back to the dropdown", () => {
        focusFruit();
        frame(...tapKey(Key.Down, ALT), ...tapKey(Key.Enter));
        world.step();
        expect([listOpen(), world.resources.get(UiFocus).focused]).toEqual([false, fruit]);
    });

    test("a click opens a list below the dropdown, at least as wide, with the selected option highlighted and focus in the list", () => {
        dropdownOf(fruit).selected = BANANA;
        world.step();
        expect(click(fruit)).toEqual([]);
        world.step();
        const popup = stateOf(fruit).popup;
        const popupRect = componentOf(entityManager, popup, UiRect), fruitRect = componentOf(entityManager, fruit, UiRect);
        expect([listFocused(), highlighted(), stateOf(fruit).optionRows.length]).toEqual([true, BANANA, FRUITS.length]);
        expect([popupRect.x, popupRect.y, popupRect.width >= fruitRect.width]).toEqual([fruitRect.x, fruitRect.y + fruitRect.height, true]);
        const highlight = world.resources.get(UiDropdownTheme).highlightBackground;
        expect(stateOf(fruit).optionRows.map(option => componentOf(entityManager, option, UiBox).background === highlight)).toEqual(FRUITS.map((_, index) => index === BANANA));
    });

    test("clicking the dropdown again closes the list without a change and keeps focus on the dropdown", () => {
        openByClick();
        const popup = stateOf(fruit).popup;
        expect(click(fruit)).toEqual([]);
        expect([entityManager.exists(popup), stateOf(fruit).popup, world.resources.get(UiFocus).focused, selected()]).toEqual([false, NULL_ENTITY, fruit, APPLE]);
    });

    test("clicking an option chooses it, closes the list and emits one change, and choosing the selected option emits none", () => {
        openByClick();
        expect([click(row(CHERRY)), selected(), listOpen(), world.resources.get(UiFocus).focused]).toEqual([["change fruit"], CHERRY, false, fruit]);
        openByClick();
        expect([click(row(CHERRY)), selected(), listOpen()]).toEqual([[], CHERRY, false]);
    });

    test("hovering an option highlights it", () => {
        openByClick();
        const [x, y] = centreOf(entityManager, row(BLUEBERRY));
        frame(pointerAt("pointerMove", x, y));
        expect([highlighted(), selected()]).toEqual([BLUEBERRY, APPLE]);
    });

    test("Enter, Space and Alt+ArrowDown on the focused dropdown open its list, Esc closes it, and Esc on the closed dropdown is left to the game", () => {
        focusFruit();
        for (const keys of [tapKey(Key.Enter), tapKey(Key.Space), tapKey(Key.Down, ALT)]) {
            frame(...keys);
            world.step();
            expect(listFocused()).toBe(true);
            frame(...tapKey(Key.Escape));
            expect([listOpen(), world.resources.get(UiFocus).focused, input.keyboardClaimed]).toEqual([false, fruit, true]);
        }
        frame(...tapKey(Key.Escape));
        expect(input.keyboardClaimed).toBe(false);
    });

    test("in the open list the arrows, Home, End and the page keys move the highlight without wrapping, and Enter chooses it with one change", () => {
        focusFruit();
        frame(...tapKey(Key.Enter));
        world.step();
        const moves = [Key.Up, Key.Down, Key.Down, Key.End, Key.Down, Key.Home, Key.PageDown, Key.PageUp].map(key => {
            frame(...tapKey(key));
            return highlighted();
        });
        expect(moves).toEqual([APPLE, BANANA, BLUEBERRY, LAST, LAST, APPLE, VISIBLE_ROWS, APPLE]);
        expect(selected()).toBe(APPLE);
        frame(...tapKey(Key.Down));
        frame(...tapKey(Key.Down));
        expect([frame(...tapKey(Key.Enter)), selected(), listOpen(), world.resources.get(UiFocus).focused]).toEqual([["change fruit"], BLUEBERRY, false, fruit]);
    });

    test("Space chooses the highlight, and Esc and Tab close the list without a change and hand focus back to the dropdown", () => {
        focusFruit();
        frame(...tapKey(Key.Enter));
        world.step();
        frame(...tapKey(Key.Down));
        expect([frame(...tapKey(Key.Space)), selected()]).toEqual([["change fruit"], BANANA]);
        for (const closing of [Key.Escape, Key.Tab]) {
            frame(...tapKey(Key.Enter));
            world.step();
            frame(...tapKey(Key.Down));
            expect([frame(...tapKey(closing)), selected(), listOpen(), world.resources.get(UiFocus).focused]).toEqual([[], BANANA, false, fruit]);
        }
    });

    test("on the closed dropdown the arrows step the selection with a change each, without opening, and stop at the ends", () => {
        focusFruit();
        expect([frame(...tapKey(Key.Down)), selected(), listOpen()]).toEqual([["change fruit"], BANANA, false]);
        expect([frame(...tapKey(Key.Up)), frame(...tapKey(Key.Up)), selected()]).toEqual([["change fruit"], [], APPLE]);
        expect([frame(...tapKey(Key.End)), selected()]).toEqual([["change fruit"], LAST]);
    });

    test("typing on the closed dropdown selects the next option starting with the letters typed, repeating a letter cycles, and a pause starts over", () => {
        focusFruit();
        expect([frame(typed("b")), selected(), input.keyboardClaimed]).toEqual([["change fruit"], BANANA, true]);
        expect([frame(typed("b")), selected()]).toEqual([["change fruit"], BLUEBERRY]);
        expect([frame(typed("l")), selected()]).toEqual([[], BLUEBERRY]);
        world.step(TYPE_AHEAD_RESET_MS);
        expect([frame(typed("c")), selected()]).toEqual([["change fruit"], CHERRY]);
        expect([frame(typed("e")), selected()]).toEqual([[], CHERRY]);
        world.step(TYPE_AHEAD_RESET_MS);
        expect([frame(typed("e")), selected()]).toEqual([["change fruit"], 5]);
    });

    test("typing in the open list moves the highlight, and a typed space extends the letters instead of choosing", () => {
        const spacedBerry = 2;
        dropdownOf(fruit).options = ["red apple", "redberry", "red berry"];
        world.step();
        focusFruit();
        frame(...tapKey(Key.Enter));
        world.step();
        frame(typed("r"), typed("e"), typed("d"));
        frame(...tapKey(Key.Space), typed(" "));
        frame(typed("b"));
        expect([highlighted(), selected(), listOpen()]).toEqual([spacedBerry, APPLE, true]);
        expect([frame(...tapKey(Key.Enter)), selected()]).toEqual([["change fruit"], spacedBerry]);
    });

    test("a press outside the list closes it without a change, and the focus goes where the press landed", () => {
        openByClick();
        frame(pointerAt("pointerDown", EMPTY_X, EMPTY_Y));
        frame(pointerAt("pointerUp", EMPTY_X, EMPTY_Y));
        expect([listOpen(), stateOf(fruit).popup, selected(), world.resources.get(UiFocus).focused]).toEqual([false, NULL_ENTITY, APPLE, NULL_ENTITY]);
    });

    test("the list shows the theme's number of rows, scrolled so the selected option is visible, and keeps the highlight in view", () => {
        dropdownOf(fruit).selected = LAST;
        world.step();
        openByClick();
        const popup = stateOf(fruit).popup;
        const scroll = componentOf(entityManager, popup, UiScroll);
        const popupRect = componentOf(entityManager, popup, UiRect), lastRect = componentOf(entityManager, row(LAST), UiRect);
        expect([scroll.scrollY, lastRect.y + lastRect.height <= popupRect.y + popupRect.height - 1]).toEqual([LAST - VISIBLE_ROWS + 1, true]);
        frame(...tapKey(Key.Home));
        expect(scroll.scrollY).toBe(0);
    });

    test("a disabled dropdown neither opens nor changes, by pointer, keys or typing", () => {
        focusFruit();
        componentOf(entityManager, fruit, UiInteractable).disabled = true;
        world.step();
        const changes = [...click(fruit), ...frame(...tapKey(Key.Enter)), ...frame(...tapKey(Key.Down)), ...frame(...tapKey(Key.Down, ALT)), ...frame(typed("b"))];
        world.step();
        expect([changes, listOpen(), selected()]).toEqual([[], false, APPLE]);
    });

    test("disabling a dropdown while its list is open closes the list", () => {
        openByClick();
        componentOf(entityManager, fruit, UiInteractable).disabled = true;
        world.step();
        world.step();
        expect([listOpen(), stateOf(fruit).popup]).toEqual([false, NULL_ENTITY]);
    });

    test("Alt+ArrowDown, ArrowDown and Enter in one frame choose without ever showing the list", () => {
        focusFruit();
        expect(frame(...tapKey(Key.Down, ALT), ...tapKey(Key.Down), ...tapKey(Key.Enter))).toEqual(["change fruit"]);
        world.step();
        const shown = world.resources.get(UiTreeIndex).entities.map(entity => entityManager.nameOf(entity));
        expect([selected(), stateOf(fruit).popup, world.resources.get(UiFocus).focused, shown]).toEqual([BANANA, NULL_ENTITY, fruit, ["root", "fruit", "other"]]);
    });
});
