import type {Entity} from "@jsengine/engine/core";
import {buttonColumnsOf} from "../look/textWidth";
import type {FontWidths} from "../look/textWidth";
import type {UiNodes} from "../look/uiNodes";
import {ReaderAction, ReaderButton} from "../shell/components";
import type {TextArea} from "../shell/shellLayout";
import type {DocsPalette} from "../../generated/resources";

const TITLE = "This page could not be loaded";
const TRY_AGAIN = "Try again";
const TITLE_LEVEL_INDEX = 1;

export interface PageProblemPlan {
    readonly nodes: UiNodes;
    readonly widths: FontWidths;
    readonly palette: Readonly<DocsPalette>;
    readonly text: TextArea;
}

export function addPageProblem({nodes, widths, palette, text: {left, columns}}: PageProblemPlan, article: Entity, problem: string): void {
    const {metrics} = nodes, column = nodes.column(article, left + columns, {paddingLeft: left, gap: metrics.blockGapRows});
    nodes.richText(column, [{text: TITLE, font: "heading", foreground: palette.strong}], columns, metrics.headingScales[TITLE_LEVEL_INDEX]);
    nodes.richText(column, [{text: problem, foreground: palette.quiet}], columns);
    nodes.button(column, TRY_AGAIN, {columns: buttonColumnsOf(widths, metrics, TRY_AGAIN), rows: metrics.buttonRows}, [ReaderButton.of(ReaderAction.TryAgain)]);
}
