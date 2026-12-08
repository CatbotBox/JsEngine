import {GAME_TARGETS, sameGameTarget, SIMULATED_TARGETS} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import {commandEntryFor, submenuEntry} from "./commandMenuEntries";
import type {CommandMenuEntry, MenuEntry} from "./commandMenuEntries";
import type {Command, CommandRegistry} from "./commandRegistry";
import {backendsOf, gameTargetName, RENDER_BACKEND_LABELS, SIMULATED_TARGET_LABELS, SINGLE_BACKEND} from "./gameTargetNames";

export const GAME_TARGET_COMMAND_ID = "game.target";
export const GAME_TARGET_CATEGORY = "Target";

const SWITCH_TARGET_LABEL = "Switch Target";
const GAME_TARGET_SUBMENU_PREFIX = "gameTarget.";

export interface GameTargetCommand {
    readonly command: Command<GameTarget>;
    readonly menuEntries: readonly MenuEntry[];
}

export interface GameTargetCommandOptions {
    current(): GameTarget | undefined;

    switchProblem(): string | undefined;

    targetProblem(gameTarget: GameTarget): string | undefined;

    choose(gameTarget: GameTarget): void;
}

function isCurrent(gameTarget: GameTarget, currentOrNone: GameTarget | undefined): boolean {
    return currentOrNone !== undefined && sameGameTarget(gameTarget, currentOrNone);
}

function unavailableReason(gameTarget: GameTarget, options: GameTargetCommandOptions): string | undefined {
    if (isCurrent(gameTarget, options.current())) return undefined;
    return options.switchProblem() ?? options.targetProblem(gameTarget);
}

function gameTargetEntry(command: Command<GameTarget>, gameTarget: GameTarget, label: string): CommandMenuEntry {
    return {...commandEntryFor(command, gameTarget, label), choiceIndex: GAME_TARGETS.findIndex(known => sameGameTarget(known, gameTarget))};
}

function gameTargetMenuEntries(command: Command<GameTarget>, current: () => GameTarget | undefined): MenuEntry[] {
    return SIMULATED_TARGETS.map(target => {
        const label = SIMULATED_TARGET_LABELS[target];
        const gameTargets = backendsOf(target).map((backend): GameTarget => ({target, backend}));
        if (gameTargets.length === SINGLE_BACKEND) return gameTargetEntry(command, gameTargets[0], label);
        const entries = gameTargets.map(gameTarget => gameTargetEntry(command, gameTarget, RENDER_BACKEND_LABELS[gameTarget.backend]));
        return submenuEntry(`${GAME_TARGET_SUBMENU_PREFIX}${target}`, label, entries, () => current()?.target === target);
    });
}

export function registerGameTargetCommand(registry: CommandRegistry, options: GameTargetCommandOptions): GameTargetCommand {
    const command = registry.addTargeted<GameTarget>({
        id: GAME_TARGET_COMMAND_ID,
        category: GAME_TARGET_CATEGORY,
        label: SWITCH_TARGET_LABEL,
        labelFor: gameTargetName,
        choices: () => GAME_TARGETS,
        checked: gameTarget => isCurrent(gameTarget, options.current()),
        disabledReason: gameTarget => unavailableReason(gameTarget, options),
        run: gameTarget => options.choose(gameTarget),
    });
    return {command, menuEntries: gameTargetMenuEntries(command, () => options.current())};
}
