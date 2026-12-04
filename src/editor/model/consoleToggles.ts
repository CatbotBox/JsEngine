import {EDITOR_CONSOLE_LEVELS} from "../editorProtocol";
import type {EditorConsoleLevel} from "../editorProtocol";
import type {ConsoleViewState} from "./consoleViewState";

export interface ConsoleToggles {
    readonly hiddenLevels: readonly EditorConsoleLevel[];
    readonly collapsed: boolean;
}

export const CONSOLE_TOGGLES_STORAGE_KEY = "jsengine.editor.consoleToggles";
export const DEFAULT_CONSOLE_TOGGLES: ConsoleToggles = {hiddenLevels: [], collapsed: false};

function isConsoleLevel(value: unknown): value is EditorConsoleLevel {
    return EDITOR_CONSOLE_LEVELS.some(level => level === value);
}

export function consoleTogglesOf(view: ConsoleViewState): ConsoleToggles {
    return {hiddenLevels: EDITOR_CONSOLE_LEVELS.filter(level => !view.shows(level)), collapsed: view.collapsed};
}

export function consoleTogglesText(toggles: ConsoleToggles): string {
    return JSON.stringify(toggles);
}

export function parseConsoleToggles(textOrNull: string | null): ConsoleToggles {
    if (textOrNull === null) return DEFAULT_CONSOLE_TOGGLES;
    try {
        const parsed = JSON.parse(textOrNull) as {hiddenLevels?: unknown, collapsed?: unknown} | null;
        const hiddenLevels = Array.isArray(parsed?.hiddenLevels) ? parsed.hiddenLevels.filter(isConsoleLevel) : [];
        return {hiddenLevels, collapsed: parsed?.collapsed === true};
    } catch {
        return DEFAULT_CONSOLE_TOGGLES;
    }
}
