import {consoleCopyText, consoleLineCopyText, consoleRowLines} from "../../model/consoleCopyText";
import type {ConsoleRowLine} from "../../model/consoleCopyText";
import type {ConsoleRow} from "../../model/consoleLog";
import type {ConsoleViewState} from "../../model/consoleViewState";
import type {StackLine} from "../../model/sourceMaps";

export interface ConsoleListLine {
    readonly row: ConsoleRow;
    readonly line: ConsoleRowLine;
    readonly lineInRow: number;
    readonly expanded: boolean;
}

export type StackLinesOf = (stack: string) => readonly StackLine[];

const LINE_KEY_SEPARATOR = "#";

function expandedStackOf(row: ConsoleRow, view: ConsoleViewState): string | undefined {
    return row.stack !== undefined && view.isExpanded(row.key) ? row.stack : undefined;
}

export function consoleListLines(rows: readonly ConsoleRow[], view: ConsoleViewState, stackLinesOf: StackLinesOf): ConsoleListLine[] {
    const lines: ConsoleListLine[] = [];
    for (const row of rows) {
        const stack = expandedStackOf(row, view);
        const expanded = stack !== undefined;
        consoleRowLines(row, expanded ? stackLinesOf(stack) : undefined).forEach((line, lineInRow) => lines.push({row, line, lineInRow, expanded}));
    }
    return lines;
}

export function expandedStacks(rows: readonly ConsoleRow[], view: ConsoleViewState): Set<string> {
    const stacks = new Set<string>();
    for (const row of rows) {
        const stack = expandedStackOf(row, view);
        if (stack !== undefined) stacks.add(stack);
    }
    return stacks;
}

function lineKeyOf(line: ConsoleListLine): string {
    return `${line.row.key}${LINE_KEY_SEPARATOR}${line.lineInRow}`;
}

export function remappedLineIndices(previous: readonly ConsoleListLine[], next: readonly ConsoleListLine[], indices: readonly number[]): number[] {
    const nextIndexOf = new Map(next.map((line, index) => [lineKeyOf(line), index]));
    const remapped: number[] = [];
    for (const index of indices) {
        const line = previous[index];
        const found = line === undefined ? undefined : nextIndexOf.get(lineKeyOf(line));
        if (found !== undefined) remapped.push(found);
    }
    return remapped;
}

export function consoleListCopyText(lines: readonly ConsoleListLine[], selected: readonly number[]): string {
    const texts: string[] = [];
    for (const index of selected) {
        const shown = lines[index];
        if (shown !== undefined) texts.push(consoleLineCopyText(shown.row, shown.line));
    }
    return consoleCopyText(texts);
}
