import type {Entity, EntityManager} from "../../core";
import {borderInsetOf} from "../layout/flexStyle";
import {clampScrollOffset, maxScrollOffset, NO_SCROLLBAR_UNITS, revealScrollDelta, SCROLLBAR_THICKNESS_UNITS} from "../layout/scrollbarGeometry";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";

const BORDERED_SIDES = 2;
const NOT_LAID_OUT = 0;
const NO_PADDING = 0;

function horizontalBarOf(scroll: Readonly<UiScroll> | undefined): number {
    return scroll !== undefined && scroll.horizontalTrackLength > NO_SCROLLBAR_UNITS ? SCROLLBAR_THICKNESS_UNITS : NO_SCROLLBAR_UNITS;
}

function verticalBarOf(scroll: Readonly<UiScroll> | undefined): number {
    return scroll !== undefined && scroll.verticalTrackLength > NO_SCROLLBAR_UNITS ? SCROLLBAR_THICKNESS_UNITS : NO_SCROLLBAR_UNITS;
}

export function listViewportWidth(rect: Readonly<UiRect>, box: Readonly<UiBox> | undefined, layout: Readonly<UiLayout> | undefined, scroll: Readonly<UiScroll> | undefined): number {
    const insets = BORDERED_SIDES * borderInsetOf(box);
    const padding = layout === undefined ? NO_PADDING : layout.paddingLeft + layout.paddingRight;
    return Math.max(NOT_LAID_OUT, rect.width - insets - padding - verticalBarOf(scroll));
}

export function listViewportHeight(rect: Readonly<UiRect>, box: Readonly<UiBox> | undefined, layout: Readonly<UiLayout> | undefined, scroll: Readonly<UiScroll> | undefined): number {
    const insets = BORDERED_SIDES * borderInsetOf(box);
    const padding = layout === undefined ? NO_PADDING : layout.paddingTop + layout.paddingBottom;
    return Math.max(NOT_LAID_OUT, rect.height - insets - padding - horizontalBarOf(scroll));
}

export function listShownHeight(rect: Readonly<UiRect>, box: Readonly<UiBox> | undefined, layout: Readonly<UiLayout> | undefined, scroll: Readonly<UiScroll> | undefined): number {
    return Math.min(listViewportHeight(rect, box, layout, scroll), Math.max(NOT_LAID_OUT, rect.clipBottom - rect.clipTop));
}

export function listViewportHeightOf(entityManager: EntityManager, list: Entity): number {
    const rect = entityManager.getComponent<UiRect>(list, UiRect);
    if (rect === undefined) return NOT_LAID_OUT;
    const box = entityManager.getComponent<UiBox>(list, UiBox);
    const layout = entityManager.getComponent<UiLayout>(list, UiLayout);
    return listViewportHeight(rect, box, layout, entityManager.getComponent<UiScroll>(list, UiScroll));
}

export function revealedRowScroll(scrollY: number, line: number, rowHeight: number, lineCount: number, viewportHeight: number): number {
    const top = line * rowHeight;
    if (viewportHeight <= NOT_LAID_OUT) return top;
    const revealed = scrollY + revealScrollDelta(top, top + rowHeight, scrollY, scrollY + viewportHeight);
    return clampScrollOffset(revealed, maxScrollOffset(lineCount * rowHeight, viewportHeight));
}
