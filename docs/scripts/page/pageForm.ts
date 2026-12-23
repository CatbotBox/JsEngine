import type {MarkdownBlock} from "@jsengine/engine/markdown";
import type {ReaderMetrics} from "../look/readerMetrics";
import type {ShellLayout, TextArea} from "../shell/shellLayout";
import {codeAreaOf} from "./codeArea";

export type PageForm = "page" | "strip" | "box";

const LEAST_SIDE_COLUMNS = 13;
const LEAST_ROWS_WITH_STRIP = 22;

export function widestAreaOf({text, opening}: Pick<ShellLayout, "text" | "opening">, blocks: readonly MarkdownBlock[], metrics: ReaderMetrics): TextArea {
    const needsOpening = blocks.some(block => block.kind === "code" && codeAreaOf({text, opening}, block.text, metrics) === opening);
    return needsOpening ? opening : text;
}

export function pageFormOf({page}: Pick<ShellLayout, "page">, {left, columns}: TextArea): PageForm {
    if (Math.min(left, page.width - left - columns) >= LEAST_SIDE_COLUMNS) return "page";
    return page.height >= LEAST_ROWS_WITH_STRIP ? "strip" : "box";
}
