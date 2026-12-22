import {System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core/system";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiList} from "../list/uiList";
import {UiListState} from "../list/uiListState";
import {UiListSystem} from "../list/uiListSystem";
import {listViewportWidth} from "../list/uiListViewport";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {gridCellWidthOf, gridColumnsFor, UiGrid} from "./uiGrid";

const GRID_COMPONENTS = {
    read: {grid: UiGrid, rect: UiRect},
    optional: {box: UiBox, layout: UiLayout, scroll: UiScroll},
    write: {state: UiListState},
};

export class UiGridSystem extends System {
    private readonly _grids = this.createEntityQuery([UiGrid, UiList, UiListState, UiRect]);

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._grids);
    }

    onUpdate() {
        this._grids.stream(GRID_COMPONENTS).consume(({grid, rect, box, layout, scroll, state}) => {
            const cellWidth = gridCellWidthOf(grid);
            const columns = gridColumnsFor(listViewportWidth(rect, box, layout, scroll), cellWidth);
            if (state.columns === columns && state.columnWidth === cellWidth) return Unchanged;
            state.columns = columns;
            state.columnWidth = cellWidth;
            return undefined;
        });
    }
}

export const UI_GRID_SYSTEMS: readonly SystemCtor<System>[] = [UiGridSystem];
