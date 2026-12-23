import {Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {PointerButton} from "@jsengine/engine/input";
import {listRowUnder, scrollToListRow, selectListRows, UiEvents, UiKeyHandlers, UiList, UiListRow, UiListSelection} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import type {ProjectPanel} from "../../model/projectPanel";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppLookSpacingSystem} from "./lookSpacingSystem";
import {EditorAppProjectItems} from "./projectComponents";
import {gridIndicesOf, gridSelectionPaths} from "./projectGridSelection";
import {EditorAppProjectKeys} from "./projectKeys";
import {EditorAppProjectPanelSystem} from "./projectPanelHost";
import {EditorAppProjectPanel} from "./projectPanelResource";

const GRID_COMPONENTS = {read: {selection: UiListSelection}, write: {list: UiList}};
const WITH_ENTITY = {includeEntity: true as const};
const NO_ROWS = 0;
const SINGLE_ROW = 1;

export class EditorAppProjectGridSystem extends EditorAppSystem {
    private readonly _grids = this.createEntityQuery([EditorAppProjectItems, UiList, UiListSelection]);
    private _keys!: EditorAppProjectKeys;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppLookSpacingSystem, EditorAppProjectPanelSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._grids);
        this._keys = new EditorAppProjectKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppProject).projectPanel;
        const shown = resources.getOrCreate(EditorAppProjectPanel);
        if (panel === undefined) {
            if (shown.shownPanel !== undefined) this.clear(shown);
            return;
        }
        const events = resources.tryGet(UiEvents);
        this._grids.stream(GRID_COMPONENTS, WITH_ENTITY).consume(({entity, selection, list}) => {
            if (events !== undefined) this.applyEvents(events, entity, panel, selection);
            const listed = shown.shownPanel !== panel || shown.shownListing !== panel.listingVersion;
            const items = panel.shownItems();
            const recounted = listed && list.rowCount !== items.length;
            if (recounted) list.rowCount = items.length;
            if (listed || shown.shownSelection !== panel.selectionVersion) selectListRows(this.world, entity, gridIndicesOf(items, panel.selectedPaths));
            if (shown.reveals !== shown.shownReveals) this.reveal(entity, panel);
            return recounted ? undefined : Unchanged;
        });
        shown.shownPanel = panel;
        shown.shownListing = panel.listingVersion;
        shown.shownSelection = panel.selectionVersion;
        shown.shownReveals = shown.reveals;
    }

    private clear(shown: EditorAppProjectPanel): void {
        this._grids.stream(GRID_COMPONENTS).consume(({list}) => {
            if (list.rowCount === NO_ROWS) return Unchanged;
            list.rowCount = NO_ROWS;
            return undefined;
        });
        shown.forget();
    }

    private applyEvents(events: UiEvents, grid: Entity, panel: ProjectPanel, selection: Readonly<UiListSelection>): void {
        const items = panel.shownItems();
        const changed = events.of("change").some(change => change.target === grid);
        if (changed || events.of("click").some(click => this.repeatsSelection(click, grid, selection))) {
            panel.select(gridSelectionPaths(items, selection));
            this.world.resources.getOrCreate(EditorAppProjectPanel).shownSelection = panel.selectionVersion;
        }
        for (const activate of events.of("activate")) {
            const item = activate.target === grid ? items[activate.index] : undefined;
            if (item !== undefined) panel.activate(item.path, item.kind);
        }
    }

    private repeatsSelection(click: Readonly<UiClickEvent>, grid: Entity, selection: Readonly<UiListSelection>): boolean {
        if (click.target !== grid || click.button !== PointerButton.Left) return false;
        const row = this.entityManager.getComponent<UiListRow>(listRowUnder(this.world, grid, click.origin), UiListRow);
        return row !== undefined && selection.selected.length === SINGLE_ROW && selection.isSelected(row.index);
    }

    private reveal(grid: Entity, panel: ProjectPanel): void {
        const primary = panel.primaryPath;
        const [index] = primary === undefined ? [] : gridIndicesOf(panel.shownItems(), [primary]);
        if (index !== undefined) scrollToListRow(this.world, grid, index);
    }
}
