import {consoleTimeText} from "./consoleLog";
import type {ConsoleRow} from "./consoleLog";
import type {StackLine} from "./sourceMaps";

export type ConsoleRowLineKind = "head" | "message" | "stack";

export interface ConsoleRowLine {
    readonly kind: ConsoleRowLineKind;
    readonly text: string;
}

const LINE_BREAK = "\n";
const FIRST_MESSAGE_LINE = 0;
const SINGLE_OCCURRENCE = 1;
const NO_STACK_LINES: readonly StackLine[] = [];

export function consoleRowLines(row: ConsoleRow, shownStackLinesOrNone: readonly StackLine[] | undefined): ConsoleRowLine[] {
    const lines = row.text.split(LINE_BREAK).map((text, index): ConsoleRowLine => ({kind: index === FIRST_MESSAGE_LINE ? "head" : "message", text}));
    for (const line of shownStackLinesOrNone ?? NO_STACK_LINES) lines.push({kind: "stack", text: line.text});
    return lines;
}

export function consoleRepeatText(count: number): string {
    return count === SINGLE_OCCURRENCE ? "" : String(count);
}

export function consoleLineCopyText(row: ConsoleRow, line: ConsoleRowLine): string {
    if (line.kind !== "head") return line.text;
    const head = `${consoleTimeText(row.timeMs)} ${line.text}`;
    return row.count === SINGLE_OCCURRENCE ? head : `${head} (x${row.count})`;
}

export function consoleCopyText(lineTexts: readonly string[]): string {
    return lineTexts.join(LINE_BREAK);
}
