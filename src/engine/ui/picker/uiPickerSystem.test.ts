import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UI_LIST_SYSTEMS} from "../list/uiListLookSystem";
import {NO_PICKER_CHOICE, pickerItem, UI_PICKER_ITEM_LISTINGS, UiPicker} from "./uiPicker";
import {UiPickerState} from "./uiPickerState";
import {UI_PICKER_SYSTEMS} from "./uiPickerSystem";
import {builtInUiPickerTheme, DEFAULT_PICKER_EMPTY_TEXT} from "./uiPickerTheme";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {UiRect} from "../node/uiRect";
import {UI_SCROLL_LAYOUT_SYSTEMS} from "../node/uiScrollLayoutSystem";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {UiListRow} from "../list/uiListRow";
import {FAKE_TEXT_METRICS} from "../../testing/fakeTextMetrics";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiSize} from "../node/uiSize";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {pickerPopupWidth} from "./uiPickerItems";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const ITEMS = [
    pickerItem("Sprite Renderer", "Rendering"),
    pickerItem("Box Collider", "Physics", "3D"),
    pickerItem("Sphere Collider", "Physics"),
    pickerItem("Audio Source", "Audio"),
];
const SPRITE_RENDERER = 0;
const BOX_COLLIDER = 1;
const SPHERE_COLLIDER = 2;
const AUDIO_GROUP = 1;
const OUTSIDE_X = 55;
const OUTSIDE_Y = 18;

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

