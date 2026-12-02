import {GAME_TARGETS, sameGameTarget, SIMULATED_TARGETS} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import {commandEntryFor, submenuEntry} from "../model/commandMenuEntries";
import type {MenuEntry} from "../model/commandMenuEntries";
import type {Command, CommandRegistry} from "../model/commandRegistry";
import {backendsOf, gameTargetName, GPU_BACKEND, RENDER_BACKEND_LABELS, SIMULATED_TARGET_LABELS, SINGLE_BACKEND} from "./gameTargets";
import type {WebGpuAvailability} from "./gameTargets";

export const GAME_TARGET_COMMAND_ID = "game.target";
export const GAME_TARGET_CATEGORY = "Target";

const SWITCH_TARGET_LABEL = "Switch Target";
const GAME_TARGET_SUBMENU_PREFIX = "gameTarget.";

export interface GameTargetCommand {
    readonly command: Command<GameTarget>;
    readonly menuEntries: readonly MenuEntry[];
}

export interface GameTargetCommandOptions {
    readonly current: () => GameTarget;
    readonly webGpu: WebGpuAvailability;
    readonly switchUnavailableReason?: string;
    readonly choose: (gameTarget: GameTarget) => void;
}

function unavailableReason(gameTarget: GameTarget, options: GameTargetCommandOptions): string | undefined {
    if (sameGameTarget(gameTarget, options.current())) return undefined;
    if (options.switchUnavailableReason !== undefined) return options.switchUnavailableReason;
    return gameTarget.backend === GPU_BACKEND && !options.webGpu.usable ? options.webGpu.unusableReason : undefined;
}

function gameTargetMenuEntries(command: Command<GameTarget>, current: () => GameTarget): MenuEntry[] {
    return SIMULATED_TARGETS.map(target => {
        const label = SIMULATED_TARGET_LABELS[target];
        const gameTargets = backendsOf(target).map((backend): GameTarget => ({target, backend}));
        if (gameTargets.length === SINGLE_BACKEND) return commandEntryFor(command, gameTargets[0], label);
        const entries = gameTargets.map(gameTarget => commandEntryFor(command, gameTarget, RENDER_BACKEND_LABELS[gameTarget.backend]));
        return submenuEntry(`${GAME_TARGET_SUBMENU_PREFIX}${target}`, label, entries, () => current().target === target);
    });
}

export function registerGameTargetCommand(registry: CommandRegistry, options: GameTargetCommandOptions): GameTargetCommand {
    const command = registry.addTargeted<GameTarget>({
        id: GAME_TARGET_COMMAND_ID,
        category: GAME_TARGET_CATEGORY,
        label: SWITCH_TARGET_LABEL,
        labelFor: gameTargetName,
        choices: () => GAME_TARGETS,
        checked: gameTarget => sameGameTarget(gameTarget, options.current()),
        disabledReason: gameTarget => unavailableReason(gameTarget, options),
        run: gameTarget => options.choose(gameTarget),
    });
    return {command, menuEntries: gameTargetMenuEntries(command, options.current)};
}
