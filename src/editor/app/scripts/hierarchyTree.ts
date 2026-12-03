import type {Entity} from "@jsengine/engine/core";
import type {UiTreeKey, UiTreeSource} from "@jsengine/engine/ui";
import type {EditorEntitySummary} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {buildEntityTree, entitySummaryLabel} from "../../model/entityTree";
import type {EntityTreeNode} from "../../model/entityTree";
import {EMPTY_SEARCH, matchesHierarchySearch, parseHierarchySearch} from "../../model/hierarchySearch";
import {sceneGroups} from "../../model/sceneHierarchy";
import type {SceneGroup} from "../../model/sceneHierarchy";
import {HierarchyTreeShape} from "./hierarchyTreeShape";

const NO_KEYS: readonly UiTreeKey[] = [];
const NO_GROUPS: readonly SceneGroup[] = [];
const NO_VIEWS: ReadonlySet<Entity> = new Set();
const NO_INPUTS = "";
const NO_SUFFIX = "";

export function isEntityKey(key: UiTreeKey): key is Entity {
    return typeof key === "number";
}

function sceneInputsOf(workspace: EditorWorkspace): string {
    const scenes = workspace.scenes;
    return JSON.stringify([scenes.startScene, scenes.activeTab.scenes]);
}

export class EditorAppHierarchyTree implements UiTreeSource {
    public views: ReadonlySet<Entity> = NO_VIEWS;
    private _shape = new HierarchyTreeShape(NO_GROUPS);
    private _version = 0;
    private _entities: readonly EditorEntitySummary[] | undefined;
    private _worldScenes: unknown;
    private _sceneInputs = NO_INPUTS;
    private _startSuffix = NO_SUFFIX;
    private _searchText = "";
    private _search = EMPTY_SEARCH;

    public sourcesTreeOf(view: Entity): boolean {
        return this.views.has(view);
    }

    public versionOf(): number {
        return this._version;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return this._shape.roots;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return this._shape.children.get(key) ?? NO_KEYS;
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return this._shape.labels.get(key) ?? String(key);
    }

    public matches(_view: Entity, key: UiTreeKey, search: string): boolean {
        const summary = isEntityKey(key) ? this._shape.summaries.get(key) : undefined;
        if (summary === undefined) return false;
        if (search !== this._searchText) {
            this._searchText = search;
            this._search = parseHierarchySearch(search);
        }
        return matchesHierarchySearch(this._search, entitySummaryLabel(summary), summary.componentTypeNames);
    }

    public summaryOf(key: UiTreeKey): EditorEntitySummary | undefined {
        return isEntityKey(key) ? this._shape.summaries.get(key) : undefined;
    }

    public groupOf(key: UiTreeKey): SceneGroup | undefined {
        return isEntityKey(key) ? undefined : this._shape.groups.get(key);
    }

    public show(workspace: EditorWorkspace | undefined, startSuffix: string): void {
        if (workspace === undefined) {
            if (this._shape.roots.length > 0) this.replace(NO_GROUPS);
            return;
        }
        const scenes = workspace.scenes, sceneInputs = sceneInputsOf(workspace);
        if (workspace.entities === this._entities && scenes.worldScenes === this._worldScenes && sceneInputs === this._sceneInputs && startSuffix === this._startSuffix) return;
        this._startSuffix = startSuffix;
        this._entities = workspace.entities;
        this._worldScenes = scenes.worldScenes;
        this._sceneInputs = sceneInputs;
        const roots: readonly EntityTreeNode[] = buildEntityTree(workspace.entities);
        this.replace(sceneGroups(scenes.activeTab.scenes, scenes.worldScenes, roots, scenes.startScene));
    }

    private replace(groups: readonly SceneGroup[]): void {
        const shape = new HierarchyTreeShape(groups, this._startSuffix);
        const changed = shape.signature !== this._shape.signature;
        this._shape = shape;
        if (changed) this._version++;
    }
}
