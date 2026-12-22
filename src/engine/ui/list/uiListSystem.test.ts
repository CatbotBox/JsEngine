import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {BeforeTranslationSystemGroup, createSystems, ENTITIES_INCLUDING_DISABLED, EntityQuery, NULL_ENTITY, System, Unchanged, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../../scene/engineComponentSchemas";
import {PrefabAsset} from "../../scene/prefabAsset";
import {prefabSpawnerOf} from "../../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../scene/sceneDocument";
import {serializeWorld} from "../../scene/sceneSerialization";
import {deserializeInto} from "../../scene/sceneDeserialization";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox, uiBoxBorderColor} from "../node/uiBox";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {DEFAULT_LIST_OVERSCAN_ROWS, UiList} from "./uiList";
import {UiListLabels} from "./uiListLabels";
import type {UiListLabelProvider} from "./uiListLabels";
import {UiListRow} from "./uiListRow";
import {OVERSCANNED_SIDES, PARTLY_SHOWN_ROWS} from "./uiListRows";
import {scrollToListRow, selectListRow, selectListRows} from "./uiListSelecting";
import {UiListSelection} from "./uiListSelection";
import {UiListSpacer} from "./uiListSpacer";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {builtInUiListTheme} from "./uiListTheme";
import {UI_SCROLL_LAYOUT_SYSTEMS} from "../node/uiScrollLayoutSystem";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {NO_UI_STATE, UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {TYPE_AHEAD_RESET_MS} from "./uiTypeAhead";

const SCREEN_WIDTH = 30;
const SCREEN_HEIGHT = 12;
const LIST_WIDTH = 20;
const VIEWPORT_ROWS = 5;
const ROW_COUNT = 100;
const LAST_ROW = ROW_COUNT - 1;
const OVERSCAN_ROWS = DEFAULT_LIST_OVERSCAN_ROWS;
const DEFAULT_POOL = VIEWPORT_ROWS + PARTLY_SHOWN_ROWS + OVERSCANNED_SIDES * OVERSCAN_ROWS;
const SETTLE_STEPS = 3;
const GALLERY_ROWS = 10_000;
const SCROLL_STRIDE_ROWS = 37;
const FRUITS = ["apple", "banana", "cherry", "date", "elderberry"];
const ROW_PREFAB_PATH = "prefabs/row.prefab.json";
const ROW_PREFAB_PADDING = 2;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const CTRL_SHIFT: Modifiers = {...NO_MODIFIERS, ctrl: true, shift: true};
const ENABLED_ONLY = {includeEntity: true as const};

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function fruitLabel(index: number): string {
    return `${FRUITS[index % FRUITS.length]} ${index}`;
}

class FruitLabels implements UiListLabelProvider {
    public constructor(private readonly _list: Entity) {
    }

    public labelsRowsOf(list: Entity): boolean {
        return list === this._list;
    }

    public labelOf(_list: Entity, index: number): string {
        return fruitLabel(index);
    }
}

class RowLabelFillSystem extends System {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);

    onUpdate() {
        this._rows.stream({read: {row: UiListRow}, write: {text: UiText}}, {filterLastUpdated: this.lastUpdateStamp}).consume(({row, text}) => {
            const label = fruitLabel(row.index);
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}

class RowRevealSystem extends System {
    public list: Entity = NULL_ENTITY;
    public row = NO_ROW_INDEX;

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate() {
        if (this.row === NO_ROW_INDEX) return;
        scrollToListRow(this.world, this.list, this.row);
        this.row = NO_ROW_INDEX;
    }
}

describe("UiListSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let rows: EntityQuery;
    let names: Entity;
    let changes = 0;
    let activations: number[] = [];

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
        const uiEvents = world.resources.get(UiEvents);
        changes += uiEvents.of("change").filter(event => event.target === names).length;
        activations.push(...uiEvents.of("activate").filter(event => event.target === names).map(event => event.index));
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function list(fields: Partial<UiList>, size: Partial<UiSize> = {}): Entity {
        const sized = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: VIEWPORT_ROWS}, size);
        return entityManager.createEntity("names", [Object.assign(new UiList(), fields), sized]);
    }

    function listOf(entity: Entity = names): UiList {
        return component(entityManager, entity, UiList);
    }

    function selectionOf(entity: Entity = names): UiListSelection {
        return component(entityManager, entity, UiListSelection);
    }

    function scrollOf(entity: Entity = names): UiScroll {
        return component(entityManager, entity, UiScroll);
    }

    function rowEntities(options: typeof ENABLED_ONLY | typeof ENTITIES_INCLUDING_DISABLED): Entity[] {
        const found: Entity[] = [];
        rows.stream({read: {row: UiListRow}}, options).forEach(({entity, row}) => {
            if (row.list === names) found.push(entity);
        });
        return found;
    }

    function shownRows(): number[] {
        return rowEntities(ENABLED_ONLY).map(entity => component(entityManager, entity, UiListRow).index).sort((a, b) => a - b);
    }

    function poolSize(): number {
        return rowEntities(ENTITIES_INCLUDING_DISABLED).length;
    }

    function rowShowing(index: number): Entity {
        const found = rowEntities(ENABLED_ONLY).find(entity => component(entityManager, entity, UiListRow).index === index);
        if (found === undefined) throw new Error(`no shown row holds index ${index}`);
        return found;
    }

    function rowRect(index: number): {x: number, y: number, width: number, height: number} {
        const rect = component(entityManager, rowShowing(index), UiRect);
        return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
    }

    function press(index: number, modifiers: Modifiers = NO_MODIFIERS): void {
        const rect = rowRect(index);
        const x = rect.x + 1, y = rect.y + rect.height / 2;
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...modifiers});
        frame({type: "pointerUp", button: PointerButton.Left, x, y, ...modifiers});
    }

    function keys(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        frame(...tap(key, modifiers));
        frame();
    }

    function focusNames(): void {
        world.resources.getOrCreate(UiFocus).focus(names);
        settle();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_LIST_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        rows = new EntityQuery(world, [UiListRow]);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        changes = 0;
        activations = [];
    });

    describe("rows", () => {
        beforeEach(() => {
            names = list({rowCount: ROW_COUNT, selection: "multi"});
            settle();
        });

        test("a list pools rows for its viewport plus overscan, places each at its index times the row height, and scrolls over every row", () => {
            expect([poolSize(), shownRows()]).toEqual([DEFAULT_POOL, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]]);
            expect(rowRect(3)).toEqual({x: 0, y: 3, width: LIST_WIDTH - 1, height: 1});
            expect([scrollOf().contentWidth, scrollOf().contentHeight]).toEqual([LIST_WIDTH, ROW_COUNT]);
            expect(scrollOf().verticalTrackLength).toBe(VIEWPORT_ROWS);
        });

        test("scrolling recycles the pool to the shown window without growing it", () => {
            const pool = new Set(rowEntities(ENTITIES_INCLUDING_DISABLED));
            scrollOf().scrollY = 50;
            settle();
            expect(shownRows()).toEqual([48, 49, 50, 51, 52, 53, 54, 55, 56, 57]);
            expect(rowRect(50).y).toBe(0);
            expect(new Set(rowEntities(ENTITIES_INCLUDING_DISABLED))).toEqual(pool);
        });

        test("the wheel scrolls through the virtual extent and stops at its end", () => {
            const [x, y] = [1, 1];
            for (let i = 0; i < ROW_COUNT; i++) frame({type: "wheel", delta: -1, x, y, ...NO_MODIFIERS});
            settle();
            expect(scrollOf().scrollY).toBe(ROW_COUNT - VIEWPORT_ROWS);
            expect(shownRows()).toEqual([90, 91, 92, 93, 94, 95, 96, 97, 98, LAST_ROW]);
            expect(rowRect(LAST_ROW).y).toBe(VIEWPORT_ROWS - 1);
        });

        test("rows past a shrunk row count are parked, up to what the viewport can show, and return when it grows, and the selection drops rows past the end", () => {
            const pool = new Set(rowEntities(ENTITIES_INCLUDING_DISABLED));
            selectListRows(world, names, [1, 2, 50]);
            listOf().rowCount = 3;
            settle();
            expect([shownRows(), poolSize(), selectionOf().selected, selectionOf().cursor]).toEqual([[0, 1, 2], DEFAULT_POOL, [1, 2], 2]);
            listOf().rowCount = ROW_COUNT;
            settle();
            expect(shownRows()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
            expect(new Set(rowEntities(ENTITIES_INCLUDING_DISABLED))).toEqual(pool);
        });

        test("a shorter viewport shrinks the pool to the rows it can show plus overscan, keeping the shown rows", () => {
            component(entityManager, names, UiSize).height = 1;
            settle();
            const shown = rowEntities(ENABLED_ONLY);
            expect([shownRows(), poolSize()]).toEqual([[0, 1, 2, 3, 4, 5], 1 + PARTLY_SHOWN_ROWS + OVERSCANNED_SIDES * OVERSCAN_ROWS]);
            component(entityManager, names, UiSize).height = VIEWPORT_ROWS;
            settle();
            expect([shownRows(), poolSize()]).toEqual([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], DEFAULT_POOL]);
            expect(shown.every(row => rowEntities(ENTITIES_INCLUDING_DISABLED).includes(row))).toBe(true);
        });

        test("a fit-height list without maxHeight is capped at the screen, pools the rows it shows, and scrolls to its last row", () => {
            entityManager.destroyEntity(names);
            names = list({rowCount: ROW_COUNT}, {heightMode: "fit"});
            settle();
            const rect = component(entityManager, names, UiRect);
            expect([rect.height, scrollOf().verticalTrackLength, scrollOf().contentHeight]).toEqual([SCREEN_HEIGHT, SCREEN_HEIGHT, ROW_COUNT]);
            expect(poolSize()).toBe(SCREEN_HEIGHT + PARTLY_SHOWN_ROWS + OVERSCANNED_SIDES * OVERSCAN_ROWS);
            scrollOf().scrollY = ROW_COUNT;
            settle();
            expect(scrollOf().scrollY).toBe(ROW_COUNT - SCREEN_HEIGHT);
            expect(shownRows().at(-1)).toBe(LAST_ROW);
            expect(rowRect(LAST_ROW).y).toBe(SCREEN_HEIGHT - 1);
        });

        test("a fit-height list under a header in a fixed panel takes the rows left over and scrolls to its last row", () => {
            entityManager.destroyEntity(names);
            const panelRows = 10, headerRows = 1;
            names = list({rowCount: GALLERY_ROWS}, {heightMode: "fit"});
            const header = entityManager.createEntity("header", [Object.assign(new UiText(), {text: "Rows"})]);
            const column = entityManager.createEntity("column", [new UiLayout(), new Children(header, names)]);
            entityManager.addComponent(header, new Parent(column));
            entityManager.addComponent(names, new Parent(column));
            const panelSize = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: panelRows});
            const panel = entityManager.createEntity("panel", [new UiLayout(), panelSize, new Children(column)]);
            entityManager.addComponent(column, new Parent(panel));
            settle();
            const listRows = panelRows - headerRows;
            expect([component(entityManager, column, UiRect).height, component(entityManager, names, UiRect).height]).toEqual([panelRows, listRows]);
            scrollOf().scrollY = GALLERY_ROWS;
            settle();
            expect(scrollOf().scrollY).toBe(GALLERY_ROWS - listRows);
            expect(shownRows().at(-1)).toBe(GALLERY_ROWS - 1);
            expect(rowRect(GALLERY_ROWS - 1).y).toBe(headerRows + listRows - 1);
        });

        test("a taller row height grows the extent and spaces the rows, dropping the rows the viewport can no longer show", () => {
            listOf().rowHeight = 2;
            settle();
            expect(scrollOf().contentHeight).toBe(2 * ROW_COUNT);
            expect(shownRows()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
            expect(rowRect(2)).toEqual({x: 0, y: 4, width: LIST_WIDTH - 1, height: 2});
            expect(poolSize()).toBe(shownRows().length);
        });

        test("destroying the list destroys its rows and its spacer", () => {
            entityManager.destroyEntity(names);
            settle();
            expect(new EntityQuery(world, [UiListRow]).entityCountIncludingDisabled()).toBe(0);
            expect(new EntityQuery(world, [UiSize]).entityCountIncludingDisabled()).toBe(0);
        });

        test("a leftover spacer from a saved scene is destroyed instead of doubling the scroll extent", () => {
            const leftover = Object.assign(new UiListSpacer(), {list: names});
            const leftoverSize = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: 0, height: ROW_COUNT});
            entityManager.createEntity("names.spacer", [leftover, leftoverSize, new Parent(names)]);
            settle();
            expect(new EntityQuery(world, [UiListSpacer]).entityCountIncludingDisabled()).toBe(1);
            expect(scrollOf().contentHeight).toBe(ROW_COUNT);
        });

        test("scrolling a 10 000-row list from top to bottom keeps the pool the same rows and the same size", () => {
            listOf().rowCount = GALLERY_ROWS;
            settle();
            const pool = new Set(rowEntities(ENTITIES_INCLUDING_DISABLED));
            const allRows = new EntityQuery(world, [UiListRow]);
            const maxScroll = GALLERY_ROWS - VIEWPORT_ROWS;
            let frames = 0;
            for (let scrollY = 0; scrollY < maxScroll; scrollY = Math.min(maxScroll, scrollY + SCROLL_STRIDE_ROWS)) {
                scrollOf().scrollY = scrollY;
                frame();
                frames++;
                expect(allRows.entityCountIncludingDisabled()).toBe(DEFAULT_POOL);
                expect(rowShowing(scrollY) !== undefined).toBe(true);
            }
            scrollOf().scrollY = maxScroll;
            settle();
            expect(frames).toBeGreaterThan(GALLERY_ROWS / SCROLL_STRIDE_ROWS - 1);
            expect(shownRows().at(-1)).toBe(GALLERY_ROWS - 1);
            expect(new Set(rowEntities(ENTITIES_INCLUDING_DISABLED))).toEqual(pool);
        });
    });

    describe("selection", () => {
        beforeEach(() => {
            names = list({rowCount: ROW_COUNT, selection: "multi"});
            settle();
        });

        test("a press selects its row, Ctrl toggles, Shift selects from the anchor, and Ctrl+Shift adds the range, each reporting change", () => {
            press(1);
            expect([selectionOf().selected, selectionOf().cursor, selectionOf().anchor, changes]).toEqual([[1], 1, 1, 1]);
            press(3, CTRL);
            expect([selectionOf().selected, selectionOf().anchor]).toEqual([[1, 3], 3]);
            press(4, SHIFT);
            expect([selectionOf().selected, selectionOf().anchor]).toEqual([[3, 4], 3]);
            press(0, CTRL_SHIFT);
            expect([selectionOf().selected, selectionOf().cursor, changes]).toEqual([[0, 1, 2, 3, 4], 0, 4]);
            press(0, CTRL_SHIFT);
            expect(changes).toBe(4);
        });

        test("a plain press on a row of a multi-selection keeps the selection until the release, which then selects only that row", () => {
            selectListRows(world, names, [1, 2, 3]);
            settle();
            const rect = rowRect(2);
            const x = rect.x + 1, y = rect.y + rect.height / 2;
            frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            expect([selectionOf().selected, changes]).toEqual([[1, 2, 3], 0]);
            frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            expect([selectionOf().selected, selectionOf().cursor, changes]).toEqual([[2], 2, 1]);
            selectListRows(world, names, [1, 2, 3]);
            settle();
            press(2, CTRL);
            expect(selectionOf().selected).toEqual([1, 3]);
            press(4);
            expect([selectionOf().selected, changes]).toEqual([[4], 3]);
        });

        test("a press on the scrollbar pages without selecting, and a disabled list ignores presses and keys", () => {
            const x = LIST_WIDTH - 1, y = VIEWPORT_ROWS - 1;
            frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            expect([selectionOf().selected, selectionOf().cursor, scrollOf().scrollY > 0]).toEqual([[], NO_ROW_INDEX, true]);
            scrollOf().scrollY = 0;
            component(entityManager, names, UiInteractable).disabled = true;
            settle();
            press(2);
            focusNames();
            keys(Key.Down);
            expect([selectionOf().selected, selectionOf().cursor, changes]).toEqual([[], NO_ROW_INDEX, 0]);
        });

        test("a single-selection list keeps one row: Ctrl toggles it off and Shift acts as a plain press", () => {
            listOf().selection = "single";
            press(3);
            press(4, SHIFT);
            expect(selectionOf().selected).toEqual([4]);
            press(1, CTRL);
            expect(selectionOf().selected).toEqual([1]);
            press(1, CTRL);
            expect([selectionOf().selected, selectionOf().cursor]).toEqual([[], 1]);
        });

        test("a list without selection only moves its cursor, and switching a multi selection to single keeps the cursor row", () => {
            selectListRows(world, names, [3, 4, 7]);
            listOf().selection = "single";
            settle();
            expect(selectionOf().selected).toEqual([7]);
            listOf().selection = "none";
            press(2);
            expect([selectionOf().selected, selectionOf().cursor, changes]).toEqual([[], 2, 0]);
        });

        test("the arrows move the cursor and select, Shift extends from the anchor, Ctrl moves only the cursor and Ctrl+Space toggles it", () => {
            focusNames();
            keys(Key.Down);
            expect([selectionOf().selected, selectionOf().cursor]).toEqual([[0], 0]);
            keys(Key.Down);
            keys(Key.Down);
            keys(Key.Down, SHIFT);
            keys(Key.Down, SHIFT);
            expect([selectionOf().selected, selectionOf().anchor, selectionOf().cursor]).toEqual([[2, 3, 4], 2, 4]);
            keys(Key.Down, CTRL);
            expect([selectionOf().selected, selectionOf().cursor]).toEqual([[2, 3, 4], 5]);
            keys(Key.Space, CTRL);
            expect(selectionOf().selected).toEqual([2, 3, 4, 5]);
            keys(Key.Space);
            expect(selectionOf().selected).toEqual([5]);
        });

        test("Home, End and the page keys move by whole viewports and scroll the cursor row into view, and Ctrl+A selects every row", () => {
            focusNames();
            keys(Key.End);
            expect([selectionOf().selected, scrollOf().scrollY]).toEqual([[LAST_ROW], ROW_COUNT - VIEWPORT_ROWS]);
            expect(shownRows().includes(LAST_ROW)).toBe(true);
            keys(Key.PageUp);
            expect([selectionOf().cursor, scrollOf().scrollY]).toEqual([LAST_ROW - VIEWPORT_ROWS, ROW_COUNT - VIEWPORT_ROWS - 1]);
            keys(Key.Home, SHIFT);
            expect([selectionOf().selected.length, selectionOf().anchor, scrollOf().scrollY]).toEqual([LAST_ROW - VIEWPORT_ROWS + 1, LAST_ROW - VIEWPORT_ROWS, 0]);
            keys(Key.Home);
            keys(Key.A, CTRL);
            expect(selectionOf().selected.length).toBe(ROW_COUNT);
            listOf().selection = "single";
            settle();
            frame(...tap(Key.A, CTRL));
            expect(selectionOf().selected.length).toBe(1);
        });

        test("Enter and a double-click activate a row and report its index", () => {
            focusNames();
            keys(Key.Down);
            keys(Key.Down);
            keys(Key.Enter);
            press(3);
            press(3);
            expect([activations, selectionOf().activated, world.resources.get(UiEvents).activated(names)]).toEqual([[1, 3], 3, true]);
            frame();
            expect(world.resources.get(UiEvents).activated(names)).toBe(false);
        });

        test("typing jumps to the next row whose label starts with the typed text, through a registered label provider", () => {
            focusNames();
            frame({type: "text", text: "c"});
            expect(selectionOf().cursor).toBe(NO_ROW_INDEX);
            const labels = world.resources.getOrCreate(UiListLabels);
            labels.add(new FruitLabels(names));
            frame({type: "text", text: "c"});
            expect([selectionOf().cursor, selectionOf().selected]).toEqual([2, [2]]);
            frame({type: "text", text: "c"});
            expect(selectionOf().cursor).toBe(7);
            world.step(TYPE_AHEAD_RESET_MS);
            frame({type: "text", text: "c"}, {type: "text", text: "h"}, {type: "text", text: "e"}, {type: "text", text: "r"}, {type: "text", text: "r"}, {type: "text", text: "y"}, {type: "text", text: " "}, {type: "text", text: "9"});
            expect(selectionOf().cursor).toBe(92);
            expect(shownRows().includes(92)).toBe(true);
        });

        test("the programmatic helpers select, replace and reveal rows without reporting change", () => {
            selectListRow(world, names, 70);
            settle();
            expect([selectionOf().selected, selectionOf().cursor, shownRows().includes(70), changes]).toEqual([[70], 70, true, 0]);
            selectListRows(world, names, [9, 3, 3, -1, ROW_COUNT, 5]);
            expect([selectionOf().selected, selectionOf().cursor]).toEqual([[3, 5, 9], 5]);
            scrollToListRow(world, names, 40);
            settle();
            expect(scrollOf().scrollY).toBe(40);
            scrollToListRow(world, names, 50);
            settle();
            expect(scrollOf().scrollY).toBe(50 - VIEWPORT_ROWS + 1);
        });

        test("scrollToListRow from a game system that runs after the UI input lands in the same frame, rows placed", () => {
            const revealer = world.getOrCreateSystem(RowRevealSystem);
            revealer.list = names;
            revealer.row = 60;
            frame();
            expect([scrollOf().scrollY, shownRows().includes(60), rowRect(60).y]).toEqual([60 - VIEWPORT_ROWS + 1, true, VIEWPORT_ROWS - 1]);
        });

        test("a reveal in the frame that spawns the first rows places them once they exist", () => {
            const empty = list({rowCount: 0});
            settle();
            listOf(empty).rowCount = ROW_COUNT;
            const revealer = world.getOrCreateSystem(RowRevealSystem);
            revealer.list = empty;
            revealer.row = 60;
            settle();
            const shown: number[] = [];
            rows.stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({row}) => {
                if (row.list === empty) shown.push(row.index);
            });
            expect([scrollOf(empty).scrollY, shown.includes(60)]).toEqual([60 - VIEWPORT_ROWS + 1, true]);
        });

        test("selected written directly, unsorted and with repeats, is put in order and shows on the rows", () => {
            selectionOf().selected = [9, 3, 3];
            settle();
            const shownSelected = rowEntities(ENABLED_ONLY).map(entity => component(entityManager, entity, UiListRow)).filter(row => row.selected).map(row => row.index).sort((a, b) => a - b);
            expect([selectionOf().selected, shownSelected]).toEqual([[3, 9], [3, 9]]);
        });
    });

    describe("look", () => {
        beforeEach(() => {
            names = list({rowCount: ROW_COUNT, selection: "multi"});
            settle();
        });

        function backgroundOf(index: number): TextColor {
            return component(entityManager, rowShowing(index), UiBox).background;
        }

        function foregroundOf(index: number): TextColor {
            return component(entityManager, rowShowing(index), UiText).foreground;
        }

        test("selected rows take the theme's selection colours, brighter while the list has focus, and the focused cursor row its cursor colour", () => {
            const style = builtInUiListTheme();
            selectListRows(world, names, [1, 2]);
            settle();
            expect([backgroundOf(1), foregroundOf(1), backgroundOf(0)]).toEqual([style.selectedRowBackground, style.selectedRowForeground, style.rowBackground]);
            expect(component(entityManager, rowShowing(0), UiBox).hoveredBackground).toBe(style.hoveredRowBackground);
            focusNames();
            expect([backgroundOf(1), backgroundOf(2), foregroundOf(2), foregroundOf(1)])
                .toEqual([style.focusedSelectedRowBackground, style.focusedSelectedRowBackground, style.cursorRowForeground, style.focusedSelectedRowForeground]);
            const cursorRow = component(entityManager, rowShowing(2), UiListRow);
            expect([cursorRow.selected, cursorRow.cursor, cursorRow.listFocused]).toEqual([true, true, true]);
        });

        test("the list shows its focused border while focus is anywhere inside it, and drops it once focus leaves", () => {
            const border = Object.assign(new UiBox(), {border: "single", borderColor: TextColor.BRIGHT_BLACK, focusedBorderColor: TextColor.BRIGHT_WHITE});
            entityManager.addComponent(names, border);
            const fieldSize = {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: 1} as const;
            const inner = entityManager.createEntity("inner", [new UiTextField(), Object.assign(new UiSize(), fieldSize), new Parent(names)]);
            const outside = entityManager.createEntity("outside", [new UiTextField(), Object.assign(new UiSize(), fieldSize)]);
            settle();
            const borderColor = () => uiBoxBorderColor(component(entityManager, names, UiBox), component(entityManager, names, UiState).bits);
            world.resources.get(UiFocus).focus(inner);
            settle();
            expect([borderColor(), component(entityManager, inner, UiState).focused]).toEqual([TextColor.BRIGHT_WHITE, true]);
            world.resources.get(UiFocus).focus(names);
            settle();
            expect(borderColor()).toBe(TextColor.BRIGHT_WHITE);
            world.resources.get(UiFocus).focus(outside);
            settle();
            expect([borderColor(), component(entityManager, names, UiState).bits]).toEqual([TextColor.BRIGHT_BLACK, NO_UI_STATE]);
        });

        test("a list's own colours win over the theme, and recycled rows repaint for the row they now hold", () => {
            listOf().selectedRowBackground = TextColor.GREEN;
            selectListRows(world, names, [60]);
            scrollOf().scrollY = 58;
            settle();
            expect(backgroundOf(60)).toBe(TextColor.GREEN);
            expect(backgroundOf(59)).toBe(builtInUiListTheme().rowBackground);
        });
    });

    describe("row prefab", () => {
        function rowPrefab(): PrefabAsset {
            const document = parseSceneDocument({
                format: SCENE_DOCUMENT_FORMAT,
                version: SCENE_DOCUMENT_VERSION,
                entities: [{id: FIRST_SCENE_ENTITY_ID, name: "fruitRow", enabled: true, components: {UiText: {text: "?"}, UiLayout: {paddingLeft: ROW_PREFAB_PADDING}}}],
            });
            return new PrefabAsset(ROW_PREFAB_PATH, document);
        }

        beforeEach(() => {
            const registry = new ComponentSchemaRegistry();
            registerEngineComponentSchemas(registry);
            prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
            world.getOrCreateSystem(RowLabelFillSystem);
            names = list({rowCount: ROW_COUNT, rowPrefab: rowPrefab()});
            settle();
        });

        test("each row is spawned from the prefab, keeps its components, and an app system refills the rows whose index changed", () => {
            const row = rowShowing(4);
            expect([entityManager.nameOf(row), component(entityManager, row, UiLayout).paddingLeft, entityManager.hasComponent(row, UiBox)]).toEqual(["fruitRow", ROW_PREFAB_PADDING, true]);
            expect(component(entityManager, row, UiText).text).toBe(fruitLabel(4));
            scrollOf().scrollY = 30;
            settle();
            expect(shownRows().map(index => component(entityManager, rowShowing(index), UiText).text)).toEqual(shownRows().map(fruitLabel));
        });

        test("replacing the prefab respawns the pool from the new prefab", () => {
            const before = new Set(rowEntities(ENTITIES_INCLUDING_DISABLED));
            listOf().rowPrefab = rowPrefab();
            settle();
            const after = rowEntities(ENTITIES_INCLUDING_DISABLED);
            expect([after.length, after.some(entity => before.has(entity)), shownRows()]).toEqual([DEFAULT_POOL, false, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]]);
        });
    });

    test("the selection, its anchor and the cursor survive a world snapshot reloaded into a fresh world, as hot reload does", () => {
        names = list({rowCount: ROW_COUNT, selection: "multi"});
        settle();
        selectListRows(world, names, [4, 7, 30]);
        selectionOf().cursor = 12;
        settle();
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const saved = serializeWorld(world, registry);
        const reloaded = new World({platform: new MemoryPlatform()});
        createSystems(reloaded, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS]);
        const loaded = deserializeInto(reloaded, registry, saved.document);
        const reloadedNames = loaded.entities[saved.entities.indexOf(names)];
        for (let step = 0; step < SETTLE_STEPS; step++) reloaded.step();
        const selection = component(reloaded.entityManager, reloadedNames, UiListSelection);
        expect([selection.selected, selection.anchor, selection.cursor]).toEqual([[4, 7, 30], 30, 12]);
    });
});
