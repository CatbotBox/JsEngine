import {getEntityCreationOrder, NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {childEntitiesOf, orderedSceneRoots, parentEntityOf} from "../../scene/sceneHierarchy";
import {UiAncestorEnabledWatch} from "./uiAncestorEnabledWatch";
import {UiRect} from "./uiRect";
import {UiRootSettings} from "./uiRootSettings";

const UNKNOWN_CREATION_ORDER = 0;
const NOT_LISTED = -1;

export class UiRootEntry {
    public readonly settings = new UiRootSettings();
    public readonly hierarchyPath: number[] = [];
    public sceneRoot: Entity = NULL_ENTITY;
    public underDisabledAncestor = false;

    public constructor(public readonly slot: number, public readonly entity: Entity) {
    }
}

function isUiNode(world: World, entity: Entity): boolean {
    return world.entityManager.hasComponent(entity, UiRect);
}

export function isUiRoot(world: World, node: Entity): boolean {
    const parent = parentEntityOf(world, node);
    return parent === undefined || !isUiNode(world, parent);
}

function creationOrderOf(entity: Entity): number {
    return getEntityCreationOrder(entity) ?? UNKNOWN_CREATION_ORDER;
}

function compareCreationOrder(a: Entity, b: Entity): number {
    return creationOrderOf(a) - creationOrderOf(b);
}

function compareHierarchyPaths(a: readonly number[], b: readonly number[]): number {
    const shared = Math.min(a.length, b.length);
    for (let i = 0; i < shared; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return a.length - b.length;
}

function compareRoots(a: UiRootEntry, b: UiRootEntry): number {
    return a.settings.sortOrder - b.settings.sortOrder
        || compareHierarchyPaths(a.hierarchyPath, b.hierarchyPath)
        || compareCreationOrder(a.entity, b.entity);
}

function siblingIndexOf(world: World, parent: Entity, child: Entity): number {
    const children = childEntitiesOf(world, parent);
    const index = children.indexOf(child);
    return index === NOT_LISTED ? children.length : index;
}

export class UiRootOrder {
    private readonly _roots: UiRootEntry[] = [];
    private readonly _visited = new Set<Entity>();
    private readonly _sceneRoots = new Set<Entity>();
    private readonly _sceneRootRanks = new Map<Entity, number>();
    private readonly _ancestorsEnabled = new UiAncestorEnabledWatch();

    public get roots(): readonly UiRootEntry[] {
        return this._roots;
    }

    public ancestorEnabledChanged(world: World): boolean {
        return this._ancestorsEnabled.changed(world);
    }

    public clear(): void {
        this._roots.length = 0;
        this._ancestorsEnabled.clear();
    }

    public add(slot: number, entity: Entity): void {
        this._roots.push(new UiRootEntry(slot, entity));
    }

    public sort(world: World): void {
        this._sceneRoots.clear();
        for (const root of this._roots) {
            this.walkAncestors(world, root);
            this._sceneRoots.add(root.sceneRoot);
        }
        this.dropRootsUnderDisabledAncestors();
        this.rankSceneRoots(world);
        for (const root of this._roots) {
            root.hierarchyPath.push(this._sceneRootRanks.get(root.sceneRoot)!);
            root.hierarchyPath.reverse();
        }
        this._roots.sort(compareRoots);
    }

    private walkAncestors(world: World, root: UiRootEntry): void {
        const visited = this._visited, path = root.hierarchyPath, settings = root.settings;
        visited.clear();
        settings.inheritFrom(world, root.entity);
        let inheriting = true;
        let entity = root.entity;
        visited.add(entity);
        for (let parent = parentEntityOf(world, entity); parent !== undefined && !visited.has(parent); parent = parentEntityOf(world, entity)) {
            inheriting = inheriting && !isUiNode(world, parent);
            if (inheriting) settings.inheritFrom(world, parent);
            if (!this._ancestorsEnabled.record(world, parent)) root.underDisabledAncestor = true;
            path.push(siblingIndexOf(world, parent, entity));
            visited.add(parent);
            entity = parent;
        }
        root.sceneRoot = entity;
    }

    private dropRootsUnderDisabledAncestors(): void {
        const roots = this._roots;
        let kept = 0;
        for (const root of roots) {
            if (!root.underDisabledAncestor) roots[kept++] = root;
        }
        roots.length = kept;
    }

    private rankSceneRoots(world: World): void {
        const ranks = this._sceneRootRanks;
        ranks.clear();
        const ordered = orderedSceneRoots(world, [...this._sceneRoots].sort(compareCreationOrder));
        for (let rank = 0; rank < ordered.length; rank++) ranks.set(ordered[rank], rank);
    }
}
