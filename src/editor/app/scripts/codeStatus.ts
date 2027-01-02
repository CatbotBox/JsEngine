import type {CodeDocument} from "../../model/code/codeDocument";

export const CODE_CHANGED_ON_DISK_TEXT = "Changed on disk since you opened it; saving asks which version to keep";

const LINE_FEED = 0x0a;
const STATUS_SEPARATOR = "   ";

export function codeStatusOf({changedOnDisk, editing, marks}: CodeDocument): string {
    const {codePoints, caret} = editing;
    let line = 1, lineStart = 0;
    for (let at = 0; at < caret; at++) if (codePoints[at] === LINE_FEED) {
        line++;
        lineStart = at + 1;
    }
    const parts = [`Line ${line}, Column ${caret - lineStart + 1}`];
    if (marks.length > 0) parts.push(marks.length === 1 ? "1 error" : `${marks.length} errors`);
    const atCaret = marks.find(mark => mark.line === line - 1);
    if (atCaret !== undefined) parts.push(atCaret.message);
    if (changedOnDisk) parts.push(CODE_CHANGED_ON_DISK_TEXT);
    return parts.join(STATUS_SEPARATOR);
}
