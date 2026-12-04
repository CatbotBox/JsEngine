import {commandBufferOf, NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiContentBox} from "../node/uiContentBox";
import {UI_DRAG_PHASES, UiDragDrop} from "../input/uiDragDrop";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiFocusable} from "../input/uiFocusable";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiList} from "./uiList";
import {listRowHeightOf} from "./uiListRows";
import {UiOffset} from "../node/uiOffset";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";
import {UiTreeRename} from "./uiTreeRename";
import {builtInUiTreeTheme, UiTreeTheme} from "./uiTreeTheme";
import {shownTreeRowLeadingColumns} from "./uiTreeRowBadge";
import {UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewState} from "./uiTreeViewState";

const UNNAMED_TREE = "tree";
const RENAME_NAME_SUFFIX = ".rename";
const NO_WIDTH = 0;
const SELECTS_ON_FOCUS = true;

function renameSize(width: number, height: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    size.heightMode = "fixed";
    size.height = height;
    return size;
}

function renameField(text: string): UiTextField {
    const field = new UiTextField();
    field.text = text;
    field.selectOnFocus = SELECTS_ON_FOCUS;
    return field;
}

function renameBox(world: World): UiBox {
    const box = new UiBox();
    box.background = (world.resources.tryGet(UiTreeTheme) ?? builtInUiTreeTheme()).renameBackground;
    return box;
}

function isDragging(world: World): boolean {
    return world.resources.tryGet(UiDragDrop)?.phase === UI_DRAG_PHASES.dragging;
}

export function treeRenameFieldOf(world: World, view: Entity): Entity {
    const entityManager = world.entityManager;
    if (!entityManager.exists(view)) return NULL_ENTITY;
    return entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState)?.renameField ?? NULL_ENTITY;
}

export function beginTreeRename(world: World, view: Entity, key: UiTreeKey): boolean {
    const entityManager = world.entityManager;
    if (!acceptsUiInput(entityManager, view) || isDragging(world)) return false;
    const component = entityManager.getComponent<UiTreeView>(view, UiTreeView);
    const state = entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState);
    const list = entityManager.getComponent<UiList>(view, UiList);
    const index = state?.rowOfKey.get(key);
    const source = state?.builtSource;
    if (component === undefined || state === undefined || list === undefined || index === undefined || source === undefined || state.renameField !== NULL_ENTITY) return false;
    const rowHeight = listRowHeightOf(list);
    const leadingColumns = shownTreeRowLeadingColumns(world, view, component, source, key, state.rows[index].depth);
    const offset = new UiOffset();
    offset.x = leadingColumns;
    offset.y = index * rowHeight;
    const width = Math.max(NO_WIDTH, measuredContentOf(entityManager, view, new UiContentBox()).width - leadingColumns);
    const rename = new UiTreeRename();
    rename.view = view;
    rename.key = key;
    const name = (entityManager.nameOf(view) ?? UNNAMED_TREE) + RENAME_NAME_SUFFIX;
    const buffer = commandBufferOf(world);
    const components = [new Parent(view), renameField(source.labelOf(view, key)), renameBox(world), offset, renameSize(width, rowHeight), new UiFocusable(), rename];
    state.renameField = buffer.createEntity(name, components);
    return true;
}
