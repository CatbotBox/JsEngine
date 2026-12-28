import {NO_COVERED_SCREEN_EDGES, sameCoveredEdges} from "../../rendering/coveredScreenEdges";
import type {CoveredScreenEdges} from "../../rendering/coveredScreenEdges";
import {NO_SCREEN_INSETS} from "../layout/flexScreenInsets";
import type {FlexScreenInsets} from "../layout/flexScreenInsets";
import type {UiTreeIndex} from "./uiTreeIndex";

const WHOLE_SCREEN = 1;

export function safeWidthOf(covered: CoveredScreenEdges, screenWidth: number): number {
    return screenWidth * (WHOLE_SCREEN - covered.left - covered.right);
}

export function safeHeightOf(covered: CoveredScreenEdges, screenHeight: number): number {
    return screenHeight * (WHOLE_SCREEN - covered.top - covered.bottom);
}

export function rootScreenInsets(index: UiTreeIndex, slot: number, covered: CoveredScreenEdges, screenWidth: number, screenHeight: number): FlexScreenInsets {
    if (index.rootCoversWholeScreen[slot] || sameCoveredEdges(covered, NO_COVERED_SCREEN_EDGES)) return NO_SCREEN_INSETS;
    const width = screenWidth / index.rootScales[slot], height = screenHeight / index.rootScales[slot];
    return {left: covered.left * width, top: covered.top * height, right: covered.right * width, bottom: covered.bottom * height};
}
