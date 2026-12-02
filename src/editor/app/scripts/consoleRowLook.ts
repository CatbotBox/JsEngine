import {TextColor} from "@jsengine/engine/rendering";
import type {UiText} from "@jsengine/engine/ui";
import type {EditorConsoleLevel} from "../../editorProtocol";
import {consoleTimeText} from "../../model/consoleLog";
import type {ConsoleEntry} from "../../model/consoleLog";

const LEVEL_COLORS: Readonly<Record<EditorConsoleLevel, TextColor>> = {
    log: TextColor.DEFAULT,
    info: TextColor.DEFAULT,
    warn: TextColor.YELLOW,
    error: TextColor.BRIGHT_RED,
    debug: TextColor.BRIGHT_BLACK,
};
const NO_TEXT = "";

export function consoleRowText(entry: ConsoleEntry): string {
    return `${consoleTimeText(entry.timeMs)} ${entry.text}`;
}

export function consoleRowColor(level: EditorConsoleLevel): TextColor {
    return LEVEL_COLORS[level];
}

export function showConsoleEntry(text: UiText, entryOrNone: ConsoleEntry | undefined): boolean {
    const shown = entryOrNone === undefined ? NO_TEXT : consoleRowText(entryOrNone);
    const foreground = entryOrNone === undefined ? TextColor.DEFAULT : consoleRowColor(entryOrNone.level);
    if (text.text === shown && text.foreground === foreground) return false;
    text.text = shown;
    text.foreground = foreground;
    return true;
}
