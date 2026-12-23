import {beforeEach, describe, expect, test} from "../../testing/harness";
import {clickAt, componentOf, createUiTestWorld, fixedSize, pointerAt, stepWith, tapKey} from "../../testing/uiTestRig";
import {MapTreeSource, shownTreeRow} from "./treeTestRig";
import {EntityQuery, NULL_ENTITY} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import type {System, SystemCtor} from "../../core/system";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {Parent} from "../../translation/parent";
import {UI_DRAG_PHASES, UiDragDrop} from "../input/uiDragDrop";
import {UI_DRAG_DROP_SYSTEMS} from "../input/uiDragDropSystem";
import {UiDraggable} from "../input/uiDraggable";
import {UiEvents} from "../input/uiEvents";
import type {UiEventType} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {UiListSelection} from "./uiListSelection";
import {UiModal} from "../popup/uiModal";
import {UI_MODAL_SYSTEMS} from "../popup/uiModalSystem";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {setTreeNodeExpanded, treeRowAt, treeRowIndexOf} from "./uiTreeNodes";
import {beginTreeRename, treeRenameFieldOf} from "./uiTreeRenaming";
import {UiTreeSources} from "./uiTreeSources";
import {DEFAULT_TREE_INDENT_COLUMNS, TREE_DISCLOSURE_COLUMNS, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewState} from "./uiTreeViewState";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeRenameSystem";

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
const ENABLED_ONLY = {includeEntity: true as const};
const RENAME_OUTCOMES: readonly UiEventType[] = ["submit", "cancel", "activate"];
const TREE_SYSTEMS: readonly SystemCtor<System>[] = [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS];
const MODAL_KEYS_FIRST: readonly SystemCtor<System>[] = [...UI_INPUT_SYSTEMS, ...UI_MODAL_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS];
const RENAME_KEYS_FIRST: readonly SystemCtor<System>[] = [...TREE_SYSTEMS, ...UI_MODAL_SYSTEMS];

interface Outcome {
    readonly type: UiEventType;
    readonly index: number;
}

function depthLeadingColumns(depth: number): number {
    return depth * DEFAULT_TREE_INDENT_COLUMNS + TREE_DISCLOSURE_COLUMNS;
}

