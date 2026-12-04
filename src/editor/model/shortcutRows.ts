import type {RegisteredCommand} from "./commandRegistry";
import {shortcutText} from "./commandRegistry";

export interface ShortcutRow {
    readonly category: string;
    readonly label: string;
    readonly shortcuts: readonly string[];
}

export const SHORTCUT_SEPARATOR = ", ";

const QUERY_WORDS = /\s+/;

export function shortcutRows(commands: readonly RegisteredCommand[]): ShortcutRow[] {
    const categories = [...new Set(commands.map(command => command.category))];
    return categories.flatMap(category => commands
        .filter(command => command.category === category && command.shortcuts.length > 0)
        .map(command => ({category, label: command.label, shortcuts: command.shortcuts.map(shortcutText)})));
}

function searchedTextOf(row: ShortcutRow): string {
    return [row.category, row.label, ...row.shortcuts].join(" ").toLowerCase();
}

export function shortcutRowsMatching(rows: readonly ShortcutRow[], query: string): ShortcutRow[] {
    const words = query.trim().toLowerCase().split(QUERY_WORDS).filter(word => word.length > 0);
    return rows.filter(row => {
        const searched = searchedTextOf(row);
        return words.every(word => searched.includes(word));
    });
}
