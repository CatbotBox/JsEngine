import {commandBufferOf, EntityCommandBufferSystem, NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "../input/uiEvents";
import {KEYBOARD_FOCUS, UiFocus} from "../input/uiFocus";
import {destroyUiHierarchy, returnUiFocus} from "../popup/uiHierarchyClose";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiList} from "./uiList";
import {UiListRow} from "./uiListRow";
import {listRowUnder} from "./uiListRowUnder";
import {listRowHeightOf} from "./uiListRows";
import {UiOffset} from "../node/uiOffset";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";
import {isOnTreeDisclosure} from "./uiTreeDisclosure";
import {treeRowAt} from "./uiTreeNodes";
import {UiTreeRename} from "./uiTreeRename";
import {UiTreeRenameKeys} from "./uiTreeRenameKeys";
import {beginTreeRename} from "./uiTreeRenaming";
import {shownTreeRowLeadingColumns} from "./uiTreeRowBadge";
import {UiTreeView} from "./uiTreeView";
import {NO_RENAME_TEXT, UiTreeViewState} from "./uiTreeViewState";
import {UiDragDropSystem} from "../input/uiDragDropSystem";
import {UiListSystem} from "./uiListSystem";
import {UiTreeViewSystem} from "./uiTreeViewSystem";
import {UiTreeRowSystem} from "./uiTreeRowSystem";
import type {SystemCtor} from "../../core/system";

type UiTreeRenameOutcome = "submit" | "cancel";

const INCLUDE_DISABLED = true;
const NO_POSITION = 0;
const NO_WIDTH = 0;
const RENAME_COMPONENTS = {read: {rename: UiTreeRename}};
const RENAME_OPTIONS = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const ROW_COMPONENTS = {read: {row: UiListRow}};
const LIVE_ROW_OPTIONS = {includeEntity: true as const};

