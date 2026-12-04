import {Resource, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {revealTreeNode, selectListRows, UiEvents, UiListSelection, UiText, UiTreeSources, UiTreeViewState} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {systemTreePlaceholderText} from "../../model/systemTree";
import {EditorAppProject} from "./editorAppProject";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {shownInUi} from "./shownInUi";
import {EditorAppSystemsPlaceholder, EditorAppSystemTree} from "./systemsComponents";
import {showPadding} from "./systemsLayout";
import {systemsLookOf} from "./systemsLook";
import {EditorAppSystemTreeSource} from "./systemTreeSource";

type TreeRows = UiTreeViewState["rows"];

const NO_ROWS: readonly number[] = [];
const NO_TEXT = "";
const NO_SELECTED_SYSTEM = undefined;
const TREE_HIDDEN = false;
const INCLUDE_DISABLED = true;
const VIEW_COMPONENTS = {read: {state: UiTreeViewState, selection: UiListSelection}};
const PLACEHOLDER_COMPONENTS = {write: {text: UiText}};
const ALSO_DISABLED = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class EditorAppSystemsPanel extends Resource {
    public readonly source = new EditorAppSystemTreeSource();
    public workspace: EditorWorkspace | undefined = undefined;
    public treeShown = false;
    public shownSelected: string | undefined = NO_SELECTED_SYSTEM;
    public readonly seenRows = new Map<Entity, TreeRows>();
}

export function selectedSystemOf(state: Readonly<Pick<UiTreeViewState, "rows">>, selection: Readonly<Pick<UiListSelection, "selected">>): string | undefined {
    const key = state.rows[selection.selected[selection.selected.length - 1]]?.key;
    return typeof key === "string" ? key : undefined;
}

export class EditorAppSystemsSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppSystemTree, UiTreeViewState, UiListSelection]);
    private readonly _placeholders = this.createEntityQuery([EditorAppSystemsPlaceholder, UiText]);
    private _panel!: EditorAppSystemsPanel;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this.requireAnyForUpdate(this._placeholders);
        this._panel = this.world.resources.getOrCreate(EditorAppSystemsPanel);
        this.world.resources.getOrCreate(UiTreeSources).add(this._panel.source);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiTreeSources)?.remove(this._panel.source);
        this._panel.workspace?.systems.showTree(TREE_HIDDEN);
    }

    onUpdate(): void {
        const panel = this._panel;
        const workspace = this.world.resources.getOrCreate(EditorAppProject).workspace;
        if (workspace !== panel.workspace) this.follow(panel, workspace);
        const views = entitiesIncludingDisabled(this._views), placeholders = entitiesIncludingDisabled(this._placeholders);
        if (views.length !== panel.source.views.size || views.some(view => !panel.source.views.has(view))) panel.source.views = new Set(views);
        const treeShown = [...views, ...placeholders].some(entity => shownInUi(this.world, entity));
        if (treeShown !== panel.treeShown) {
            panel.treeShown = treeShown;
            workspace?.systems.showTree(treeShown);
        }
        const tree = workspace?.systems.tree;
        panel.source.show(tree);
        this.showPlaceholder(views, systemTreePlaceholderText(tree));
        if (workspace !== undefined) this.followSelection(panel, workspace);
    }

    private follow(panel: EditorAppSystemsPanel, workspace: EditorWorkspace | undefined): void {
        panel.workspace?.systems.showTree(TREE_HIDDEN);
        panel.workspace = workspace;
        panel.treeShown = false;
        panel.shownSelected = NO_SELECTED_SYSTEM;
    }

    private showPlaceholder(views: readonly Entity[], text: string | undefined): void {
        const look = systemsLookOf(this.world);
        this._placeholders.stream(PLACEHOLDER_COMPONENTS, ALSO_DISABLED).consume(({entity, text: shown}) => {
            showIf(this.world, entity, text !== undefined);
            showPadding(this.world, entity, look.placeholderPaddingX, look.placeholderPaddingY);
            const wanted = text ?? NO_TEXT;
            if (shown.text === wanted) return Unchanged;
            shown.text = wanted;
            return undefined;
        });
        for (const view of views) showIf(this.world, view, text === undefined);
    }

    private followSelection(panel: EditorAppSystemsPanel, workspace: EditorWorkspace): void {
        const events = this.world.resources.tryGet(UiEvents);
        const selectedBefore = panel.shownSelected;
        this._views.stream(VIEW_COMPONENTS, ALSO_DISABLED).consume(({entity, state, selection}) => {
            const rebuilt = panel.seenRows.get(entity) !== state.rows;
            panel.seenRows.set(entity, state.rows);
            if (events !== undefined) this.applyUserChoices(events, entity, state, selection, workspace, rebuilt);
            const selectedChanged = workspace.selectedSystem !== selectedBefore;
            if (selectedChanged || rebuilt) this.showSelection(entity, state, workspace.selectedSystem, selectedChanged);
        });
        panel.shownSelected = workspace.selectedSystem;
    }

    private applyUserChoices(events: UiEvents, view: Entity, state: Readonly<UiTreeViewState>, selection: Readonly<UiListSelection>, workspace: EditorWorkspace, rebuilt: boolean): void {
        if (events.of("change").some(change => change.target === view && !(rebuilt && change.origin === view))) {
            const chosen = selectedSystemOf(state, selection);
            if (chosen !== undefined) workspace.selectSystem(chosen);
        }
        for (const activate of events.of("activate")) {
            if (activate.target !== view) continue;
            const key = state.rows[activate.index]?.key;
            const rerunOf = key === undefined ? undefined : this._panel.source.nodeOf(key)?.rerunOf;
            if (rerunOf !== undefined) workspace.selectSystem(rerunOf);
        }
    }

    private showSelection(view: Entity, state: Readonly<UiTreeViewState>, selected: string | undefined, reveals: boolean): void {
        const row = selected === undefined ? undefined : state.rowOfKey.get(selected);
        selectListRows(this.world, view, row === undefined ? NO_ROWS : [row]);
        if (reveals && selected !== undefined) revealTreeNode(this.world, view, selected);
    }
}
