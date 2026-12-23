import type {Command, CommandRegistry} from "./commandRegistry";

export interface HelpCommands {
    readonly commandPalette: Command<void>;
    readonly keyboardShortcuts: Command<void>;
}

export interface HelpCommandHooks {
    toggleCommandPalette(): void;

    showKeyboardShortcuts(): void;
}

export const HELP_CATEGORY = "Help";
export const COMMAND_PALETTE_SHORTCUT = "Ctrl+Shift+P";

export function registerHelpCommands(registry: CommandRegistry, hooks: HelpCommandHooks): HelpCommands {
    return {
        commandPalette: registry.add({id: "help.commandPalette", category: HELP_CATEGORY, label: "Command Palette…", shortcuts: [COMMAND_PALETTE_SHORTCUT], inTextEntry: "allowed", run: () => hooks.toggleCommandPalette()}),
        keyboardShortcuts: registry.add({id: "help.keyboardShortcuts", category: HELP_CATEGORY, label: "Keyboard Shortcuts", run: () => hooks.showKeyboardShortcuts()}),
    };
}