export class UiTreeRenameSystem extends System {
    private readonly _views = this.createEntityQuery([UiTreeView, UiTreeViewState, UiList]);
    private readonly _renames = this.createEntityQuery([UiTreeRename]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiRect]);
    private readonly _content = new UiContentBox();
    private readonly _closed = new Set<Entity>();
    private readonly _open: Entity[] = [];
    private _keys!: UiTreeRenameKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTreeViewSystem, UiListSystem, UiDragDropSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._views);
        this.requireAnyForUpdate(this._renames);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        this._keys = new UiTreeRenameKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).addAfterTextField(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        this._closed.clear();
        const events = this.world.resources.getOrCreate(UiEvents);
        this.finishOnFieldEvents(events);
        this.cancelOnBlurs(events);
        this.beginOnDoubleClicks(events);
        this.keepRenamesOpen();
    }

    private finishOnFieldEvents(events: UiEvents): void {
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if ((event.type === "submit" || event.type === "cancel") && this.isOpenRename(event.target)) this.finish(event.target, event.type);
        }
    }

    private cancelOnBlurs(events: UiEvents): void {
        const blurs = events.of("blur");
        const count = blurs.length;
        for (let i = 0; i < count; i++) {
            if (this.isOpenRename(blurs[i].target)) this.finish(blurs[i].target, "cancel");
        }
    }

    private beginOnDoubleClicks(events: UiEvents): void {
        const entityManager = this.entityManager;
        const clicks = events.of("doubleClick");
        for (let i = 0; i < clicks.length; i++) {
            const view = clicks[i].target;
            if (clicks[i].button !== PointerButton.Left || !entityManager.exists(view)) continue;
            const component = entityManager.getComponent<UiTreeView>(view, UiTreeView);
            if (component?.renamable !== true) continue;
            const rowEntity = listRowUnder(this.world, view, clicks[i].origin);
            const index = rowEntity === NULL_ENTITY ? NO_ROW_INDEX : entityManager.getComponent<UiListRow>(rowEntity, UiListRow)!.index;
            const row = treeRowAt(this.world, view, index);
            if (row !== undefined && !isOnTreeDisclosure(this.world, component, rowEntity, row, clicks[i].x, this._content)) beginTreeRename(this.world, view, row.key);
        }
    }

    private keepRenamesOpen(): void {
        const open = this._open;
        open.length = 0;
        this._renames.stream(RENAME_COMPONENTS, RENAME_OPTIONS).forEach(({entity}) => {
            if (!this._closed.has(entity)) open.push(entity);
        });
        for (let i = 0; i < open.length; i++) this.keepOpen(open[i]);
    }

    private keepOpen(overlay: Entity): void {
        const entityManager = this.entityManager;
        const rename = entityManager.getComponent<UiTreeRename>(overlay, UiTreeRename)!;
        const view = rename.view;
        const viewed = entityManager.exists(view) && entityManager.hasComponent(view, UiTreeView);
        const state = viewed ? entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState) : undefined;
        if (state === undefined || state.renameField !== overlay) {
            this._closed.add(overlay);
            destroyUiHierarchy(this.world, commandBufferOf(this.world), overlay);
            return;
        }
        const index = rename.key === undefined ? NO_ROW_INDEX : state.rowOfKey.get(rename.key) ?? NO_ROW_INDEX;
        if (index === NO_ROW_INDEX) {
            this.finish(overlay, "cancel");
            return;
        }
        this.place(overlay, view, state, index);
        if (!rename.focusPending) return;
        rename.focusPending = false;
        this.world.resources.getOrCreate(UiFocus).focus(overlay, KEYBOARD_FOCUS);
    }

    private place(overlay: Entity, view: Entity, state: Readonly<UiTreeViewState>, index: number): void {
        const entityManager = this.entityManager;
        const list = entityManager.getComponent<UiList>(view, UiList);
        const component = entityManager.getComponent<UiTreeView>(view, UiTreeView);
        const offset = entityManager.getComponent<UiOffset>(overlay, UiOffset);
        const size = entityManager.getComponent<UiSize>(overlay, UiSize);
        if (list === undefined || component === undefined || offset === undefined || size === undefined) return;
        const rowHeight = listRowHeightOf(list);
        const y = index * rowHeight;
        if (offset.y !== y) offset.y = y;
        if (size.height !== rowHeight) size.height = rowHeight;
        const row = this.liveRowOf(view);
        if (row === NULL_ENTITY) return;
        const rect = entityManager.getComponent<UiRect>(row, UiRect)!;
        const shown = state.rows[index];
        const x = measuredContentOf(entityManager, row, this._content).left - rect.x + shownTreeRowLeadingColumns(this.world, view, component, state.builtSource, shown.key, shown.depth);
        const width = Math.max(NO_WIDTH, rect.width - x);
        if (offset.x !== x) offset.x = x;
        if (size.width !== width) size.width = width;
    }

    private liveRowOf(view: Entity): Entity {
        let found: Entity = NULL_ENTITY;
        this._rows.stream(ROW_COMPONENTS, LIVE_ROW_OPTIONS).forEach(({entity, row}) => {
            if (found === NULL_ENTITY && row.list === view && row.index !== NO_ROW_INDEX) found = entity;
        });
        return found;
    }

    private finish(overlay: Entity, outcome: UiTreeRenameOutcome): void {
        const entityManager = this.entityManager;
        const rename = entityManager.getComponent<UiTreeRename>(overlay, UiTreeRename)!;
        const view = rename.view;
        this._closed.add(overlay);
        const focus = this.world.resources.getOrCreate(UiFocus);
        if (focus.focused === overlay) returnUiFocus(this.world, focus, view);
        const text = entityManager.getComponent<UiTextField>(overlay, UiTextField)?.text ?? NO_RENAME_TEXT;
        destroyUiHierarchy(this.world, commandBufferOf(this.world), overlay);
        const state = entityManager.exists(view) ? entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState) : undefined;
        if (state === undefined || state.renameField !== overlay) return;
        state.renameField = NULL_ENTITY;
        state.renamedKey = rename.key;
        state.renameText = text;
        const index = rename.key === undefined ? NO_ROW_INDEX : state.rowOfKey.get(rename.key) ?? NO_ROW_INDEX;
        this.world.resources.getOrCreate(UiEvents).emit(outcome, view, overlay, NO_POSITION, NO_POSITION).index = index;
    }

    private isOpenRename(entity: Entity): boolean {
        const entityManager = this.entityManager;
        return !this._closed.has(entity) && entityManager.exists(entity) && entityManager.hasComponent(entity, UiTreeRename);
    }
}

export const UI_TREE_VIEW_SYSTEMS: readonly SystemCtor<System>[] = [UiTreeViewSystem, UiTreeRenameSystem, UiTreeRowSystem];
