import type {Entity} from "@jsengine/engine/core";
import {UiFocusable, UiInteractable} from "@jsengine/engine/ui";
import {filledBox} from "../look/uiNodes";
import type {UiNodes} from "../look/uiNodes";
import type {ReaderMetrics} from "../look/readerMetrics";
import {ReaderAction, ReaderButton} from "../shell/components";
import type {DocsPalette} from "../../generated/config";

const TITLE = "This page could not be loaded";
const TRY_AGAIN = " Try again ";
const BUTTON_COLUMNS = 11;

export function addPageProblem(nodes: UiNodes, metrics: ReaderMetrics, palette: Readonly<DocsPalette>, article: Entity, problem: string, columns: number): void {
    const column = nodes.column(article, columns, {gap: metrics.blockGapRows});
    nodes.richText(column, [{text: TITLE, foreground: palette.strong}], columns, metrics.headingScales[1]);
    nodes.richText(column, [{text: problem, foreground: palette.quiet}], columns);
    nodes.plainText(column, TRY_AGAIN, BUTTON_COLUMNS, 1, [
        Object.assign(filledBox(palette.raised, metrics.cornerRadius), {hoveredBackground: palette.hovered, pressedBackground: palette.line, focusedBackground: palette.line}),
        new UiInteractable(), new UiFocusable(), Object.assign(new ReaderButton(), {action: ReaderAction.TryAgain}),
    ]);
}