describe("UiTreeRenameSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let view: Entity;
    let outcomes: Outcome[] = [];

    function frame(...events: readonly InputEvent[]): void {
        stepWith(world, events);
        for (const event of world.resources.get(UiEvents).events) {
            if (event.target !== view || !RENAME_OUTCOMES.includes(event.type)) continue;
            outcomes.push({type: event.type, index: "index" in event ? event.index : NO_ROW_INDEX});
        }
    }

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
    }

    function keys(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        frame(...tapKey(key, modifiers));
        settle();
    }

    function focused(): Entity {
        return world.resources.get(UiFocus).focused;
    }

    function state(): UiTreeViewState {
        return componentOf(entityManager, view, UiTreeViewState);
    }

    function overlay(): Entity {
        return treeRenameFieldOf(world, view);
    }

    function rowFocusFlags(): boolean[] {
        const flags: boolean[] = [];
        new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, ENABLED_ONLY).forEach(({row}) => {
            if (row.list === view) flags.push(row.listFocused);
        });
        return flags;
    }

    function topOf(entity: Entity): number {
        return componentOf(entityManager, entity, UiRect).y;
    }

    function pointAt(entity: Entity, column: number): {x: number, y: number} {
        const rect = componentOf(entityManager, entity, UiRect);
        return {x: rect.x + column + 0.5, y: rect.y + rect.height / 2};
    }

    function click(entity: Entity, column: number): void {
        const {x, y} = pointAt(entity, column);
        const [move, down, up] = clickAt(x, y);
        frame(move, down);
        frame(up);
    }

    function doubleClick(key: UiTreeKey): void {
        click(shownTreeRow(world, view, key), ROW_PADDING_X + LABEL_COLUMN);
        click(shownTreeRow(world, view, key), ROW_PADDING_X + LABEL_COLUMN);
        settle();
    }

    function type(text: string): void {
        frame({type: "text", text});
        settle();
    }

    function createView(fields: Partial<UiTreeView> = {renamable: true}, extra: readonly Component[] = []): void {
        const size = fixedSize(VIEW_WIDTH, VIEW_ROWS);
        view = entityManager.createEntity("planets", [Object.assign(new UiTreeView(), fields), new UiList(), size, Object.assign(new UiDraggable(), {kind: "planet"}), ...extra]);
        settle();
    }

    function renameWithF2(key: UiTreeKey): void {
        world.resources.getOrCreate(UiFocus).focus(view);
        settle();
        componentOf(entityManager, view, UiListSelection).cursor = treeRowIndexOf(world, view, key);
        keys(Key.F2);
    }

    function otherField(): Entity {
        const size = fixedSize(OTHER_FIELD_WIDTH, 1);
        return entityManager.createEntity("other", [new UiTextField(), size, Object.assign(new UiOffset(), {x: OTHER_FIELD_X})]);
    }

    function createWorld(systems: readonly SystemCtor<System>[]): void {
        ({world, entityManager} = createUiTestWorld(systems, SCREEN_WIDTH, SCREEN_HEIGHT));
        world.resources.getOrCreate(UiTreeSources).add(new MapTreeSource(() => view));
        outcomes = [];
    }

    beforeEach(() => createWorld(TREE_SYSTEMS));

    test("F2 opens a field over the cursor row's label, focused with its whole label selected, and the rows stay styled as focused", () => {
        createView();
        renameWithF2("moon");
        const field = overlay();
        expect([field !== NULL_ENTITY, focused() === field]).toEqual([true, true]);
        const fieldState = componentOf(entityManager, field, UiTextFieldState);
        expect([componentOf(entityManager, field, UiTextField).text, fieldState.anchorIndex, fieldState.caretIndex]).toEqual(["moon", 0, 4]);
        const fieldRect = componentOf(entityManager, field, UiRect), rowRect = componentOf(entityManager, shownTreeRow(world, view, "moon"), UiRect);
        expect([fieldRect.x, fieldRect.y, fieldRect.height, fieldRect.x + fieldRect.width]).toEqual([rowRect.x + ROW_PADDING_X + depthLeadingColumns(2), rowRect.y, rowRect.height, rowRect.x + rowRect.width]);
        expect(rowFocusFlags().every(flag => flag)).toBe(true);
    });

    test("a double-click on a renamable tree's row renames it without activating; on any other tree it activates and F2 does nothing", () => {
        createView();
        doubleClick("earth");
        expect([componentOf(entityManager, overlay(), UiTextField).text, focused() === overlay(), outcomes]).toEqual(["earth", true, []]);
        entityManager.destroyEntity(view);
        settle();
        createView({});
        renameWithF2("moon");
        expect(overlay()).toBe(NULL_ENTITY);
        doubleClick("earth");
        expect([overlay(), outcomes]).toEqual([NULL_ENTITY, [{type: "activate", index: treeRowIndexOf(world, view, "earth")}]]);
    });

    test("a double-click on a node's disclosure toggles it twice without renaming", () => {
        createView();
        click(shownTreeRow(world, view, "earth"), ROW_PADDING_X + DEFAULT_TREE_INDENT_COLUMNS);
        click(shownTreeRow(world, view, "earth"), ROW_PADDING_X + DEFAULT_TREE_INDENT_COLUMNS);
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
            expect([outcomes, overlay(), focused(), entityManager.exists(modal), componentOf(entityManager, modal, UiModal).closing]).toEqual([[{type: "cancel", index: 3}], NULL_ENTITY, view, true, false]);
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
        expect(topOf(field)).toBe(topOf(shownTreeRow(world, view, "phobos")));
        setTreeNodeExpanded(world, view, "earth", EXPANDED);
        settle();
        expect([treeRowIndexOf(world, view, "phobos"), topOf(field)]).toEqual([5, topOf(shownTreeRow(world, view, "phobos"))]);
        componentOf(entityManager, view, UiScroll).scrollY = SCROLLED_ROWS;
        settle();
        expect(topOf(field)).toBe(topOf(shownTreeRow(world, view, "phobos")));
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
        frame(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y));
        frame(pointerAt("pointerMove", x, y + DRAG_DISTANCE));
        expect([world.resources.get(UiDragDrop).phase, overlay()]).toEqual([UI_DRAG_PHASES.idle, field]);
        frame(pointerAt("pointerUp", x, y + DRAG_DISTANCE));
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
