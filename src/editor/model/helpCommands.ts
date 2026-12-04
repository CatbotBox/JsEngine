import {hookedCommand} from "./commandHooks";
import type {CommandHook} from "./commandHooks";
import type {Command, CommandRegistry} from "./commandRegistry";

export interface HelpCommands {
    readonly commandPalette: Command<void>;
    readonly keyboardShortcuts: Command<void>;
}

export interface HelpCommandHooks {
    readonly toggleCommandPalette: CommandHook;
    readonly showKeyboardShortcuts: CommandHook;
}

export const HELP_CATEGORY = "Help";
export const COMMAND_PALETTE_SHORTCUT = "Ctrl+Shift+P";

export function registerHelpCommands(registry: CommandRegistry, hooks: HelpCommandHooks): HelpCommands {
    return {
        commandPalette: hookedCommand(registry, {id: "help.commandPalette", category: HELP_CATEGORY, label: "Command Palette…", shortcuts: [COMMAND_PALETTE_SHORTCUT], inTextEntry: "allowed"}, hooks.toggleCommandPalette),
        keyboardShortcuts: hookedCommand(registry, {id: "help.keyboardShortcuts", category: HELP_CATEGORY, label: "Keyboard Shortcuts"}, hooks.showKeyboardShortcuts),
    };
}
