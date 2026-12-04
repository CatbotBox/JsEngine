import {searchNeedle, searchRank} from "../../engine/ui/text/searchRanking";
import type {RegisteredCommand} from "./commandRegistry";

export interface PaletteEntry {
    readonly key: string;
    readonly commandId: string;
    readonly category: string;
    readonly label: string;
    readonly shortcutText: string | undefined;
    readonly enabled: boolean;
    readonly reason: string | undefined;

    run(): boolean;
}

export const PALETTE_PLACEHOLDER = "Type a command";
export const PALETTE_CATEGORY_SEPARATOR = ": ";

interface RankedEntry {
    readonly entry: PaletteEntry;
    readonly rank: number;
    readonly index: number;
}

export function paletteEntries(commands: readonly RegisteredCommand[]): PaletteEntry[] {
    return commands.flatMap(command => command.paletteChoices().map((choice, index): PaletteEntry => ({
        key: `${command.id}#${index}`,
        commandId: command.id,
        category: command.category,
        label: choice.state.label,
        shortcutText: choice.state.shortcutText,
        enabled: choice.state.enabled,
        reason: choice.state.reason,
        run: () => choice.run(),
    })));
}

export function paletteEntryText(entry: PaletteEntry): string {
    return `${entry.category}${PALETTE_CATEGORY_SEPARATOR}${entry.label}`;
}

export function enabledPaletteEntriesFirst(entries: readonly PaletteEntry[]): PaletteEntry[] {
    return [...entries.filter(entry => entry.enabled), ...entries.filter(entry => !entry.enabled)];
}

export function filterPaletteEntries(entries: readonly PaletteEntry[], query: string): PaletteEntry[] {
    const needle = searchNeedle(query);
    const ranked: RankedEntry[] = [];
    entries.forEach((entry, index) => {
        const rank = searchRank(needle, entry.label, paletteEntryText(entry));
        if (rank !== undefined) ranked.push({entry, rank, index});
    });
    return ranked
        .sort((a, b) => a.rank - b.rank || Number(b.entry.enabled) - Number(a.entry.enabled) || a.index - b.index)
        .map(ranked => ranked.entry);
}
