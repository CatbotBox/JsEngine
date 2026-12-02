import {checkboxMenuItem, menuItem, submenuItem, UI_MENU_SEPARATOR} from "@jsengine/engine/ui";
import type {UiMenuItem, UiMenuItemDetails} from "@jsengine/engine/ui";
import {MENU_SEPARATOR, withTidySeparators} from "../../model/commandMenuEntries";
import type {CommandMenuEntry, MenuEntry, SubmenuEntry} from "../../model/commandMenuEntries";
import type {CommandState} from "../../model/commandRegistry";

const ID_SEPARATOR = ":";
const PATH_SEPARATOR = "/";
const TOP_LEVEL_PATH = "";

function detailsOf(state: CommandState): UiMenuItemDetails {
    return {
        disabled: !state.enabled,
        ...(state.reason === undefined ? {} : {disabledReason: state.reason}),
        ...(state.shortcutText === undefined ? {} : {shortcut: state.shortcutText}),
    };
}

export class CommandUiMenu {
    public readonly items: readonly UiMenuItem[];
    private readonly _runs = new Map<string, () => void>();

    public constructor(entries: readonly MenuEntry[], idPrefix: string = TOP_LEVEL_PATH) {
        this.items = this.itemsOf(entries, idPrefix);
    }

    public run(id: string): boolean {
        const run = this._runs.get(id);
        if (run === undefined) return false;
        run();
        return true;
    }

    private itemsOf(entries: readonly MenuEntry[], path: string): UiMenuItem[] {
        return withTidySeparators(entries).map((entry, index) => {
            if (entry === MENU_SEPARATOR) return UI_MENU_SEPARATOR;
            const id = `${path}${index}${ID_SEPARATOR}${entry.kind === "command" ? entry.commandId : entry.id}`;
            return entry.kind === "command" ? this.commandItem(entry, id) : this.submenu(entry, id);
        });
    }

    private commandItem(entry: CommandMenuEntry, id: string): UiMenuItem {
        const state = entry.state();
        const label = entry.label ?? state.label;
        this._runs.set(id, () => entry.run());
        const details = detailsOf(state);
        return state.checked === undefined ? menuItem(id, label, details) : checkboxMenuItem(id, label, state.checked, details);
    }

    private submenu(entry: SubmenuEntry, id: string): UiMenuItem {
        const item = submenuItem(id, entry.label, this.itemsOf(entry.entries, `${id}${PATH_SEPARATOR}`));
        const checked = entry.checked?.();
        return checked === undefined ? item : {...item, checked};
    }
}
