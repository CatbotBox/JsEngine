import {commandBufferOf, EntityCommandBufferSystem, System, Unchanged} from "../../core";
import type {EntityCommandBuffer} from "../../core";
import {ComponentLookup} from "../../core/componentLookup";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import type {TextColor} from "../../rendering/textColor";
import type {TreeRow} from "../tree/treeRows";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import {UiListRow} from "./uiListRow";
import {isRowIndex} from "./uiRowIndex";
import {UiText} from "../node/uiText";
import {UiTreeRowDrawer} from "./uiTreeRowDrawer";
import {sameTreeBadge, treeRowLeadingColumns} from "./uiTreeRowBadge";
import type {UiTreeRowBadge} from "./uiTreeRowBadge";
import type {UiTreeSource} from "./uiTreeSources";
import {treeThemeOf, UiTreeThemeWatch} from "./uiTreeTheme";
import {UiTreeView} from "./uiTreeView";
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
const COLORED_ROW_COMPONENTS = {write: {row: UiListRow}};
const EVERY_NEW_ROW = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const EVERY_TREE_ROW = {includeDisabled: INCLUDE_DISABLED};

function syncTreeRow(treeRow: UiTreeViewRow, shown: TreeRow<UiTreeKey>, badge: UiTreeRowBadge | undefined): boolean {
    if (treeRow.key === shown.key && treeRow.depth === shown.depth && treeRow.hasChildren === shown.hasChildren && treeRow.expanded === shown.expanded
        && sameTreeBadge(treeRow.badge, badge)) return false;
    treeRow.key = shown.key;
    treeRow.depth = shown.depth;
    treeRow.hasChildren = shown.hasChildren;
    treeRow.expanded = shown.expanded;
    treeRow.badge = badge;
    return true;
}

export class UiTreeRowSystem extends System {
    private readonly _views = this.createEntityQuery([UiTreeView, UiTreeViewState]);
    private readonly _newRows = this.createEntityQuery([UiListRow, UiText], [UiTreeViewRow]);
    private readonly _textRows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _treeRows = this.createEntityQuery([UiListRow, UiTreeViewRow, UiText]);
    private readonly _viewLookup = new ComponentLookup(this, UiTreeView);
    private readonly _stateLookup = new ComponentLookup(this, UiTreeViewState);
    private readonly _drawer = new UiTreeRowDrawer(this);
    private readonly _themeWatch = new UiTreeThemeWatch();
    private readonly _metricsWatch = new UiTextMetricsWatch();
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
        const theme = treeThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const metricsChanged = this._metricsWatch.changed(uiTextMetricsOf(this.world));
        const resyncsAll = this._views.stream(VIEW_COMPONENTS, this._changedViews).hasAny() || themeChanged || metricsChanged;
        let buffer: EntityCommandBuffer | undefined;
        this._newRows.stream(NEW_ROW_COMPONENTS, resyncsAll ? EVERY_NEW_ROW : this._changedNewRows).consume(({entity, row, text}) => {
            const shown = this.shownRowOf(row);
            if (shown === undefined) return Unchanged;
            const treeRow = new UiTreeViewRow();
            treeRow.view = row.list;
            const badge = this.badgeOf(row, shown);
            syncTreeRow(treeRow, shown, badge);
            (buffer ??= commandBufferOf(this.world)).addComponent(entity, treeRow);
            return this.syncText(row, shown, badge, text) ? undefined : Unchanged;
        });
        this._treeRows.stream(TREE_ROW_COMPONENTS, resyncsAll ? EVERY_TREE_ROW : this._changedTreeRows).consume(({row, treeRow, text}) => {
            const shown = this.shownRowOf(row);
            if (shown === undefined) return Unchanged;
            const badge = this.badgeOf(row, shown);
            const rowChanged = syncTreeRow(treeRow, shown, badge);
            return this.syncText(row, shown, badge, text) || rowChanged ? undefined : Unchanged;
        });
        this._textRows.stream(COLORED_ROW_COMPONENTS, resyncsAll ? EVERY_TREE_ROW : this._changedTreeRows).consume(({row}) => {
            const foreground = this.foregroundOf(row);
            if (foreground === row.foreground) return Unchanged;
            row.foreground = foreground;
            return undefined;
        });
    }

    private shownRowOf(row: Readonly<UiListRow>): TreeRow<UiTreeKey> | undefined {
        const state = this._stateLookup.tryGetComponent(row.list, READ_ONLY);
        if (state === undefined || !isRowIndex(row.index, state.rows.length)) return undefined;
        return state.rows[row.index];
    }

    private sourceOf(row: Readonly<UiListRow>): UiTreeSource | undefined {
        return this._stateLookup.tryGetComponent(row.list, READ_ONLY)?.builtSource;
    }

    private foregroundOf(row: Readonly<UiListRow>): TextColor {
        const shown = this.shownRowOf(row);
        return shown === undefined ? row.foreground : this.sourceOf(row)?.foregroundOf?.(row.list, shown.key) ?? row.foreground;
    }

    private badgeOf(row: Readonly<UiListRow>, shown: TreeRow<UiTreeKey>): UiTreeRowBadge | undefined {
        return this.sourceOf(row)?.badgeOf?.(row.list, shown.key);
    }

    private syncText(row: Readonly<UiListRow>, shown: TreeRow<UiTreeKey>, badge: UiTreeRowBadge | undefined, text: UiText): boolean {
        const view = this._viewLookup.tryGetComponent(row.list, READ_ONLY);
        const source = this.sourceOf(row);
        if (view === undefined) return false;
        const label = source === undefined ? NO_LABEL : source.labelOf(row.list, shown.key);
        const leadingColumns = treeRowLeadingColumns(view, shown.depth, badge, treeThemeOf(this.world), uiTextMetricsOf(this.world));
        if (text.text === label && text.leadingColumns === leadingColumns) return false;
        text.text = label;
        text.leadingColumns = leadingColumns;
        return true;
    }
}
