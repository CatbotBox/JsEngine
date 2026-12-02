import {EntityCommandBufferSystem, System, Unchanged} from "../../core";
import type {EntityCommandBuffer} from "../../core";
import {ComponentLookup} from "../../core/entityArchetype";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import type {TreeRow} from "../tree/treeRows";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiListRow} from "./uiListRow";
import {isRowIndex} from "./uiRowIndex";
import {UiText} from "../node/uiText";
import {UiTreeRowDrawer} from "./uiTreeRowDrawer";
import {treeLeadingColumns, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UiTreeViewRow} from "./uiTreeViewRow";
import {UiTreeViewState} from "./uiTreeViewState";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiListLookSystem} from "./uiListLookSystem";
import {UiListRevealSystem} from "./uiListRevealSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const READ_ONLY = true;
const NO_LABEL = "";
const SYNCED_COMPONENTS = [UiTreeViewRow, UiText];
const VIEW_COMPONENTS = {read: {view: UiTreeView, state: UiTreeViewState}};
const NEW_ROW_COMPONENTS = {read: {row: UiListRow}, write: {text: UiText}};
const TREE_ROW_COMPONENTS = {read: {row: UiListRow}, write: {treeRow: UiTreeViewRow, text: UiText}};
const EVERY_NEW_ROW = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const EVERY_TREE_ROW = {includeDisabled: INCLUDE_DISABLED};

function syncTreeRow(treeRow: UiTreeViewRow, shown: TreeRow<UiTreeKey>): boolean {
    if (treeRow.key === shown.key && treeRow.depth === shown.depth && treeRow.hasChildren === shown.hasChildren && treeRow.expanded === shown.expanded) return false;
    treeRow.key = shown.key;
    treeRow.depth = shown.depth;
    treeRow.hasChildren = shown.hasChildren;
    treeRow.expanded = shown.expanded;
    return true;
}

export class UiTreeRowSystem extends System {
    private readonly _views = this.createEntityQuery([UiTreeView, UiTreeViewState]);
    private readonly _newRows = this.createEntityQuery([UiListRow, UiText], [UiTreeViewRow]);
    private readonly _treeRows = this.createEntityQuery([UiListRow, UiTreeViewRow, UiText]);
    private readonly _viewLookup = new ComponentLookup(this, UiTreeView);
    private readonly _stateLookup = new ComponentLookup(this, UiTreeViewState);
    private readonly _drawer = new UiTreeRowDrawer(this);
    private readonly _changedViews = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private readonly _changedNewRows = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, filterBlackList: SYNCED_COMPONENTS, structuralFilter: "additions" as const};
    private readonly _changedTreeRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, filterBlackList: SYNCED_COMPONENTS, structuralFilter: "additions" as const};

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiListRevealSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListLookSystem, UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._views);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        const stamp = this.lastUpdateStamp;
        this._changedViews.filterLastUpdated = stamp;
        this._changedNewRows.filterLastUpdated = stamp;
        this._changedTreeRows.filterLastUpdated = stamp;
        const resyncsAll = this._views.stream(VIEW_COMPONENTS, this._changedViews).hasAny();
        let buffer: EntityCommandBuffer | undefined;
        this._newRows.stream(NEW_ROW_COMPONENTS, resyncsAll ? EVERY_NEW_ROW : this._changedNewRows).consume(({entity, row, text}) => {
            const shown = this.shownRowOf(row);
            if (shown === undefined) return Unchanged;
            const treeRow = new UiTreeViewRow();
            treeRow.view = row.list;
            syncTreeRow(treeRow, shown);
            (buffer ??= this.commandBuffer()).addComponent(entity, treeRow);
            return this.syncText(row, shown, text) ? undefined : Unchanged;
        });
        this._treeRows.stream(TREE_ROW_COMPONENTS, resyncsAll ? EVERY_TREE_ROW : this._changedTreeRows).consume(({row, treeRow, text}) => {
            const shown = this.shownRowOf(row);
            if (shown === undefined) return Unchanged;
            const rowChanged = syncTreeRow(treeRow, shown);
            return this.syncText(row, shown, text) || rowChanged ? undefined : Unchanged;
        });
    }

    private shownRowOf(row: Readonly<UiListRow>): TreeRow<UiTreeKey> | undefined {
        const state = this._stateLookup.tryGetComponent(row.list, READ_ONLY);
        if (state === undefined || !isRowIndex(row.index, state.rows.length)) return undefined;
        return state.rows[row.index];
    }

    private syncText(row: Readonly<UiListRow>, shown: TreeRow<UiTreeKey>, text: UiText): boolean {
        const view = this._viewLookup.tryGetComponent(row.list, READ_ONLY);
        const source = this._stateLookup.tryGetComponent(row.list, READ_ONLY)?.builtSource;
        if (view === undefined) return false;
        const label = source === undefined ? NO_LABEL : source.labelOf(row.list, shown.key);
        const leadingColumns = treeLeadingColumns(view, shown.depth);
        if (text.text === label && text.leadingColumns === leadingColumns) return false;
        text.text = label;
        text.leadingColumns = leadingColumns;
        return true;
    }

    private commandBuffer(): EntityCommandBuffer {
        return this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    }
}
