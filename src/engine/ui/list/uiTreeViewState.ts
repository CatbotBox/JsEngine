import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {TreeRow} from "../tree/treeRows";
import type {UiTreeKey} from "./uiTreeView";
import type {UiTreeSource} from "./uiTreeSources";

export const NO_TOGGLED_TREE_KEYS: ReadonlySet<UiTreeKey> = new Set();
export const NO_SEARCH_COLLAPSED_TREE_KEYS: ReadonlySet<UiTreeKey> = new Set();
export const NO_TREE_ROWS: readonly TreeRow<UiTreeKey>[] = [];
export const NO_TREE_ROW_INDICES: ReadonlyMap<UiTreeKey, number> = new Map();
export const NO_DRAGGED_TREE_KEYS: readonly UiTreeKey[] = [];
export const NO_MOVED_TREE_KEYS: readonly UiTreeKey[] = [];
export const UNBUILT_TREE_VERSION = -1;
export const NO_RENAME_TEXT = "";

function numberKeysOf(keys: ReadonlySet<UiTreeKey>): number[] {
    const numbers: number[] = [];
    for (const key of keys) if (typeof key === "number") numbers.push(key);
    return numbers;
}

function stringKeysOf(keys: ReadonlySet<UiTreeKey>): string[] {
    const strings: string[] = [];
    for (const key of keys) if (typeof key === "string") strings.push(key);
    return strings;
}

export class UiTreeViewState extends Component {
    public toggled: ReadonlySet<UiTreeKey> = NO_TOGGLED_TREE_KEYS;
    public searchCollapsed: ReadonlySet<UiTreeKey> = NO_SEARCH_COLLAPSED_TREE_KEYS;
    public rows: readonly TreeRow<UiTreeKey>[] = NO_TREE_ROWS;
    public rowOfKey: ReadonlyMap<UiTreeKey, number> = NO_TREE_ROW_INDICES;
    public builtSource: UiTreeSource | undefined = undefined;
    public builtVersion = UNBUILT_TREE_VERSION;
    public builtSearch = "";
    public builtToggled: ReadonlySet<UiTreeKey> = NO_TOGGLED_TREE_KEYS;
    public builtSearchCollapsed: ReadonlySet<UiTreeKey> = NO_SEARCH_COLLAPSED_TREE_KEYS;
    public builtStartCollapsed = false;
    public revealKey: UiTreeKey | undefined = undefined;
    public draggedKeys: readonly UiTreeKey[] = NO_DRAGGED_TREE_KEYS;
    public movedKeys: readonly UiTreeKey[] = NO_MOVED_TREE_KEYS;
    public renameField: Entity = NULL_ENTITY;
    public renamedKey: UiTreeKey | undefined = undefined;
    public renameText = NO_RENAME_TEXT;

    public setSearchResultsExpanded(keys: readonly UiTreeKey[], expanded: boolean): void {
        let collapsed: Set<UiTreeKey> | undefined;
        for (const key of keys) {
            if (this.searchCollapsed.has(key) !== expanded) continue;
            collapsed ??= new Set(this.searchCollapsed);
            if (expanded) collapsed.delete(key);
            else collapsed.add(key);
        }
        if (collapsed !== undefined) this.searchCollapsed = collapsed;
    }

    public get toggledNumberKeys(): readonly number[] {
        return numberKeysOf(this.toggled);
    }

    public set toggledNumberKeys(keys: readonly number[]) {
        this.toggled = new Set<UiTreeKey>([...keys, ...stringKeysOf(this.toggled)]);
    }

    public get toggledStringKeys(): readonly string[] {
        return stringKeysOf(this.toggled);
    }

    public set toggledStringKeys(keys: readonly string[]) {
        this.toggled = new Set<UiTreeKey>([...numberKeysOf(this.toggled), ...keys]);
    }
}
