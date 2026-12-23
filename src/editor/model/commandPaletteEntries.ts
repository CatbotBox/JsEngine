import type {RegisteredCommand} from "./commandRegistry";

export interface PaletteEntry {
    readonly key: string;
    readonly category: string;
    readonly label: string;
    readonly shortcutText: string | undefined;
    readonly enabled: boolean;
    readonly reason: string | undefined;

    run(): boolean;
}

export function paletteEntries(commands: readonly RegisteredCommand[]): PaletteEntry[] {
    return commands.flatMap(command => command.paletteChoices().map((choice, index): PaletteEntry => ({
        key: `${command.id}#${index}`,
        category: command.category,
        label: choice.state.label,
        shortcutText: choice.state.shortcutText,
        enabled: choice.state.enabled,
        reason: choice.state.reason,
        run: () => choice.run(),
    })));
}

export function enabledPaletteEntriesFirst(entries: readonly PaletteEntry[]): PaletteEntry[] {
    return [...entries.filter(entry => entry.enabled), ...entries.filter(entry => !entry.enabled)];
}
