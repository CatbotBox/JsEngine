import {UiPickerItem} from "@jsengine/engine/ui";
import {enabledPaletteEntriesFirst, paletteEntries} from "../../model/commandPaletteEntries";
import type {PaletteEntry} from "../../model/commandPaletteEntries";
import type {CommandRegistry} from "../../model/commandRegistry";

const DETAIL_SEPARATOR = "  ";
const NOT_RUN = false;

function paletteDetailOf(entry: PaletteEntry): string {
    return [entry.shortcutText, entry.reason].filter(part => part !== undefined).join(DETAIL_SEPARATOR);
}

export function paletteItemOf(entry: PaletteEntry): UiPickerItem {
    return Object.assign(new UiPickerItem(), {label: entry.label, group: entry.category, detail: paletteDetailOf(entry), disabled: !entry.enabled});
}

export class CommandPaletteChoices {
    private _entries: readonly PaletteEntry[] = [];

    public constructor(private readonly _registry: CommandRegistry) {
    }

    public get entries(): readonly PaletteEntry[] {
        return this._entries;
    }

    public refresh(): UiPickerItem[] {
        this._entries = enabledPaletteEntriesFirst(paletteEntries(this._registry.all()));
        return this._entries.map(paletteItemOf);
    }

    public run(index: number): boolean {
        return this._entries[index]?.run() ?? NOT_RUN;
    }
}
