import {UiList} from "../list/uiList";
import {SINGLE_LIST_COLUMN} from "../list/uiListColumns";
import {UiNodeComponent} from "../node/uiNodeComponent";

export const DEFAULT_GRID_CELL_WIDTH_UNITS = 12;

export class UiGrid extends UiNodeComponent {
    static override readonly requires = [UiList];

    public cellWidth = DEFAULT_GRID_CELL_WIDTH_UNITS;
}

export function gridCellWidthOf(grid: Readonly<Pick<UiGrid, "cellWidth">>): number {
    return Number.isFinite(grid.cellWidth) && grid.cellWidth > 0 ? grid.cellWidth : DEFAULT_GRID_CELL_WIDTH_UNITS;
}

export function gridColumnsFor(contentWidth: number, cellWidth: number): number {
    return Math.max(SINGLE_LIST_COLUMN, Math.floor(contentWidth / cellWidth));
}
