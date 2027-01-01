import type {World} from "@jsengine/engine/core";
import type {AugmentChoiceBanner} from "../../../generated/resources";
import {arrangedLayout, Arrangement} from "../look/panelLayout";
import type {ArrangedLayout} from "../look/panelLayout";
import {drawsInCells} from "../look/uiSpace";
import type {UiSpace} from "../look/uiSpace";

export interface AugmentCardsLayout extends ArrangedLayout {
    readonly cardColumns: number;
    readonly headArrangement: Arrangement;
}

function fitOf(needed: UiSpace, space: UiSpace): number {
    return Math.min(space.columns / needed.columns, space.rows / needed.rows);
}

export function augmentCardsLayout(world: World, banner: AugmentChoiceBanner, space: UiSpace, screenWidthPx: number): AugmentCardsLayout {
    const arranged = arrangedLayout(world, banner.layout, space), narrow = banner.narrowRow;
    if (arranged.arrangement === Arrangement.Row) return {...arranged, cardColumns: banner.rowCardColumns, headArrangement: Arrangement.Row};
    const narrowRowFits = drawsInCells(world)
        ? space.columns >= narrow.columns
        : screenWidthPx >= narrow.minScreenWidthPx && fitOf(narrow, space) >= fitOf(arranged, space);
    if (!narrowRowFits) return {...arranged, cardColumns: banner.stackCardColumns, headArrangement: Arrangement.Row};
    return {arrangement: Arrangement.Row, columns: narrow.columns, rows: narrow.rows, cardColumns: narrow.cardColumns, headArrangement: Arrangement.Stack};
}
