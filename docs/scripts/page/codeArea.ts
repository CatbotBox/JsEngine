import type {ReaderMetrics} from "../look/readerMetrics";
import type {TextArea} from "../shell/shellLayout";

export interface CodeRoom {
    readonly text: TextArea;
    readonly opening: TextArea;
}

const LINE_BREAK = "\n";
const SIDES = 2;

export function codeAreaOf({text, opening}: CodeRoom, code: string, {codePaddingColumns, edgeColumns}: ReaderMetrics): TextArea {
    const longest = Math.max(...code.split(LINE_BREAK).map(({length}) => length));
    return longest > text.columns - SIDES * (codePaddingColumns + edgeColumns) && opening.columns > text.columns ? opening : text;
}
