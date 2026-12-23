import type {Entity, World} from "@jsengine/engine/core";
import {Parent} from "@jsengine/engine/translation";
import {UiLayout, UiRect, UiSize} from "@jsengine/engine/ui";
import type {UiDirection} from "@jsengine/engine/ui";
import {widgetOf} from "./inspectorDrawer";

const LIST_WIDTH_BESIDE_DETAILS = 32;
const MIN_DETAILS_WIDTH = 24;
const EQUAL_SHARE = 1;
const DETAILS_MARGIN_BELOW_LIST = 1;
const NO_MARGIN = 0;

export function layDataAssetsOut(world: World, list: Entity, details: Entity): void {
    const body = widgetOf(world, list, Parent)?.entity, listSize = widgetOf(world, list, UiSize), detailsLayout = widgetOf(world, details, UiLayout);
    if (body === undefined || listSize === undefined || detailsLayout === undefined) return;
    const width = widgetOf(world, body, UiRect)?.width ?? 0, layout = widgetOf(world, body, UiLayout);
    if (width === 0 || layout === undefined) return;
    const beside = width >= LIST_WIDTH_BESIDE_DETAILS + layout.gap + MIN_DETAILS_WIDTH;
    const direction: UiDirection = beside ? "row" : "column";
    if (layout.direction === direction) return;
    layout.direction = direction;
    listSize.widthMode = beside ? "fixed" : "fill";
    listSize.width = beside ? LIST_WIDTH_BESIDE_DETAILS : EQUAL_SHARE;
    detailsLayout.paddingLeft = beside ? NO_MARGIN : DETAILS_MARGIN_BELOW_LIST;
}
