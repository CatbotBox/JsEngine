import type {Component, Entity} from "@jsengine/engine/core";
import {UiFocusable, UiInteractable} from "@jsengine/engine/ui";
import {filledBox} from "../look/uiNodes";
import type {UiNodes} from "../look/uiNodes";
import type {ReaderMetrics} from "../look/readerMetrics";
import {BACK, FORWARD, NO_HEADING} from "../navigation/readerHistory";
import {PageLink} from "../shell/components";
import type {PageTexts, ReaderPage} from "../text/pageTexts";
import type {DocsPage, DocsPalette} from "../../generated/config";

const PREVIOUS = "Previous";
const NEXT = "Next";
const PLAIN_PAGE = "Read this page as a plain web page";
const PLAIN_PAGE_SUFFIX = ".html";
const PARENT_FOLDER = "../";
const NEIGHBOUR_PADDING_COLUMNS = 1;
const LEAST_COLUMNS_SIDE_BY_SIDE = 44;
const SIDES = 2;
const GAP_COLUMNS = 2;
const GAPS_BEFORE_END = 3;

export interface PageEndPlan {
    readonly nodes: UiNodes;
    readonly metrics: ReaderMetrics;
    readonly palette: Readonly<DocsPalette>;
    readonly texts: PageTexts;
}

export function addPageEnd({nodes, metrics, palette, texts}: PageEndPlan, article: Entity, {address}: ReaderPage, columns: number): void {
    const neighbours: readonly (readonly [string, DocsPage | undefined])[] = [[PREVIOUS, texts.neighbourOf(address, BACK)], [NEXT, texts.neighbourOf(address, FORWARD)]];
    const present = neighbours.filter((neighbour): neighbour is readonly [string, DocsPage] => neighbour[1] !== undefined);
    const end = nodes.name(nodes.column(article, columns, {paddingTop: metrics.blockGapRows * GAPS_BEFORE_END, gap: metrics.blockGapRows}), "page end");
    nodes.line(end, columns, palette.line);
    const areSideBySide = columns >= LEAST_COLUMNS_SIDE_BY_SIDE;
    const width = areSideBySide ? (columns - GAP_COLUMNS) / SIDES : columns;
    const parent = areSideBySide ? nodes.row(end, columns, {gap: GAP_COLUMNS, justify: "spaceBetween"}) : end;
    const inner = width - SIDES * NEIGHBOUR_PADDING_COLUMNS;
    for (const [label, page] of present) {
        const link: readonly Component[] = [
            Object.assign(filledBox(palette.raised, metrics.cornerRadius), {hoveredBackground: palette.hovered, pressedBackground: palette.line, focusedBackground: palette.line}),
            new UiInteractable(), new UiFocusable(), PageLink.to(page.address, NO_HEADING),
        ];
        const box = nodes.name(nodes.column(parent, width, {paddingLeft: NEIGHBOUR_PADDING_COLUMNS, paddingRight: NEIGHBOUR_PADDING_COLUMNS, paddingTop: metrics.codePaddingRows, paddingBottom: metrics.codePaddingRows}, link), "neighbour page");
        nodes.richText(box, [{text: label, foreground: palette.quiet}], inner, metrics.smallScale);
        nodes.richText(box, [{text: page.title, foreground: palette.link}], inner);
    }
    nodes.richText(end, [{text: PLAIN_PAGE, link: `${PARENT_FOLDER}${address}${PLAIN_PAGE_SUFFIX}`}], columns, metrics.smallScale);
}
