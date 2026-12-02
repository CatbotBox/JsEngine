import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityQuery, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import type {System, SystemCtor} from "../../core/system";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Parent} from "../../translation/parent";
import {UI_DRAG_PHASES, UiDragDrop} from "../input/uiDragDrop";
import {UI_DRAG_DROP_SYSTEMS} from "../input/uiDragDropSystems";
import {UiDraggable} from "../input/uiDraggable";
import {UiEvents} from "../input/uiEvents";
import type {UiEventType} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {UiListSelection} from "./uiListSelection";
import {UiModal} from "../popup/uiModal";
import {UI_MODAL_SYSTEMS} from "../popup/uiModalSystems";
import {UI_LIST_SYSTEMS} from "./uiListSystems";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {setTreeNodeExpanded, treeRowAt, treeRowIndexOf} from "./uiTreeNodes";
import {beginTreeRename, treeRenameFieldOf} from "./uiTreeRenaming";
import {UiTreeSources} from "./uiTreeSources";
import type {UiTreeSource} from "./uiTreeSources";
import {DEFAULT_TREE_INDENT_COLUMNS, TREE_DISCLOSURE_COLUMNS, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewState} from "./uiTreeViewState";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeViewSystems";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const VIEW_WIDTH = 30;
const VIEW_ROWS = 6;
const OTHER_FIELD_X = 32;
const OTHER_FIELD_WIDTH = 6;
const SETTLE_STEPS = 3;
const ROW_PADDING_X = 1;
const LABEL_COLUMN = 4;
const DRAG_DISTANCE = 3;
const SCROLLED_ROWS = 2;
const COLLAPSED = false;
const EXPANDED = true;
const NO_KEYS: readonly UiTreeKey[] = [];
const ENABLED_ONLY = {includeEntity: true as const};
const RENAME_OUTCOMES: readonly UiEventType[] = ["submit", "cancel", "activate"];
const TREE_SYSTEMS: readonly SystemCtor<System>[] = [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS];
const MODAL_KEYS_FIRST: readonly SystemCtor<System>[] = [...UI_INPUT_SYSTEMS, ...UI_MODAL_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS];
const RENAME_KEYS_FIRST: readonly SystemCtor<System>[] = [...TREE_SYSTEMS, ...UI_MODAL_SYSTEMS];

const PLANETS: ReadonlyMap<UiTreeKey, readonly UiTreeKey[]> = new Map<UiTreeKey, readonly UiTreeKey[]>([
    ["sun", ["mercury", "earth", "mars"]],
    ["earth", ["moon"]],
    ["mars", ["phobos", "deimos"]],
]);
const PLANET_ROOTS: readonly UiTreeKey[] = ["sun", "comet"];

interface Outcome {
    readonly type: UiEventType;
    readonly index: number;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function depthLeadingColumns(depth: number): number {
    return depth * DEFAULT_TREE_INDENT_COLUMNS + TREE_DISCLOSURE_COLUMNS;
}

class MapTreeSource implements UiTreeSource {
    public constructor(private readonly _view: () => Entity) {
    }

    public sourcesTreeOf(view: Entity): boolean {
        return view === this._view();
    }

    public versionOf(): number {
        return 0;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return PLANET_ROOTS;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return PLANETS.get(key) ?? NO_KEYS;
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return String(key);
    }
}

describe("UiTreeRenameSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let view: Entity;
    let outcomes: Outcome[] = [];

    function frame(...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step();
        for (const event of world.resources.get(UiEvents).events) {
            if (event.target !== view || !RENAME_OUTCOMES.includes(event.type)) continue;
            outcomes.push({type: event.type, index: "index" in event ? event.index : NO_ROW_INDEX});
        }
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function keys(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        frame(...tap(key, modifiers));
        settle();
    }

    function focused(): Entity {
        return world.resources.get(UiFocus).focused;
    }

    function state(): UiTreeViewState {
        return component(entityManager, view, UiTreeViewState);
    }

    function overlay(): Entity {
        return treeRenameFieldOf(world, view);
    }

    function rowShowing(key: UiTreeKey): Entity {
        const index = treeRowIndexOf(world, view, key);
        let found: Entity | undefined;
        new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({entity, row}) => {
            if (row.list === view && row.index === index) found = entity;
        });
        if (found === undefined) throw new Error(`no shown row holds ${key}`);
        return found;
    }

    function rowFocusFlags(): boolean[] {
        const flags: boolean[] = [];
        new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({row}) => {
            if (row.list === view) flags.push(row.listFocused);
        });
        return flags;
    }