describe("UiPickerSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let picker: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events.filter(event => event.type === "submit" || event.type === "change" || event.type === "cancel")
            .map(event => `${event.type} ${entityManager.nameOf(event.target)}${event.type === "submit" ? ` ${event.index}` : ""}`);
    }

    function stateOf(): UiPickerState {
        return component(entityManager, picker, UiPickerState);
    }

    function clickAt(x: number, y: number): string[] {
        return [...frame(pointer("pointerDown", x, y)), ...frame(pointer("pointerUp", x, y))];
    }

    function click(entity: Entity): string[] {
        const rect = component(entityManager, entity, UiRect);
        return clickAt(rect.x + 1, rect.y + rect.height / 2);
    }

    function open(): void {
        click(picker);
        world.step();
        world.step();
    }

    function isOpen(): boolean {
        return stateOf().popup !== NULL_ENTITY && entityManager.exists(stateOf().popup);
    }

    function type(text: string): string[] {
        return frame({type: "text", text});
    }

    function rowTexts(): string[] {
        world.step();
        const list = world.resources.get(UiDrawList);
        const listTop = component(entityManager, stateOf().list, UiRect).y;
        const texts: string[] = [];
        for (let command = 0; command < list.count; command++) {
            if (list.kinds[command] !== UI_DRAW_TEXT || list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_Y] < listTop) continue;
            const start = list.glyphStarts[command];
            texts.push(String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command])));
        }
        return texts;
    }

    function rowForegrounds(): number[] {
        const rows = entityManager.getComponent<Children>(stateOf().list, Children)?.children ?? [];
        return rows.filter(row => entityManager.isEnabled(row) && entityManager.hasComponent(row, UiListRow))
            .sort((a, b) => component(entityManager, a, UiListRow).index - component(entityManager, b, UiListRow).index)
            .map(row => component(entityManager, row, UiText).foreground);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"})]);
        picker = entityManager.createEntity("addComponent", [Object.assign(new UiPicker(), {items: [...ITEMS]}), Object.assign(new UiButton(), {border: "none"}),
            Object.assign(new UiText(), {text: "Add Component"}), new Parent(root)]);
        const outside = entityManager.createEntity("outside", [new UiText(), new UiInteractable(), new Parent(root)]);
        entityManager.addComponent(root, new Children(picker, outside));
        world.step();
    });

    test("a click on the picker opens a popup whose search field takes focus and whose list shows every item with its group and detail", () => {
        open();
        expect([isOpen(), world.resources.get(UiFocus).focused === stateOf().search]).toEqual([true, true]);
        expect(rowTexts()).toEqual(["Rendering: Sprite Renderer", "Physics: Box Collider  3D", "Physics: Sphere Collider", "Audio: Audio Source"]);
    });

    test("typing filters and ranks the list without a change event, and a query with no match shows the empty text", () => {
        open();
        expect(type("coll")).toEqual([]);
        expect(rowTexts()).toEqual(["Physics: Box Collider  3D", "Physics: Sphere Collider"]);
        component(entityManager, stateOf().search, UiTextField).text = "zzz";
        expect(rowTexts()).toEqual([DEFAULT_PICKER_EMPTY_TEXT]);
        expect([frame(...tap(Key.Enter)), isOpen()]).toEqual([[], true]);
    });

    test("Down moves the highlight and Enter chooses it with a submit carrying the item's index, then focus returns to the picker", () => {
        open();
        type("coll");
        frame(...tap(Key.Down));
        expect(frame(...tap(Key.Enter))).toEqual([`submit addComponent ${SPHERE_COLLIDER}`]);
        world.step();
        expect([isOpen(), component(entityManager, picker, UiPicker).chosen, world.resources.get(UiFocus).focused === picker]).toEqual([false, SPHERE_COLLIDER, true]);
    });

    test("Up stops at the first row and Escape closes with a cancel and no choice", () => {
        open();
        frame(...tap(Key.Up));
        const popup = stateOf().popup;
        const seen = frame(...tap(Key.Escape));
        world.step();
        expect([seen, isOpen(), entityManager.exists(popup), component(entityManager, picker, UiPicker).chosen]).toEqual([[`cancel ${entityManager.nameOf(popup)}`], false, false, NO_PICKER_CHOICE]);
    });

    test("a click on a row chooses that row's item", () => {
        open();
        type("box");
        const list = component(entityManager, stateOf().list, UiRect);
        expect(clickAt(list.x + 2, list.y)).toEqual([`submit addComponent ${BOX_COLLIDER}`]);
        world.step();
        expect(isOpen()).toBe(false);
    });

    test("a disabled item is dimmed unless highlighted, and neither Enter nor a click on it chooses it", () => {
        const disabledForeground = builtInUiPickerTheme().disabledForeground;
        component(entityManager, picker, UiPicker).items = ITEMS.map((item, index) => index === BOX_COLLIDER ? Object.assign(pickerItem(item.label, item.group, item.detail), {disabled: true}) : item);
        open();
        type("coll");
        frame(...tap(Key.Down));
        expect(rowForegrounds().map(foreground => foreground === disabledForeground)).toEqual([true, false]);
        frame(...tap(Key.Up));
        expect(frame(...tap(Key.Enter))).toEqual([]);
        const list = component(entityManager, stateOf().list, UiRect);
        expect([...clickAt(list.x + 2, list.y), isOpen()]).toEqual([true]);
    });

    test("a click outside closes the popup, and a click on the open picker closes it too", () => {
        open();
        clickAt(OUTSIDE_X, OUTSIDE_Y);
        world.step();
        expect([isOpen(), stateOf().popup]).toEqual([false, NULL_ENTITY]);
        open();
        click(picker);
        world.step();
        expect(isOpen()).toBe(false);
    });

    test("browsing items show only without a query and searching items only with one, and a kept-open item emits its submit without closing", () => {
        const browsing = {listing: UI_PICKER_ITEM_LISTINGS.browsing, keepsOpen: true}, searching = {listing: UI_PICKER_ITEM_LISTINGS.searching};
        component(entityManager, picker, UiPicker).items = [
            Object.assign(pickerItem("Physics ▸"), browsing), Object.assign(pickerItem("Audio ▸"), browsing),
            ...ITEMS.map(item => Object.assign(pickerItem(item.label, item.group, item.detail), searching)),
        ];
        open();
        expect(rowTexts()).toEqual(["Physics ▸", "Audio ▸"]);
        type("coll");
        expect(rowTexts()).toEqual(["Physics: Box Collider  3D", "Physics: Sphere Collider"]);
        component(entityManager, stateOf().search, UiTextField).text = "";
        world.step();
        frame(...tap(Key.Down));
        expect([frame(...tap(Key.Enter)), isOpen(), component(entityManager, picker, UiPicker).chosen]).toEqual([[`submit addComponent ${AUDIO_GROUP}`], true, NO_PICKER_CHOICE]);
    });

    test("new items highlight the picker's highlighted item when listed, and the first row otherwise", () => {
        const pickerComponent = component(entityManager, picker, UiPicker);
        pickerComponent.highlighted = SPHERE_COLLIDER;
        open();
        frame(...tap(Key.Enter));
        expect(pickerComponent.chosen).toBe(SPHERE_COLLIDER);
        pickerComponent.highlighted = NO_PICKER_CHOICE;
        open();
        type("sphere");
        pickerComponent.items = [...ITEMS];
        component(entityManager, stateOf().search, UiTextField).text = "";
        world.step();
        expect(frame(...tap(Key.Enter))).toEqual([`submit addComponent ${SPRITE_RENDERER}`]);
    });

    test("an open popup refits its width to the items when the text metrics change", () => {
        open();
        const theme = builtInUiPickerTheme();
        const popupWidth = () => component(entityManager, stateOf().popup, UiSize).minWidth;
        const fittedUnder = (metrics: UiTextMetrics) => pickerPopupWidth(ITEMS, component(entityManager, picker, UiRect).width, theme, metrics);
        expect(popupWidth()).toBe(fittedUnder(COLUMN_METRICS));
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        world.step();
        expect(popupWidth()).toBe(fittedUnder(FAKE_TEXT_METRICS));
        expect(fittedUnder(FAKE_TEXT_METRICS)).not.toBe(fittedUnder(COLUMN_METRICS));
    });
});
