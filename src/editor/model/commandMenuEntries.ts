import type {Command, CommandState} from "./commandRegistry";

export const MENU_SEPARATOR = "separator";

export interface CommandMenuEntry {
    readonly kind: "command";
    readonly label: string | undefined;
    readonly commandId: string;
    readonly choiceIndex?: number;

    state(): CommandState;

    run(): void;
}

export interface SubmenuEntry {
    readonly kind: "submenu";
    readonly id: string;
    readonly label: string;
    readonly entries: readonly MenuEntry[];
    readonly checked?: () => boolean;
}

export type MenuEntry = CommandMenuEntry | SubmenuEntry | typeof MENU_SEPARATOR;

const ACCEPT_EVERY_CHOICE = (): boolean => true;

export function commandEntry<A>(command: Command<A>, label?: string): CommandMenuEntry {
    return {kind: "command", label, commandId: command.id, state: () => command.stateAlone(), run: () => void command.runAlone()};
}

export function commandEntryFor<A>(command: Command<A>, argument: A, label?: string): CommandMenuEntry {
    return {kind: "command", label, commandId: command.id, state: () => command.stateOf(argument), run: () => void command.runWith(argument)};
}

export function choiceEntries<A>(command: Command<A>, labelOf: (choice: A) => string, accepts: (choice: A) => boolean = ACCEPT_EVERY_CHOICE): CommandMenuEntry[] {
    return command.choices().flatMap((choice, choiceIndex) => accepts(choice) ? [{...commandEntryFor(command, choice, labelOf(choice)), choiceIndex}] : []);
}

export function submenuEntry(id: string, label: string, entries: readonly MenuEntry[], checked?: () => boolean): SubmenuEntry {
    return checked === undefined ? {kind: "submenu", id, label, entries} : {kind: "submenu", id, label, entries, checked};
}

export function withTidySeparators(entries: readonly MenuEntry[]): MenuEntry[] {
    const tidy: MenuEntry[] = [];
    for (const entry of entries) {
        if (entry === MENU_SEPARATOR && (tidy.length === 0 || tidy[tidy.length - 1] === MENU_SEPARATOR)) continue;
        tidy.push(entry);
    }
    if (tidy[tidy.length - 1] === MENU_SEPARATOR) tidy.pop();
    return tidy;
}