    function pointAt(entity: Entity, column: number): {x: number, y: number} {
        const rect = component(entityManager, entity, UiRect);
        return {x: rect.x + column + 0.5, y: rect.y + rect.height / 2};
    }

    function click(entity: Entity, column: number): void {
        const {x, y} = pointAt(entity, column);
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        frame({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    }

    function doubleClick(key: UiTreeKey): void {
        click(rowShowing(key), ROW_PADDING_X + LABEL_COLUMN);
        click(rowShowing(key), ROW_PADDING_X + LABEL_COLUMN);
        settle();
    }

    function type(text: string): void {
        frame({type: "text", text});
        settle();
    }

    function createView(fields: Partial<UiTreeView> = {renamable: true}, extra: readonly Component[] = []): void {
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: VIEW_WIDTH, height: VIEW_ROWS});
        view = entityManager.createEntity("planets", [Object.assign(new UiTreeView(), fields), new UiList(), size, Object.assign(new UiDraggable(), {kind: "planet"}), ...extra]);
        settle();
    }

    function renameWithF2(key: UiTreeKey): void {
        world.resources.getOrCreate(UiFocus).focus(view);
        settle();
        component(entityManager, view, UiListSelection).cursor = treeRowIndexOf(world, view, key);
        keys(Key.F2);
    }

