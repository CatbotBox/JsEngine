import {commandBufferOf, EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "../../core";
import type {Component, Entity, EntityCommandBuffer} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import {PointerButton} from "../../input/pointerButton";
import type {PrefabAsset} from "../../scene/prefabAsset";
import {PrefabSpawner} from "../../scene/prefabSpawner";
import {Parent} from "../../translation/parent";
import {PLAIN_CLICK} from "../selection/listSelection";
import type {SelectionModifiers} from "../selection/listSelection";
import {UiBox} from "../node/uiBox";
import {UiEvents} from "../input/uiEvents";
import type {UiEventOfType} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {holdsFocusWithin} from "../input/uiFocusWithin";
import {destroyUiHierarchy} from "../popup/uiHierarchyClose";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiLayout} from "../node/uiLayout";
import {UI_LIST_SELECTION_MODES, UiList} from "./uiList";
import {UiListKeys} from "./uiListKeys";
import {listColumnsOf, listColumnWidthOf, listLineCount, listLineOf, NO_COLUMN_WIDTH} from "./uiListColumns";
import {UiListRow} from "./uiListRow";
import {UiListRowPool} from "./uiListRowPool";
import {listRowUnder} from "./uiListRowUnder";
import {UiListSpacer} from "./uiListSpacer";
import {firstPooledRow, listOverscanRowsOf, listRowCountOf, listRowHeightOf, viewportRowCapacity} from "./uiListRows";
import {activateListRow, clickListRow, fitListSelection, listSelectionFits, selectionModifiersFrom} from "./uiListSelecting";
import {includesRow, UiListSelection} from "./uiListSelection";
import {UiListState} from "./uiListState";
import {listShownHeight, listViewportHeight, revealedRowScroll} from "./uiListViewport";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {NO_UI_STATE, UI_FOCUS_STATE_BITS, UI_STATE_FOCUS_VISIBLE, UI_STATE_FOCUSED, UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import type {SystemCtor} from "../../core/system";

const UNNAMED_LIST = "list";
const ROW_NAME_SUFFIX = ".row";
const SPACER_NAME_SUFFIX = ".spacer";
const SPACER_WIDTH = 0;
const BUILT_IN_ROW_PADDING_X = 1;
const ROW_WIDTH_WEIGHT = 1;
const NEVER_SWEPT = -1;
const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const SINGLE_ROW = 1;

const LIST_COMPONENTS = {
    read: {list: UiList, rect: UiRect, selection: UiListSelection, state: UiListState},
    optional: {box: UiBox, layout: UiLayout, interactable: UiInteractable},
    write: {scroll: UiScroll},
};
const PLACED_ROW_COMPONENTS = {write: {row: UiListRow, offset: UiOffset, size: UiSize}};
const SWEPT_ROW_COMPONENTS = {read: {row: UiListRow}};
const SWEPT_SPACER_COMPONENTS = {read: {spacer: UiListSpacer}};
const LIST_OPTIONS = {includeEntity: true as const};
const ROW_OPTIONS = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

function builtInRowComponents(): Component[] {
    const layout = new UiLayout();
    layout.paddingLeft = BUILT_IN_ROW_PADDING_X;
    layout.paddingRight = BUILT_IN_ROW_PADDING_X;
    const text = new UiText();
    text.overflow = "ellipsis";
    return [new UiBox(), text, layout];
}

function rowSize(rowHeight: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fill";
    size.width = ROW_WIDTH_WEIGHT;
    size.heightMode = "fixed";
    size.height = rowHeight;
    return size;
}

function listSpacer(list: Entity): UiListSpacer {
    const spacer = new UiListSpacer();
    spacer.list = list;
    return spacer;
}

function spacerSize(height: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = SPACER_WIDTH;
    size.heightMode = "fixed";
    size.height = height;
    return size;
}

function fitRowWidth(size: UiSize, columnWidth: number): boolean {
    const fixed = columnWidth > NO_COLUMN_WIDTH;
    const width = fixed ? columnWidth : ROW_WIDTH_WEIGHT;
    if (size.widthMode === (fixed ? "fixed" : "fill") && size.width === width) return false;
    size.widthMode = fixed ? "fixed" : "fill";
    size.width = width;
    return true;
}

function placeRow(row: UiListRow, offset: UiOffset, size: UiSize, index: number, pool: Readonly<UiListRowPool>): boolean {
    let changed = false;
    const listed = index !== NO_ROW_INDEX;
    const selected = listed && includesRow(pool.selected, index);
    const cursor = listed && index === pool.cursor;
    if (row.index !== index) {
        row.index = index;
        changed = true;
    }
    if (row.selected !== selected || row.cursor !== cursor || row.listFocused !== pool.focused) {
        row.selected = selected;
        row.cursor = cursor;
        row.listFocused = pool.focused;
        changed = true;
    }
    const line = listLineOf(index, pool.columns);
    const x = (index - line * pool.columns) * pool.columnWidth;
    const y = line * pool.rowHeight;
    if (offset.x !== x || offset.y !== y) {
        offset.x = x;
        offset.y = y;
        changed = true;
    }
    if (size.height !== pool.rowHeight) {
        size.height = pool.rowHeight;
        changed = true;
    }
    return fitRowWidth(size, pool.columnWidth) || changed;
}

export class UiListSystem extends System {
    private readonly _lists = this.createEntityQuery([UiList, UiListSelection, UiListState, UiScroll, UiRect]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiOffset, UiSize]);
    private readonly _spacers = this.createEntityQuery([UiListSpacer]);
    private readonly _pools = new Map<Entity, UiListRowPool>();
    private readonly _listLookup = new ComponentLookup(this, UiList);
    private readonly _strays: Entity[] = [];
    private readonly _goneLists: Entity[] = [];
    private readonly _placingPools: UiListRowPool[] = [];
    private _keys!: UiListKeys;
    private _focused: Entity = NULL_ENTITY;
    private _focusVisible = false;
    private _tree: UiTreeIndex | undefined;
    private _sweptListCount = NEVER_SWEPT;
    private _sweptRowCount = NEVER_SWEPT;
    private _sweptSpacerCount = NEVER_SWEPT;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._lists);
        this.requireAnyForUpdate(this._rows);
        this.requireAnyForUpdate(this._spacers);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        this._keys = new UiListKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        this._keys.advanceClock(this.world.time.deltaTimeMs);
        this.applyPointerEvents();
        this.updateLists();
    }

    public updateLists(): void {
        this.sweep();
        const focus = this.world.resources.getOrCreate(UiFocus);
        this._focused = focus.focused;
        this._focusVisible = focus.focusVisible;
        this._tree = this.world.resources.tryGet(UiTreeIndex);
        this._placingPools.length = 0;
        this._lists.stream(LIST_COMPONENTS, LIST_OPTIONS).consume(({entity, list, rect, selection, state, box, layout, interactable, scroll}) => {
            if (interactable !== undefined && !interactable.press) this.entityManager.getComponent<UiInteractable>(entity, UiInteractable)!.press = true;
            const rowCount = listRowCountOf(list), rowHeight = listRowHeightOf(list), overscan = listOverscanRowsOf(list);
            const columns = listColumnsOf(state), lineCount = listLineCount(rowCount, columns);
            const pool = this.poolOf(entity);
            const rowsChecked = selection.selected === pool.checkedSelected;
            if (!listSelectionFits(selection, list.selection, rowCount, rowsChecked)) fitListSelection(this.entityManager.getComponent<UiListSelection>(entity, UiListSelection)!, list.selection, rowCount);
            pool.checkedSelected = selection.selected;
            let changed = false;
            if (isRowIndex(state.revealRow, rowCount)) {
                const scrollY = revealedRowScroll(scroll.scrollY, listLineOf(state.revealRow, columns), rowHeight, lineCount, listViewportHeight(rect, box, layout, scroll));
                if (scroll.scrollY !== scrollY) {
                    scroll.scrollY = scrollY;
                    changed = true;
                }
            }
            if (state.revealRow !== NO_ROW_INDEX) this.entityManager.getComponent<UiListState>(entity, UiListState)!.revealRow = NO_ROW_INDEX;
            this.fitSpacer(entity, pool, lineCount * rowHeight);
            if ((this._tree?.indexOf(entity) ?? NOT_IN_TREE) === NOT_IN_TREE) return changed ? undefined : Unchanged;
            const capacityLines = viewportRowCapacity(rowHeight, listShownHeight(rect, box, layout, scroll), overscan);
            const capacity = capacityLines * columns;
            const first = firstPooledRow(scroll.scrollY, rowHeight, overscan, lineCount, Math.min(lineCount, capacityLines)) * columns;
            const pooled = Math.min(capacity, rowCount - first);
            const focused = holdsFocusWithin(this._tree, entity, this._focused);
            pool.arrange(columns, listColumnWidthOf(state));
            this.showFocusWithin(entity, focused);
            pool.target(pooled, first, rowHeight, selection.selected, selection.cursor, focused);
            if (pool.rows.length < pooled) this.spawnRows(entity, pool);
            else if (pool.rows.length > capacity) this.shrinkRows(pool, capacity);
            if (pool.placing) this._placingPools.push(pool);
            return changed ? undefined : Unchanged;
        });
        if (this._placingPools.length > 0) this.placeRows();
    }

    private showFocusWithin(list: Entity, focused: boolean): void {
        if (list === this._focused) return;
        const state = this.entityManager.getComponent<UiState>(list, UiState);
        if (state === undefined) return;
        const shownFocus = this._focusVisible ? UI_STATE_FOCUSED | UI_STATE_FOCUS_VISIBLE : UI_STATE_FOCUSED;
        const bits = (state.bits & ~UI_FOCUS_STATE_BITS) | (focused ? shownFocus : NO_UI_STATE);
        if (bits !== state.bits) state.bits = bits;
    }

    private poolOf(list: Entity): UiListRowPool {
        let pool = this._pools.get(list);
        if (pool === undefined) {
            pool = new UiListRowPool();
            this._pools.set(list, pool);
        }
        const prefab = this._listLookup.tryGetComponent(list, READ_ONLY)!.rowPrefab;
        if (pool.prefab !== prefab || pool.document !== prefab?.document) {
            this.discardRows(pool);
            pool.prefab = prefab;
            pool.document = prefab?.document;
        }
        return pool;
    }

    private fitSpacer(list: Entity, pool: UiListRowPool, height: number): void {
        if (pool.spacer === NULL_ENTITY) {
            const name = (this.entityManager.nameOf(list) ?? UNNAMED_LIST) + SPACER_NAME_SUFFIX;
            pool.spacer = commandBufferOf(this.world).createEntity(name, [listSpacer(list), spacerSize(height), new Parent(list)]);
            pool.spacerHeight = height;
            return;
        }
        if (pool.spacerHeight === height) return;
        const size = this.entityManager.getComponent<UiSize>(pool.spacer, UiSize);
        if (size === undefined) return;
        size.height = height;
        pool.spacerHeight = height;
    }

    private discardRows(pool: UiListRowPool): void {
        if (pool.rows.length > 0) {
            const buffer = commandBufferOf(this.world);
            for (let slot = 0; slot < pool.rows.length; slot++) {
                if (this.entityManager.exists(pool.rows[slot])) destroyUiHierarchy(this.world, buffer, pool.rows[slot]);
            }
        }
        pool.clear();
    }

    private shrinkRows(pool: UiListRowPool, kept: number): void {
        const buffer = commandBufferOf(this.world);
        for (let slot = kept; slot < pool.rows.length; slot++) {
            if (this.entityManager.exists(pool.rows[slot])) destroyUiHierarchy(this.world, buffer, pool.rows[slot]);
        }
        pool.truncate(kept);
    }

    private spawnRows(list: Entity, pool: UiListRowPool): void {
        const buffer = commandBufferOf(this.world);
        const name = (this.entityManager.nameOf(list) ?? UNNAMED_LIST) + ROW_NAME_SUFFIX;
        for (let slot = pool.rows.length; slot < pool.pooled; slot++) {
            const index = pool.indexAt(slot);
            const row = new UiListRow();
            row.list = list;
            const offset = new UiOffset();
            const size = rowSize(pool.rowHeight);
            placeRow(row, offset, size, index, pool);
            pool.add(this.spawnRow(buffer, pool.prefab, name, [row, offset, size, new Parent(list)]));
        }
    }

    private spawnRow(buffer: EntityCommandBuffer, prefab: PrefabAsset | undefined, name: string, rowComponents: Component[]): Entity {
        if (prefab === undefined) return buffer.createEntity(name, [...builtInRowComponents(), ...rowComponents]);
        const spawner = this.world.resources.tryGet(PrefabSpawner);
        if (spawner === undefined) {
            throw new Error(`UiList rows from "${prefab.sourcePath}" need a PrefabSpawner resource; load the list's scene through SceneManager or insert one with prefabSpawnerOf`);
        }
        const template = spawner.templateOf(prefab);
        const spawned = template.spawn(buffer);
        if (template.rootComponentDefaults(UiBox) === undefined) rowComponents.push(new UiBox());
        buffer.addComponents(spawned.root, rowComponents);
        return spawned.root;
    }

    private placeRows(): void {
        const placing = this._placingPools;
        for (let i = 0; i < placing.length; i++) placing[i].placedRows = 0;
        this._rows.stream(PLACED_ROW_COMPONENTS, ROW_OPTIONS).consume(({entity, row, offset, size}) => {
            const pool = this._pools.get(row.list);
            const slot = pool?.slotOf.get(entity);
            if (pool === undefined || slot === undefined || !pool.placing) return Unchanged;
            pool.placedRows++;
            const live = slot < pool.pooled;
            if (live !== slot < pool.placedLive) commandBufferOf(this.world).setEnabledState(entity, live);
            const index = pool.indexAt(slot);
            if (!pool.restyling && row.index === index) return Unchanged;
            return placeRow(row, offset, size, index, pool) ? undefined : Unchanged;
        });
        for (let i = 0; i < placing.length; i++) {
            if (placing[i].placedRows === placing[i].rows.length) placing[i].commit();
        }
        placing.length = 0;
    }

    private applyPointerEvents(): void {
        const events = this.world.resources.getOrCreate(UiEvents).events;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type === "press" && event.button === PointerButton.Left) this.pressRow(event);
            else if (event.type === "release" && event.button === PointerButton.Left) this.releaseRow(event);
            else if (event.type === "doubleClick" && event.button === PointerButton.Left) this.activateRow(event);
        }
    }

    private pressRow(event: UiEventOfType<"press">): void {
        const entityManager = this.entityManager;
        const state = entityManager.exists(event.target) ? entityManager.getComponent<UiListState>(event.target, UiListState) : undefined;
        if (state !== undefined && state.pendingPress !== NO_ROW_INDEX) state.pendingPress = NO_ROW_INDEX;
        const index = this.acceptingRowIndex(event.target, event.origin);
        if (index === NO_ROW_INDEX) return;
        const modifiers = selectionModifiersFrom(event);
        if (state !== undefined && this.keepsSelectionUntilRelease(event.target, index, modifiers)) {
            state.pendingPress = index;
            return;
        }
        clickListRow(this.world, event.target, index, modifiers, event.origin, event.x, event.y);
    }

    private keepsSelectionUntilRelease(list: Entity, index: number, modifiers: SelectionModifiers): boolean {
        const entityManager = this.entityManager;
        const plain = !modifiers.toggle && !modifiers.extend;
        const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
        const multiSelected = entityManager.getComponent<UiList>(list, UiList)?.selection === UI_LIST_SELECTION_MODES.multi && selection !== undefined && selection.selected.length > SINGLE_ROW;
        return plain && multiSelected && selection.isSelected(index);
    }

    private releaseRow(event: UiEventOfType<"release">): void {
        const entityManager = this.entityManager;
        const state = entityManager.exists(event.target) ? entityManager.getComponent<UiListState>(event.target, UiListState) : undefined;
        if (state === undefined || state.pendingPress === NO_ROW_INDEX) return;
        const dragOwnerResolvesPress = entityManager.getComponent<UiInteractable>(event.target, UiInteractable)?.drag === true;
        if (dragOwnerResolvesPress) return;
        const index = state.pendingPress;
        state.pendingPress = NO_ROW_INDEX;
        clickListRow(this.world, event.target, index, PLAIN_CLICK, event.origin, event.x, event.y);
    }

    private activateRow(event: UiEventOfType<"doubleClick">): void {
        const index = this.acceptingRowIndex(event.target, event.origin);
        const activates = index !== NO_ROW_INDEX && this.entityManager.getComponent<UiListState>(event.target, UiListState)?.doubleClickActivates !== false;
        if (activates) activateListRow(this.world, event.target, index, event.origin, event.x, event.y);
    }

    private acceptingRowIndex(list: Entity, origin: Entity): number {
        const entityManager = this.entityManager;
        if (!entityManager.exists(list) || !entityManager.hasComponent(list, UiList) || !acceptsUiInput(entityManager, list)) return NO_ROW_INDEX;
        const row = listRowUnder(this.world, list, origin);
        return row === NULL_ENTITY ? NO_ROW_INDEX : entityManager.getComponent<UiListRow>(row, UiListRow)!.index;
    }

    private sweep(): void {
        const listCount = this._lists.entityCountIncludingDisabled(), rowCount = this._rows.entityCountIncludingDisabled();
        const spacerCount = this._spacers.entityCountIncludingDisabled();
        if (listCount === this._sweptListCount && rowCount === this._sweptRowCount && spacerCount === this._sweptSpacerCount) return;
        this._sweptListCount = listCount;
        this._sweptRowCount = rowCount;
        this._sweptSpacerCount = spacerCount;
        const entityManager = this.entityManager;
        const gone = this._goneLists;
        gone.length = 0;
        for (const [list, pool] of this._pools) {
            if (entityManager.exists(list) && entityManager.hasComponent(list, UiList)) pool.dropDestroyed(entityManager);
            else gone.push(list);
        }
        for (let i = 0; i < gone.length; i++) this._pools.delete(gone[i]);
        const strays = this._strays;
        strays.length = 0;
        this._rows.stream(SWEPT_ROW_COMPONENTS, ROW_OPTIONS).consume(({entity, row}) => {
            if (this._pools.get(row.list)?.slotOf.has(entity) !== true) strays.push(entity);
        });
        this._spacers.stream(SWEPT_SPACER_COMPONENTS, ROW_OPTIONS).consume(({entity, spacer}) => {
            if (this._pools.get(spacer.list)?.spacer !== entity) strays.push(entity);
        });
        if (strays.length === 0) return;
        const buffer = commandBufferOf(this.world);
        for (let i = 0; i < strays.length; i++) destroyUiHierarchy(this.world, buffer, strays[i]);
    }
}
