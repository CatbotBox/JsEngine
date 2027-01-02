import {CodeMarkKind} from "../../../engine/ui/codeArea/uiCodeArea";
import type {CodeMark} from "../../../engine/ui/codeArea/uiCodeArea";
import type {CodeProblem} from "./codePlaces";

const LINE_BREAK = "\n";

export function codeMarksOf(problems: readonly CodeProblem[], path: string): CodeMark[] {
    return problems.filter(problem => problem.path === path).map(({line, column, message}) => ({line, column, message, kind: CodeMarkKind.Error}));
}

export function marksAfterEdits(marks: readonly CodeMark[], reportedText: string, text: string): readonly CodeMark[] {
    if (marks.length === 0 || reportedText === text) return marks;
    const before = reportedText.split(LINE_BREAK), after = text.split(LINE_BREAK), shorter = Math.min(before.length, after.length);
    let sameAbove = 0, sameBelow = 0;
    while (sameAbove < shorter && before[sameAbove] === after[sameAbove]) sameAbove++;
    while (sameBelow < shorter - sameAbove && before[before.length - 1 - sameBelow] === after[after.length - 1 - sameBelow]) sameBelow++;
    const added = after.length - before.length, firstSameBelow = before.length - sameBelow;
    return marks.flatMap(mark => {
        if (mark.line < sameAbove) return [mark];
        if (mark.line >= firstSameBelow) return [{...mark, line: mark.line + added}];
        return mark.line < after.length - sameBelow ? [mark] : [];
    });
}
