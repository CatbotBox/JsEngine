import {TextColor} from "@jsengine/engine/rendering";
import type {UiText} from "@jsengine/engine/ui";
import type {EditorConsoleLevel} from "../../editorProtocol";
import {consoleRepeatText} from "../../model/consoleCopyText";
import {consoleTimeText} from "../../model/consoleLog";
import {COLLAPSED_STACK_MARKER, EXPANDED_STACK_MARKER} from "../../model/consoleViewState";
import type {ConsoleListLine} from "./consoleLines";

export type ConsoleRowPart = "marker" | "time" | "text" | "count";

interface ConsoleRowPartLook {
    text(line: ConsoleListLine): string;
    color(line: ConsoleListLine): TextColor;
}

const LEVEL_COLORS: Readonly<Record<EditorConsoleLevel, TextColor>> = {
    log: TextColor.DEFAULT,
    info: TextColor.BRIGHT_CYAN,
    warn: TextColor.YELLOW,
    error: TextColor.BRIGHT_RED,
    debug: TextColor.BRIGHT_BLACK,
};
const MUTED = TextColor.BRIGHT_BLACK;
const NO_TEXT = "";

function isHead(line: ConsoleListLine): boolean {
    return line.line.kind === "head";
}

function markerText(line: ConsoleListLine): string {
    if (!isHead(line) || line.row.stack === undefined) return NO_TEXT;
    return line.expanded ? EXPANDED_STACK_MARKER : COLLAPSED_STACK_MARKER;
}

const PART_LOOKS: ReadonlyMap<string, ConsoleRowPartLook> = new Map<ConsoleRowPart, ConsoleRowPartLook>([
    ["marker", {text: markerText, color: line => consoleLevelColor(line.row.level)}],
    ["time", {text: line => isHead(line) ? consoleTimeText(line.row.timeMs) : NO_TEXT, color: () => MUTED}],
    ["text", {text: line => line.line.text, color: line => line.line.kind === "stack" ? MUTED : consoleLevelColor(line.row.level)}],
    ["count", {text: line => isHead(line) ? consoleRepeatText(line.row.count) : NO_TEXT, color: () => MUTED}],
]);

export function consoleLevelColor(level: EditorConsoleLevel): TextColor {
    return LEVEL_COLORS[level];
}

function partLookNamed(part: string): ConsoleRowPartLook {
    const look = PART_LOOKS.get(part);
    if (look === undefined) throw new Error(`EditorAppConsoleRowPart names "${part}", which is not one of the console row parts ${[...PART_LOOKS.keys()].join(", ")}`);
    return look;
}

export function showConsoleLinePart(text: UiText, part: string, lineOrNone: ConsoleListLine | undefined): boolean {
    const look = partLookNamed(part);
    const shown = lineOrNone === undefined ? NO_TEXT : look.text(lineOrNone);
    const foreground = lineOrNone === undefined ? TextColor.DEFAULT : look.color(lineOrNone);
    if (text.text === shown && text.foreground === foreground) return false;
    text.text = shown;
    text.foreground = foreground;
    return true;
}
