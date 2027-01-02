import {matchAfter, matchBefore, searchMatches} from "@jsengine/engine/ui/codeArea";
import type {CodeRange} from "@jsengine/engine/ui/codeArea";
import type {CodeFindActionName} from "./codeComponents";
import type {EditorAppCode} from "./editorAppCode";

const LINE_BREAK = "\n";
const NOTHING_SEARCHED = "";

function isSelected({selectionStart, selectionEnd}: {readonly selectionStart: number; readonly selectionEnd: number}, match: CodeRange): boolean {
    return match.start === selectionStart && match.end === selectionEnd;
}

export function openFinding(code: EditorAppCode): void {
    const selected = code.active?.editing.selectedText ?? NOTHING_SEARCHED;
    if (selected !== NOTHING_SEARCHED && !selected.includes(LINE_BREAK)) code.search = {...code.search, text: selected};
    code.finding = true;
    code.focusing = "find";
}

export function findFromCaret(code: EditorAppCode): void {
    const editing = code.active?.editing, found = editing === undefined ? undefined : matchAfter(searchMatches(editing.text, code.search), editing.selectionStart);
    if (found !== undefined) editing?.select(found);
}

export function foundText({active, search}: EditorAppCode): string {
    if (active === undefined || search.text === NOTHING_SEARCHED) return NOTHING_SEARCHED;
    const matches = searchMatches(active.editing.text, search), shown = matches.findIndex(match => isSelected(active.editing, match));
    if (matches.length === 0) return "Not found";
    return shown < 0 ? `${matches.length} found` : `${shown + 1} of ${matches.length}`;
}

export function runFindAction(code: EditorAppCode, action: CodeFindActionName, replacement: string, canWrite: boolean): void {
    const editing = code.active?.editing;
    if (action === "close") {
        code.finding = false;
        code.focusing = "text";
        return;
    }
    if (editing === undefined) return;
    const matches = searchMatches(editing.text, code.search);
    if (action === "previous" || action === "next") {
        const found = action === "next" ? matchAfter(matches, editing.selectionEnd) : matchBefore(matches, editing.selectionStart);
        if (found !== undefined) editing.select(found);
        return;
    }
    if (!canWrite) return;
    if (action === "replaceAll") {
        editing.replaceRanges(matches, replacement);
        return;
    }
    const current = matches.find(match => isSelected(editing, match));
    if (current !== undefined) editing.replaceRanges([current], replacement);
    const next = matchAfter(searchMatches(editing.text, code.search), editing.selectionEnd);
    if (next !== undefined) editing.select(next);
}
