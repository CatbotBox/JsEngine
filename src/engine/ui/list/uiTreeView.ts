import {UiList} from "./uiList";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiTreeViewState} from "./uiTreeViewState";

export type UiTreeKey = number | string;

export const DEFAULT_TREE_INDENT_COLUMNS = 2;
export const TREE_DISCLOSURE_COLUMNS = 2;

const EMPTY_SEARCH_LENGTH = 0;

export class UiTreeView extends UiNodeComponent {
    static override readonly requires = [UiList, UiTreeViewState];

    public indentColumns = DEFAULT_TREE_INDENT_COLUMNS;
    public startCollapsed = false;
    public search = "";
    public renamable = false;
}

export function treeIndentColumnsOf(view: Readonly<Pick<UiTreeView, "indentColumns">>): number {
    return Number.isFinite(view.indentColumns) ? Math.max(0, view.indentColumns) : DEFAULT_TREE_INDENT_COLUMNS;
}

export function treeLeadingColumns(view: Readonly<Pick<UiTreeView, "indentColumns">>, depth: number, disclosureColumns: number = TREE_DISCLOSURE_COLUMNS): number {
    return depth * treeIndentColumnsOf(view) + disclosureColumns;
}

export function isTreeSearching(view: Readonly<Pick<UiTreeView, "search">>): boolean {
    return view.search.trim().length > EMPTY_SEARCH_LENGTH;
}
