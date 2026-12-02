import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {beginTreeRename, revealTreeNode, treeRowAt, UiEvents, UiTreeViewState} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {entitySummaryLabel} from "../../model/entityTree";
import {EditorAppHierarchy} from "./components";
import type {EditorAppCommands} from "./editorAppCommands";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHierarchyPanel} from "./hierarchyPanelState";
import {EditorAppHierarchySelectionSystem} from "./hierarchySelection";
import {isEntityKey} from "./hierarchyTree";
import type {EditorAppHierarchyTree} from "./hierarchyTree";

const VIEW_COMPONENTS = {read: {state: UiTreeViewState}};
const WITH_ENTITY = {includeEntity: true as const};
const RENAME_REVEAL_FRAMES = 3;
const NO_REVEAL_FRAMES = 0;

export function renamedName(tree: EditorAppHierarchyTree, entity: Entity, text: string): string | null | undefined {
    const name = text.trim();
    const summary = tree.summaryOf(entity);
    if (summary !== undefined && summary.name === null && name === entitySummaryLabel(summary)) return undefined;
    return name.length === 0 ? null : name;
}

export class EditorAppHierarchyRenameSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppHierarchy, UiTreeViewState]);
    private _revealFrames = NO_REVEAL_FRAMES;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppHierarchySelectionSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        if (workspace === undefined) return;
        const tree = resources.getOrCreate(EditorAppHierarchyPanel).tree;
        const events = resources.tryGet(UiEvents);
        if (events !== undefined) this.applyEvents(events, tree, workspace);
        this.beginRequestedRename(project.commands);
    }

    private applyEvents(events: UiEvents, tree: EditorAppHierarchyTree, workspace: EditorWorkspace): void {
        for (const activate of events.of("activate")) {
            const pointed = tree.sourcesTreeOf(activate.target) && activate.origin !== activate.target;
            const key = pointed ? treeRowAt(this.world, activate.target, activate.index)?.key : undefined;
            if (key !== undefined && isEntityKey(key)) beginTreeRename(this.world, activate.target, key);
        }
        for (const submit of events.of("submit")) {
            const state = tree.sourcesTreeOf(submit.target) ? this.entityManager.getComponent<UiTreeViewState>(submit.target, UiTreeViewState) : undefined;
            const key = state?.renamedKey;
            if (state === undefined || key === undefined || !isEntityKey(key)) continue;
            const name = renamedName(tree, key, state.renameText);
            if (name !== undefined) void workspace.rename(key, name);
        }
    }

    private beginRequestedRename(commands: EditorAppCommands): void {
        const entity = commands.renameRequest;
        if (entity === undefined) return;
        let shown = false;
        this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity: view, state}) => {
            if (shown) return;
            if (state.rowOfKey.has(entity)) {
                beginTreeRename(this.world, view, entity);
                shown = true;
            } else if (this._revealFrames === NO_REVEAL_FRAMES) {
                revealTreeNode(this.world, view, entity);
            }
        });
        this._revealFrames++;
        if (!shown && this._revealFrames <= RENAME_REVEAL_FRAMES) return;
        commands.renameRequest = undefined;
        this._revealFrames = NO_REVEAL_FRAMES;
    }
}
