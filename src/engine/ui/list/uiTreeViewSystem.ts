import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UI_DROP_ZONES} from "../tree/hierarchyDrop";
import {flattenTree, UNLIMITED_TREE_ROWS} from "../tree/treeRows";
import type {TreeFlattening, TreeRow, TreeShape} from "../tree/treeRows";
import {UiContentBox} from "../node/uiContentBox";
import {dragSessionOf, UI_DRAG_PHASES} from "../input/uiDragDrop";
import {UiEvents} from "../input/uiEvents";
import type {UiEventOfType} from "../input/uiEvents";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiList} from "./uiList";
import {UiListLabels} from "./uiListLabels";
import {UiListRow} from "./uiListRow";
import {listRowUnder} from "./uiListRowUnder";
import {scrollToListRow, selectListRows} from "./uiListSelecting";
import {UiListSelection} from "./uiListSelection";
import {UiListState} from "./uiListState";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";
import {UiDropValidators} from "../input/uiDropValidators";
import {UiTreeDropValidator} from "./uiTreeDrop";
import {isOnTreeDisclosure} from "./uiTreeDisclosure";
import {setTreeNodeExpanded, treeKeysAt, treeRowAt} from "./uiTreeNodes";
import {UiTreeSources} from "./uiTreeSources";
import type {UiTreeSource} from "./uiTreeSources";
import {isTreeSearching, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewKeys} from "./uiTreeViewKeys";
import {UiTreeViewLabels} from "./uiTreeViewLabels";
import {NO_DRAGGED_TREE_KEYS, NO_SEARCH_COLLAPSED_TREE_KEYS, NO_TREE_ROWS, UiTreeViewState, UNBUILT_TREE_VERSION} from "./uiTreeViewState";
import {UiListSystem} from "./uiListSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import type {SystemCtor} from "../../core/system";

const VIEW_COMPONENTS = {read: {view: UiTreeView, state: UiTreeViewState, list: UiList}};
const VIEW_OPTIONS = {includeEntity: true as const};
const NO_POSITION = 0;
const NO_HOVER_MS = 0;

export const TREE_HOVER_EXPAND_MS = 600;

class UiTreeSourceShape implements TreeShape<UiTreeKey, UiTreeKey> {
    public constructor(private readonly _source: UiTreeSource, private readonly _view: Entity) {
    }

    public childrenOf(key: UiTreeKey): readonly UiTreeKey[] {
        return this._source.childrenOf(this._view, key);
    }

    public keyOf(key: UiTreeKey): UiTreeKey {
        return key;
    }
}

function searchMatcher(source: UiTreeSource, view: Entity, search: string): (key: UiTreeKey) => boolean {
    const query = search.trim();
    const matches = source.matches;
    if (matches !== undefined) return key => matches.call(source, view, key, query);
    const lowered = query.toLowerCase();
    return key => source.labelOf(view, key).toLowerCase().includes(lowered);
}

function flatteningOf(source: UiTreeSource, view: Entity, component: Readonly<UiTreeView>, state: Readonly<UiTreeViewState>): TreeFlattening<UiTreeKey> {
    if (isTreeSearching(component)) {
        const searchCollapsed = state.searchCollapsed;
        return {isCollapsed: key => searchCollapsed.has(key), matches: searchMatcher(source, view, component.search), rowLimit: UNLIMITED_TREE_ROWS};
    }
    const startCollapsed = component.startCollapsed;
    const toggled = state.toggled;
    return {isCollapsed: key => toggled.has(key) !== startCollapsed, rowLimit: UNLIMITED_TREE_ROWS};
}

function shownAncestorRow(previous: readonly TreeRow<UiTreeKey>[], index: number, rowOfKey: ReadonlyMap<UiTreeKey, number>): number {
    for (let row = index; isRowIndex(row, previous.length); row = previous[row].parentRow) {
        const shown = rowOfKey.get(previous[row].key);
        if (shown !== undefined) return shown;
    }
    return NO_ROW_INDEX;
}

