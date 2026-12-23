import type {Entity} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {UiTreeKey, UiTreeRowBadge, UiTreeSource} from "@jsengine/engine/ui";
import type {EditorEntitySummary} from "../../editorProtocol";
import {memberInitial, selectorsOfSummary} from "../../model/collaborators";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {CollabMember} from "../../project/collabProtocol";
import {buildEntityTree, entitySummaryLabel} from "../../model/entityTree";
import type {EntityTreeNode} from "../../model/entityTree";
import {EMPTY_SEARCH, matchesHierarchySearch, parseHierarchySearch} from "../../model/hierarchySearch";
import {sceneGroups} from "../../model/sceneHierarchy";
import type {SceneGroup} from "../../model/sceneHierarchy";
import {HierarchyTreeShape} from "./hierarchyTreeShape";
import {DISABLED_PREFAB_COLOR, PREFAB_COLOR} from "./prefabColor";

const NO_KEYS: readonly UiTreeKey[] = [];
const NO_GROUPS: readonly SceneGroup[] = [];
const NO_VIEWS: ReadonlySet<Entity> = new Set();
const NO_INPUTS = "";
const NO_SUFFIX = "";
const NO_MEMBERS: readonly CollabMember[] = [];
const NO_BADGES: ReadonlyMap<UiTreeKey, UiTreeRowBadge> = new Map();
const COLLABORATOR_BADGE_TEXT = TextColor.packedRgb(0xffffff);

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
    private _disabledColor: TextColor = TextColor.DEFAULT;
    private _searchText = "";
    private _search = EMPTY_SEARCH;
    private _members: readonly CollabMember[] = NO_MEMBERS;
    private _badges: ReadonlyMap<UiTreeKey, UiTreeRowBadge> = NO_BADGES;
    private _badgesKey = NO_INPUTS;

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

    public badgeOf(_view: Entity, key: UiTreeKey): UiTreeRowBadge | undefined {
        return this._badges.get(key);
    }

    public foregroundOf(_view: Entity, key: UiTreeKey): TextColor {
        const summary = this.summaryOf(key);
        if (summary === undefined) return TextColor.DEFAULT;
        if (summary.prefabSourcePath !== null) return summary.enabled ? PREFAB_COLOR : DISABLED_PREFAB_COLOR;
        return summary.enabled ? TextColor.DEFAULT : this._disabledColor;
    }

    public show(workspace: EditorWorkspace | undefined, startSuffix: string, disabledColor: TextColor = TextColor.BRIGHT_BLACK): void {
        this._disabledColor = disabledColor;
        if (workspace === undefined) {
            if (this._shape.roots.length > 0) this.replace(NO_GROUPS);
            this.showBadges(NO_BADGES);
            return;
        }
        const scenes = workspace.scenes, sceneInputs = sceneInputsOf(workspace);
        const members = workspace.collaboration?.members ?? NO_MEMBERS;
        const shapeCurrent = workspace.entities === this._entities && scenes.worldScenes === this._worldScenes && sceneInputs === this._sceneInputs && startSuffix === this._startSuffix;
        if (shapeCurrent && members === this._members) return;
        this._members = members;
        if (!shapeCurrent) {
            this._startSuffix = startSuffix;
            this._entities = workspace.entities;
            this._worldScenes = scenes.worldScenes;
            this._sceneInputs = sceneInputs;
            const roots: readonly EntityTreeNode[] = buildEntityTree(workspace.entities);
            this.replace(sceneGroups(scenes.activeTab.scenes, scenes.worldScenes, roots, scenes.startScene));
        }
        this.showBadges(this.collaboratorBadges(workspace));
    }

    private collaboratorBadges(workspace: EditorWorkspace): ReadonlyMap<UiTreeKey, UiTreeRowBadge> {
        if (this._members.length === 0) return NO_BADGES;
        const badges = new Map<UiTreeKey, UiTreeRowBadge>();
        for (const summary of this._shape.summaries.values()) {
            const selectors = selectorsOfSummary(workspace, summary);
            if (selectors.length === 0) continue;
            badges.set(summary.entity, {text: selectors.map(member => memberInitial(member.name)).join(""), foreground: COLLABORATOR_BADGE_TEXT, background: TextColor.packedRgb(selectors[0].color)});
        }
        return badges;
    }

    private showBadges(badges: ReadonlyMap<UiTreeKey, UiTreeRowBadge>): void {
        const key = [...badges].map(([entity, badge]) => `${entity}:${badge.text}:${badge.background}`).join(",");
        if (key === this._badgesKey) return;
        this._badgesKey = key;
        this._badges = badges;
        this._version++;
    }

    private replace(groups: readonly SceneGroup[]): void {
        const shape = new HierarchyTreeShape(groups, this._startSuffix);
        const changed = shape.signature !== this._shape.signature;
        this._shape = shape;
        if (changed) this._version++;
    }
}
