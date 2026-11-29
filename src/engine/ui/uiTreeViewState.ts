import {Component, NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import type {TreeRow} from "./tree/treeRows";
import type {UiTreeKey} from "./uiTreeView";
import type {UiTreeSource} from "./uiTreeSources";

export const NO_TOGGLED_TREE_KEYS: ReadonlySet<UiTreeKey> = new Set();
export const NO_TREE_ROWS: readonly TreeRow<UiTreeKey>[] = [];
export const NO_TREE_ROW_INDICES: ReadonlyMap<UiTreeKey, number> = new Map();
export const NO_DRAGGED_TREE_KEYS: readonly UiTreeKey[] = [];
export const NO_MOVED_TREE_KEYS: readonly UiTreeKey[] = [];
export const UNBUILT_TREE_VERSION = -1;
export const NO_RENAME_TEXT = "";

export class UiTreeViewState extends Component {
    public toggled: ReadonlySet<UiTreeKey> = NO_TOGGLED_TREE_KEYS;
    public rows: readonly TreeRow<UiTreeKey>[] = NO_TREE_ROWS;
    public rowOfKey: ReadonlyMap<UiTreeKey, number> = NO_TREE_ROW_INDICES;
    public builtSource: UiTreeSource | undefined = undefined;
    public builtVersion = UNBUILT_TREE_VERSION;
    public builtSearch = "";
    public builtToggled: ReadonlySet<UiTreeKey> = NO_TOGGLED_TREE_KEYS;
    public builtStartCollapsed = false;
    public revealKey: UiTreeKey | undefined = undefined;
    public draggedKeys: readonly UiTreeKey[] = NO_DRAGGED_TREE_KEYS;
    public movedKeys: readonly UiTreeKey[] = NO_MOVED_TREE_KEYS;
    public renameField: Entity = NULL_ENTITY;
    public renamedKey: UiTreeKey | undefined = undefined;
    public renameText = NO_RENAME_TEXT;
}