function needsBuild(entity: Entity, view: Readonly<UiTreeView>, state: Readonly<UiTreeViewState>, source: UiTreeSource | undefined): boolean {
    if (source === undefined) return state.builtSource !== undefined;
    return source !== state.builtSource || source.versionOf(entity) !== state.builtVersion || view.search !== state.builtSearch
        || state.toggled !== state.builtToggled || state.searchCollapsed !== state.builtSearchCollapsed || view.startCollapsed !== state.builtStartCollapsed;
}

export class UiTreeViewSystem extends System {
    private readonly _views = this.createEntityQuery([UiTreeView, UiTreeViewState, UiList]);
    private readonly _content = new UiContentBox();
    private readonly _labels = new UiTreeViewLabels(this);
    private _keys!: UiTreeViewKeys;
    private _dropValidator!: UiTreeDropValidator;
    private _hoverView: Entity = NULL_ENTITY;
    private _hoverKey: UiTreeKey | undefined = undefined;
    private _hoverMs = NO_HOVER_MS;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._views);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiTreeSources);
        resources.getOrCreate(UiListLabels).add(this._labels);
        this._keys = new UiTreeViewKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
        this._dropValidator = new UiTreeDropValidator(this.world);
        resources.getOrCreate(UiDropValidators).add(this._dropValidator);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiListLabels)?.remove(this._labels);
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
        resources.tryGet(UiDropValidators)?.remove(this._dropValidator);
    }

    onUpdate() {
        this.applyPresses();
        this.expandHoveredDropRow();
        const sources = this.world.resources.getOrCreate(UiTreeSources);
        this._views.stream(VIEW_COMPONENTS, VIEW_OPTIONS).consume(({entity, view, state, list}) => {
            const source = sources.sourceFor(entity);
            if (needsBuild(entity, view, state, source)) this.build(entity, view, source);
            else if (list.rowCount !== state.rows.length) this.entityManager.getComponent<UiList>(entity, UiList)!.rowCount = state.rows.length;
            if (state.revealKey !== undefined) this.reveal(entity, state.revealKey);
            this.syncDoubleClick(entity, view);
        });
    }

    private build(entity: Entity, view: Readonly<UiTreeView>, source: UiTreeSource | undefined): void {
        const entityManager = this.entityManager;
        const state = entityManager.getComponent<UiTreeViewState>(entity, UiTreeViewState)!;
        const selection = entityManager.getComponent<UiListSelection>(entity, UiListSelection);
        const previous = state.rows;
        const remaps = state.builtSource !== undefined && selection !== undefined;
        const selectedKeys = remaps ? treeKeysAt(previous, selection.selected) : [];
        const anchorKey = remaps && isRowIndex(selection.anchor, previous.length) ? previous[selection.anchor].key : undefined;
        const cursor = selection?.cursor ?? NO_ROW_INDEX;
        if (view.search !== state.builtSearch) state.searchCollapsed = NO_SEARCH_COLLAPSED_TREE_KEYS;
        const rows = source === undefined ? NO_TREE_ROWS : flattenTree(source.rootsOf(entity), new UiTreeSourceShape(source, entity), flatteningOf(source, entity, view, state)).rows;
        const rowOfKey = new Map<UiTreeKey, number>();
        for (let index = 0; index < rows.length; index++) rowOfKey.set(rows[index].key, index);
        state.rows = rows;
        state.rowOfKey = rowOfKey;
        state.builtSource = source;
        state.builtVersion = source?.versionOf(entity) ?? UNBUILT_TREE_VERSION;
        state.builtSearch = view.search;
        state.builtToggled = state.toggled;
        state.builtSearchCollapsed = state.searchCollapsed;
        state.builtStartCollapsed = view.startCollapsed;
        const list = entityManager.getComponent<UiList>(entity, UiList)!;
        if (list.rowCount !== rows.length) list.rowCount = rows.length;
        if (!remaps) return;
        const selected: number[] = [];
        for (let i = 0; i < selectedKeys.length; i++) {
            const index = rowOfKey.get(selectedKeys[i]);
            if (index !== undefined) selected.push(index);
        }
        selectListRows(this.world, entity, selected);
        const anchor = anchorKey === undefined ? NO_ROW_INDEX : rowOfKey.get(anchorKey) ?? NO_ROW_INDEX;
        if (selection.anchor !== anchor) selection.anchor = anchor;
        const shownCursor = shownAncestorRow(previous, cursor, rowOfKey);
        if (selection.cursor !== shownCursor) selection.cursor = shownCursor;
        if (selected.length !== selectedKeys.length) this.world.resources.getOrCreate(UiEvents).emit("change", entity, entity, NO_POSITION, NO_POSITION);
    }

    private syncDoubleClick(entity: Entity, view: Readonly<UiTreeView>): void {
        const activates = !view.renamable;
        const listState = this.entityManager.getComponent<UiListState>(entity, UiListState);
        if (listState !== undefined && listState.doubleClickActivates !== activates) listState.doubleClickActivates = activates;
    }

    private reveal(entity: Entity, key: UiTreeKey): void {
        const state = this.entityManager.getComponent<UiTreeViewState>(entity, UiTreeViewState)!;
        const index = state.rowOfKey.get(key);
        if (index !== undefined) scrollToListRow(this.world, entity, index);
        state.revealKey = undefined;
    }

    private expandHoveredDropRow(): void {
        const session = dragSessionOf(this.world);
        const view = session.target;
        const hovering = session.phase === UI_DRAG_PHASES.dragging && session.zone === UI_DROP_ZONES.onto
            && view !== NULL_ENTITY && this.entityManager.exists(view) && this.entityManager.hasComponent(view, UiTreeView);
        const row = hovering ? treeRowAt(this.world, view, session.targetIndex) : undefined;
        if (row === undefined || !row.hasChildren || row.expanded) {
            this.forgetHover();
            return;
        }
        if (view !== this._hoverView || row.key !== this._hoverKey) {
            this._hoverView = view;
            this._hoverKey = row.key;
            this._hoverMs = NO_HOVER_MS;
            return;
        }
        this._hoverMs += this.world.time.deltaTimeMs;
        if (this._hoverMs < TREE_HOVER_EXPAND_MS) return;
        setTreeNodeExpanded(this.world, view, row.key, true);
        this.forgetHover();
    }

    private forgetHover(): void {
        this._hoverView = NULL_ENTITY;
        this._hoverKey = undefined;
        this._hoverMs = NO_HOVER_MS;
    }

    private applyPresses(): void {
        const presses = this.world.resources.getOrCreate(UiEvents).of("press");
        for (let i = 0; i < presses.length; i++) {
            if (presses[i].button !== PointerButton.Left) continue;
            this.forgetDraggedKeys(presses[i].target);
            this.toggleDisclosureUnder(presses[i]);
        }
    }

    private forgetDraggedKeys(view: Entity): void {
        const entityManager = this.entityManager;
        const state = entityManager.exists(view) ? entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState) : undefined;
        if (state !== undefined && state.draggedKeys !== NO_DRAGGED_TREE_KEYS) state.draggedKeys = NO_DRAGGED_TREE_KEYS;
    }

    private toggleDisclosureUnder(press: UiEventOfType<"press">): void {
        const entityManager = this.entityManager;
        const view = press.target;
        const component = entityManager.exists(view) ? entityManager.getComponent<UiTreeView>(view, UiTreeView) : undefined;
        if (component === undefined || !acceptsUiInput(entityManager, view)) return;
        const rowEntity = listRowUnder(this.world, view, press.origin);
        if (rowEntity === NULL_ENTITY) return;
        const row = treeRowAt(this.world, view, entityManager.getComponent<UiListRow>(rowEntity, UiListRow)!.index);
        if (row !== undefined && isOnTreeDisclosure(this.world, component, rowEntity, row, press.x, this._content)) setTreeNodeExpanded(this.world, view, row.key, !row.expanded);
    }
}
