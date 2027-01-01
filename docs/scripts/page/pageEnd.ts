import type {Component, Entity} from "@jsengine/engine/core";
import {UiFocusable, UiInteractable} from "@jsengine/engine/ui";
import {buttonColumnsOf} from "../look/textWidth";
import type {FontWidths} from "../look/textWidth";
import {filledBox} from "../look/uiNodes";
import type {UiNodes} from "../look/uiNodes";
import {BACK, FORWARD, NO_HEADING} from "../navigation/readerHistory";
import {PageLink, ReaderAction, ReaderButton} from "../shell/components";
import type {TextArea} from "../shell/shellLayout";
import type {PageTexts, ReaderPage} from "../text/pageTexts";
import type {DocsPage, DocsPalette} from "../../generated/resources";

const PLAIN_PAGE = "Read as plain page";
const PREVIOUS = "Previous";
const NEXT = "Next";
const NEIGHBOUR_PADDING_COLUMNS = 1.6;
const LEAST_COLUMNS_SIDE_BY_SIDE = 44;
const SIDES = 2;
const GAP_COLUMNS = 2;
const GAPS_BEFORE_END = 3;

export interface PageEndPlan {
    readonly nodes: UiNodes;
    readonly widths: FontWidths;
    readonly palette: Readonly<DocsPalette>;
    readonly texts: PageTexts;
    readonly text: TextArea;
    readonly hasPlainPages: boolean;
}

export function addPageEnd({nodes, widths, palette, texts, text: {left, columns}, hasPlainPages}: PageEndPlan, article: Entity, {address}: ReaderPage): void {
    const {metrics} = nodes;
    const neighbours: readonly (readonly [string, DocsPage | undefined])[] = [[PREVIOUS, texts.neighbourOf(address, BACK)], [NEXT, texts.neighbourOf(address, FORWARD)]];
    const present = neighbours.filter((neighbour): neighbour is readonly [string, DocsPage] => neighbour[1] !== undefined);
    const end = nodes.name(nodes.column(article, left + columns, {paddingLeft: left, paddingTop: metrics.blockGapRows * GAPS_BEFORE_END, gap: metrics.blockGapRows}), "page end");
    const areSideBySide = columns >= LEAST_COLUMNS_SIDE_BY_SIDE;
    const width = areSideBySide ? (columns - GAP_COLUMNS) / SIDES : columns;
    const parent = areSideBySide ? nodes.row(end, columns, {gap: GAP_COLUMNS, justify: "spaceBetween"}) : end;
    const inner = width - SIDES * NEIGHBOUR_PADDING_COLUMNS;
    for (const [label, page] of present) {
        const link: readonly Component[] = [
            Object.assign(filledBox(palette.raised, metrics.cornerRadius), {hoveredBackground: palette.hovered, pressedBackground: palette.hovered, focusedBackground: palette.hovered}),
            new UiInteractable(), new UiFocusable(), PageLink.to(page.address, NO_HEADING),
        ];
        const box = nodes.name(nodes.column(parent, width, {paddingLeft: NEIGHBOUR_PADDING_COLUMNS, paddingRight: NEIGHBOUR_PADDING_COLUMNS, paddingTop: metrics.codePaddingRows, paddingBottom: metrics.codePaddingRows}, link), "neighbour page");
        nodes.richText(box, [{text: label, foreground: palette.quiet}], inner, metrics.smallScale);
        nodes.richText(box, [{text: page.title, foreground: palette.link}], inner);
    }
    if (hasPlainPages) nodes.button(end, PLAIN_PAGE, {columns: buttonColumnsOf(widths, metrics, PLAIN_PAGE), rows: metrics.buttonRows}, [ReaderButton.of(ReaderAction.OpenPlainPage)]);
}
