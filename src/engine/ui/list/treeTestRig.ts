import type {Entity, World} from "../../core";
import {shownListRow} from "../../testing/uiTestRig";
import {treeRowIndexOf} from "./uiTreeNodes";
import type {UiTreeSource} from "./uiTreeSources";
import type {UiTreeKey} from "./uiTreeView";

export type TreeChildren = ReadonlyMap<UiTreeKey, readonly UiTreeKey[]>;

export const PLANETS: TreeChildren = new Map<UiTreeKey, readonly UiTreeKey[]>([
    ["sun", ["mercury", "earth", "mars"]],
    ["earth", ["moon"]],
    ["mars", ["phobos", "deimos"]],
]);
export const PLANET_ROOTS: readonly UiTreeKey[] = ["sun", "comet"];

export class MapTreeSource implements UiTreeSource {
    public version = 0;

    public constructor(private readonly _view: () => Entity, public roots: readonly UiTreeKey[] = PLANET_ROOTS, public children: TreeChildren = PLANETS) {
    }

    public sourcesTreeOf(view: Entity): boolean {
        return view === this._view();
    }

    public versionOf(): number {
        return this.version;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return this.roots;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return this.children.get(key) ?? [];
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return String(key);
    }
}

export function shownTreeRow(world: World, view: Entity, key: UiTreeKey): Entity {
    return shownListRow(world, view, treeRowIndexOf(world, view, key));
}
