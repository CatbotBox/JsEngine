import type {Entity, World} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {fitBetweenCoveredEdges, modalThemeOf, UI_BORDER_INSET_UNITS, UI_LOOKS, UiLayout, uiLookOf, UiModal, UiOffset} from "@jsengine/engine/ui";
import {BoardSide, ShopBoard} from "./components";

const NO_GAP = 0;
const BOARD_FRAME_ROWS = 0.5;
const TIGHTEST_PADDING_Y = BOARD_FRAME_ROWS - UI_BORDER_INSET_UNITS;

export function fitSummaryBetweenCoveredEdges(world: World, popup: Entity, panel: Entity): void {
    const modal = world.entityManager.getComponent<UiModal>(popup, UiModal);
    if (modal === undefined || uiLookOf(world) !== UI_LOOKS.window) return;
    const theme = modalThemeOf(world), gap = modal.gap ?? theme.gap, paddingY = modal.paddingY ?? theme.paddingY;
    fitBetweenCoveredEdges(world, panel, {roomy: {gap, paddingY}, tightest: {gap: NO_GAP, paddingY: TIGHTEST_PADDING_Y}});
    keepBoardOnPanelEdges(world, panel);
}

function keepBoardOnPanelEdges(world: World, panel: Entity): void {
    const entities = world.entityManager, layout = entities.getComponent<UiLayout>(panel, UiLayout), parts = entities.getComponent<Children>(panel, Children);
    if (layout === undefined || parts === undefined) return;
    const edgeRows = UI_BORDER_INSET_UNITS + layout.paddingTop;
    for (const part of parts.children) {
        const side = entities.getComponent<ShopBoard>(part, ShopBoard)?.side, offset = entities.getComponent<UiOffset>(part, UiOffset);
        if (offset === undefined || (side !== BoardSide.Top && side !== BoardSide.Bottom)) continue;
        const y = side === BoardSide.Top ? -edgeRows : edgeRows;
        if (offset.y !== y) offset.y = y;
    }
}
