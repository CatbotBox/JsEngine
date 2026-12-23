import type {Unchanged} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import type {UiText} from "@jsengine/engine/ui";
import type {EditorConsoleLevel} from "../../editorProtocol";
import {consoleRepeatText} from "../../model/consoleCopyText";
import {consoleTimeText} from "../../model/consoleLog";
import {COLLAPSED_STACK_MARKER, EXPANDED_STACK_MARKER} from "../../model/consoleViewState";
import type {ConsoleListLine} from "./consoleLines";
import type {EditorAppLook} from "./editorAppLook";
import {showRowText} from "./listRowSystem";

export type ConsoleRowPart = "marker" | "time" | "text" | "count";

interface ConsoleRowPartLook {
    text(line: ConsoleListLine): string;
    color(line: ConsoleListLine, look: EditorAppLook): TextColor;
}

const NO_TEXT = "";

function isHead(line: ConsoleListLine): boolean {
    return line.line.kind === "head";
}

function markerText(line: ConsoleListLine): string {
    if (!isHead(line) || line.row.stack === undefined) return NO_TEXT;
    return line.expanded ? EXPANDED_STACK_MARKER : COLLAPSED_STACK_MARKER;
}

const PART_LOOKS: ReadonlyMap<string, ConsoleRowPartLook> = new Map<ConsoleRowPart, ConsoleRowPartLook>([
    ["marker", {text: markerText, color: (line, look) => consoleLevelColor(look, line.row.level)}],
    ["time", {text: line => isHead(line) ? consoleTimeText(line.row.timeMs) : NO_TEXT, color: (_line, look) => look.note}],
    ["text", {text: line => line.line.text, color: (line, look) => line.line.kind === "stack" ? look.note : consoleLevelColor(look, line.row.level)}],
    ["count", {text: line => isHead(line) ? consoleRepeatText(line.row.count) : NO_TEXT, color: (_line, look) => look.note}],
]);

export function consoleLevelColor(look: EditorAppLook, level: EditorConsoleLevel): TextColor {
    return look.consoleLevels[level];
}

function partLookNamed(part: string): ConsoleRowPartLook {
    const look = PART_LOOKS.get(part);
    if (look === undefined) throw new Error(`EditorAppConsoleRowPart names "${part}", which is not one of the console row parts ${[...PART_LOOKS.keys()].join(", ")}`);
    return look;
}

export function showConsoleLinePart(text: UiText, part: string, lineOrNone: ConsoleListLine | undefined, look: EditorAppLook): typeof Unchanged | undefined {
    const partLook = partLookNamed(part);
    const shown = lineOrNone === undefined ? NO_TEXT : partLook.text(lineOrNone);
    const foreground = lineOrNone === undefined ? TextColor.DEFAULT : partLook.color(lineOrNone, look);
    return showRowText(text, shown, foreground);
}