    function otherField(): Entity {
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: OTHER_FIELD_WIDTH, height: 1});
        return entityManager.createEntity("other", [new UiTextField(), size, Object.assign(new UiOffset(), {x: OTHER_FIELD_X})]);
    }

    function createWorld(systems: readonly SystemCtor<System>[]): void {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, systems);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        world.resources.getOrCreate(UiTreeSources).add(new MapTreeSource(() => view));
        outcomes = [];
    }

    beforeEach(() => createWorld(TREE_SYSTEMS));

    test("F2 opens a field over the cursor row's label, focused with its whole label selected, and the rows stay styled as focused", () => {
        createView();
        renameWithF2("moon");
        const field = overlay();
        expect([field !== NULL_ENTITY, focused() === field]).toEqual([true, true]);
        const fieldState = component(entityManager, field, UiTextFieldState);
        expect([component(entityManager, field, UiTextField).text, fieldState.anchorColumn, fieldState.caretColumn]).toEqual(["moon", 0, 4]);
        const fieldRect = component(entityManager, field, UiRect), rowRect = component(entityManager, rowShowing("moon"), UiRect);
        expect([fieldRect.x, fieldRect.y, fieldRect.height, fieldRect.x + fieldRect.width]).toEqual([rowRect.x + ROW_PADDING_X + depthLeadingColumns(2), rowRect.y, rowRect.height, rowRect.x + rowRect.width]);
        expect(rowFocusFlags().every(flag => flag)).toBe(true);
    });

    test("F2 on a tree that is not renamable leaves the rows alone", () => {
        createView({});
        renameWithF2("moon");
        expect(overlay()).toBe(NULL_ENTITY);
    });

    test("a double-click on a renamable tree's row renames it without activating; on any other tree it activates", () => {
        createView();
        doubleClick("earth");
        expect([component(entityManager, overlay(), UiTextField).text, focused() === overlay(), outcomes]).toEqual(["earth", true, []]);
        entityManager.destroyEntity(view);
        settle();
        createView({});
        doubleClick("earth");
        expect([overlay(), outcomes]).toEqual([NULL_ENTITY, [{type: "activate", index: treeRowIndexOf(world, view, "earth")}]]);
    });

    test("a double-click on a node's disclosure toggles it twice without renaming", () => {
        createView();
        click(rowShowing("earth"), ROW_PADDING_X + DEFAULT_TREE_INDENT_COLUMNS);
        click(rowShowing("earth"), ROW_PADDING_X + DEFAULT_TREE_INDENT_COLUMNS);
        settle();
        expect([overlay(), treeRowAt(world, view, treeRowIndexOf(world, view, "earth"))?.expanded]).toEqual([NULL_ENTITY, EXPANDED]);
    });

    test("Enter submits the typed name on the view with the node's row, and focus returns to the tree", () => {
        createView();
        renameWithF2("moon");
        const field = overlay();
        type("luna");
        keys(Key.Enter);
        expect(outcomes).toEqual([{type: "submit", index: treeRowIndexOf(world, view, "moon")}]);
        expect([state().renamedKey, state().renameText, overlay(), entityManager.exists(field), focused()]).toEqual(["moon", "luna", NULL_ENTITY, false, view]);
    });

    test("Esc cancels both a clean and an edited field and returns focus to the tree", () => {
        createView();
        renameWithF2("moon");
        keys(Key.Escape);
        expect([outcomes, overlay(), focused()]).toEqual([[{type: "cancel", index: 3}], NULL_ENTITY, view]);
        keys(Key.F2);
        type("luna");
        keys(Key.Escape);
        expect([outcomes.map(outcome => outcome.type), state().renameText, overlay(), focused()]).toEqual([["cancel", "cancel"], "moon", NULL_ENTITY, view]);
    });

    test("Esc on a clean field inside a modal cancels only the rename, whichever registered its keys first, and the next Esc closes the modal", () => {
        for (const systems of [MODAL_KEYS_FIRST, RENAME_KEYS_FIRST]) {
            createWorld(systems);
            const modal = entityManager.createEntity("modal", [new UiModal()]);
            createView({renamable: true}, [new Parent(modal)]);
            renameWithF2("moon");
            const field = overlay();
            expect([field !== NULL_ENTITY, focused() === field]).toEqual([true, true]);
            keys(Key.Escape);
            expect([outcomes, overlay(), focused(), entityManager.exists(modal), component(entityManager, modal, UiModal).closing]).toEqual([[{type: "cancel", index: 3}], NULL_ENTITY, view, true, false]);
            keys(Key.Escape);
            expect(entityManager.exists(modal)).toBe(false);
        }
    });

    test("moving focus to another node commits an edited name and cancels an untouched one, leaving focus where it went", () => {
        const other = otherField();
        createView();
        renameWithF2("moon");
        type("luna");
        world.resources.get(UiFocus).focus(other);
        settle();
        expect([outcomes, state().renameText, overlay(), focused()]).toEqual([[{type: "submit", index: 3}], "luna", NULL_ENTITY, other]);
        renameWithF2("mars");
        world.resources.get(UiFocus).focus(other);
        settle();
        expect([outcomes.map(outcome => outcome.type), state().renamedKey, focused()]).toEqual([["submit", "cancel"], "mars", other]);
    });

    test("the field follows its node when a node above expands and when the tree scrolls", () => {
        createView();
        setTreeNodeExpanded(world, view, "earth", COLLAPSED);
        settle();
        renameWithF2("phobos");
        const field = overlay();
        expect(component(entityManager, field, UiRect).y).toBe(component(entityManager, rowShowing("phobos"), UiRect).y);
        setTreeNodeExpanded(world, view, "earth", EXPANDED);
        settle();
        expect([treeRowIndexOf(world, view, "phobos"), component(entityManager, field, UiRect).y]).toEqual([5, component(entityManager, rowShowing("phobos"), UiRect).y]);
        component(entityManager, view, UiScroll).scrollY = SCROLLED_ROWS;
        settle();
        expect(component(entityManager, field, UiRect).y).toBe(component(entityManager, rowShowing("phobos"), UiRect).y);
        expect(outcomes).toEqual([]);
    });

    test("collapsing the renamed node's parent cancels the rename", () => {
        createView();
        renameWithF2("phobos");
        const field = overlay();
        setTreeNodeExpanded(world, view, "mars", COLLAPSED);
        settle();
        expect([outcomes, state().renamedKey, entityManager.exists(field), focused()]).toEqual([[{type: "cancel", index: NO_ROW_INDEX}], "phobos", false, view]);
    });

    test("a press on the field never starts a drag, and no rename starts while a drag is under way", () => {
        createView();
        renameWithF2("moon");
        const field = overlay();
        const {x, y} = pointAt(field, 1);
        frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        frame({type: "pointerMove", x, y: y + DRAG_DISTANCE, ...NO_MODIFIERS});
        expect([world.resources.get(UiDragDrop).phase, overlay()]).toEqual([UI_DRAG_PHASES.idle, field]);
        frame({type: "pointerUp", button: PointerButton.Left, x, y: y + DRAG_DISTANCE, ...NO_MODIFIERS});
        keys(Key.Escape);
        world.resources.get(UiDragDrop).phase = UI_DRAG_PHASES.dragging;
        expect(beginTreeRename(world, view, "mars")).toBe(false);
    });

    test("the field goes away when its tree loses its tree view or is destroyed", () => {
        createView();
        renameWithF2("moon");
        const unviewed = overlay();
        entityManager.removeComponent(view, UiTreeView);
        settle();
        expect(entityManager.exists(unviewed)).toBe(false);
        entityManager.destroyEntity(view);
        createView();
        renameWithF2("moon");
        const orphaned = overlay();
        entityManager.destroyEntity(view);
        settle();
        expect([entityManager.exists(orphaned), outcomes]).toEqual([false, []]);
    });
});
