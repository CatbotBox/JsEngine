import {NO_PICKER_CHOICE, pickerItem, UI_PICKER_ITEM_LISTINGS} from "@jsengine/engine/ui";
import type {UiPicker, UiPickerItem} from "@jsengine/engine/ui";
import {collapsedPaletteTree, paletteBrowseRows, paletteSearchGroupOf, paletteTreeOf, parentPalettePath, shownPalettePath, TOP_OF_PALETTE} from "../../model/blueprints";
import type {BlueprintPaletteEntry, BlueprintPaletteGroup, BlueprintPaletteRow, BlueprintPinTarget} from "../../model/blueprints";

const NO_ROWS: readonly BlueprintPaletteRow[] = [];
const EMPTY_TREE: BlueprintPaletteGroup = {kind: "group", label: "", children: []};
const NOT_FOUND = -1;

function samePath(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((label, index) => label === b[index]);
}

function browsedItem(row: BlueprintPaletteRow): UiPickerItem {
    return Object.assign(pickerItem(row.text), {listing: UI_PICKER_ITEM_LISTINGS.browsing, keepsOpen: row.kind !== "leaf"});
}

function searchedItem(entry: BlueprintPaletteEntry): UiPickerItem {
    return Object.assign(pickerItem(entry.title, paletteSearchGroupOf(entry)), {listing: UI_PICKER_ITEM_LISTINGS.searching});
}

export class BlueprintPaletteBrowser {
    private root = EMPTY_TREE;
    private path: readonly string[] = TOP_OF_PALETTE;
    private searched: readonly BlueprintPaletteRow[] = NO_ROWS;
    private searchedItems: readonly UiPickerItem[] = [];
    private rows: readonly BlueprintPaletteRow[] = NO_ROWS;

    public start(entries: readonly BlueprintPaletteEntry[], targetOrUndefined: BlueprintPinTarget | undefined, picker: UiPicker): void {
        const tree = paletteTreeOf(entries);
        this.root = targetOrUndefined === undefined ? tree : collapsedPaletteTree(tree);
        this.searched = entries.map((entry): BlueprintPaletteRow => ({kind: "leaf", text: entry.title, entry}));
        this.searchedItems = entries.map(searchedItem);
        this.show(TOP_OF_PALETTE, picker);
        picker.highlighted = NO_PICKER_CHOICE;
    }

    public stop(): void {
        this.root = EMPTY_TREE;
        this.path = TOP_OF_PALETTE;
        this.searched = this.rows = NO_ROWS;
        this.searchedItems = [];
    }

    public rowAt(index: number): BlueprintPaletteRow | undefined {
        return this.rows[index];
    }

    public open(row: BlueprintPaletteRow, picker: UiPicker): void {
        if (row.kind === "leaf") return;
        const leaving = this.path;
        const browsed = this.show(row.path, picker);
        const highlighted = row.kind === "back" ? browsed.findIndex(each => each.kind === "group" && samePath(each.path, leaving)) : browsed.findIndex(each => each.kind !== "back");
        picker.highlighted = highlighted === NOT_FOUND ? NO_PICKER_CHOICE : highlighted;
    }

    public up(picker: UiPicker): boolean {
        if (samePath(this.path, TOP_OF_PALETTE)) return false;
        this.open({kind: "back", text: "", path: parentPalettePath(this.path)}, picker);
        return true;
    }

    private show(path: readonly string[], picker: UiPicker): readonly BlueprintPaletteRow[] {
        this.path = shownPalettePath(this.root, path);
        const browsed = paletteBrowseRows(this.root, this.path);
        this.rows = [...browsed, ...this.searched];
        picker.items = [...browsed.map(browsedItem), ...this.searchedItems];
        return browsed;
    }
}
