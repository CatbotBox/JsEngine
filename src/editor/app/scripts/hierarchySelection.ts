import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {revealTreeNode, selectListRows, UiEvents, UiListSelection, UiTreeViewState} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppHierarchy} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHierarchySystem} from "./hierarchyPanel";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";
import {isEntityKey} from "./hierarchyTree";

type TreeRows = UiTreeViewState["rows"];

const VIEW_COMPONENTS = {read: {state: UiTreeViewState, selection: UiListSelection}};
const WITH_ENTITY = {includeEntity: true as const};

export function treeSelectionEntities(state: Readonly<Pick<UiTreeViewState, "rows">>, selection: Readonly<Pick<UiListSelection, "selected" | "cursor">>): Entity[] {
    const entities: Entity[] = [];
    let primary: Entity | undefined;
    for (const index of selection.selected) {
        const key = state.rows[index]?.key;
        if (key === undefined || !isEntityKey(key)) continue;
        if (index === selection.cursor) primary = key;
        else entities.push(key);
    }
    if (primary !== undefined) entities.push(primary);
    return entities;
}

export function shownRowsOf(state: Readonly<Pick<UiTreeViewState, "rowOfKey">>, entities: readonly Entity[]): number[] {
    const rows: number[] = [];
    for (const entity of entities) {
        const index = state.rowOfKey.get(entity);
        if (index !== undefined) rows.push(index);
    }
    return rows;
}

export class EditorAppHierarchySelectionSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppHierarchy, UiTreeViewState, UiListSelection]);
    private readonly _seenRows = new Map<Entity, TreeRows>();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppHierarchySystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        if (workspace === undefined) return;
        const panel = resources.getOrCreate(EditorAppHierarchyPanel);
        const events = resources.tryGet(UiEvents);
        this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity, state, selection}) => {
            const rebuilt = this._seenRows.get(entity) !== state.rows;
            this._seenRows.set(entity, state.rows);
            if (events !== undefined && this.changedByUser(events, entity, rebuilt)) {
                workspace.select(treeSelectionEntities(state, selection));
                panel.shownSelection = workspace.selection;
            }
            const selectionChanged = workspace.selection !== panel.shownSelection;
            if (selectionChanged || rebuilt) this.showSelection(entity, state, workspace, selectionChanged);
        });
        panel.shownSelection = workspace.selection;
    }

    private changedByUser(events: UiEvents, view: Entity, rebuilt: boolean): boolean {
        return events.of("change").some(change => change.target === view && !(rebuilt && change.origin === view));
    }

    private showSelection(view: Entity, state: Readonly<UiTreeViewState>, workspace: EditorWorkspace, reveals: boolean): void {
        selectListRows(this.world, view, shownRowsOf(state, workspace.selection));
        const primary = workspace.primary;
        if (reveals && primary !== undefined) revealTreeNode(this.world, view, primary);
    }
}
