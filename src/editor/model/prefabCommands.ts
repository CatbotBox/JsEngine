import {commandEntryFor, MENU_SEPARATOR} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import type {Command} from "./commandRegistry";
import type {PrefabInstanceTarget} from "./prefabOverrideMarks";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface PrefabCommands {
    readonly apply: Command<PrefabInstanceTarget>;
    readonly revert: Command<PrefabInstanceTarget>;
}

export const PREFAB_CATEGORY = "Prefab";
export const APPLY_WHILE_EDITING_REASON = "Overrides can only be applied while editing; stop the game first";

const NO_MENU_ENTRIES: readonly MenuEntry[] = [];

export function registerPrefabCommands(scope: WorkspaceCommandScope): PrefabCommands {
    const registry = scope.registry;
    return {
        apply: registry.addTargeted<PrefabInstanceTarget>({
            id: "prefab.apply", category: PREFAB_CATEGORY, label: "Apply Prefab Overrides",
            disabledReason: () => scope.writingProblem() ?? (scope.playing() ? APPLY_WHILE_EDITING_REASON : undefined),
            run: target => void scope.workspace().applyPrefab(target.root),
        }),
        revert: registry.addTargeted<PrefabInstanceTarget>({
            id: "prefab.revert", category: PREFAB_CATEGORY, label: "Revert Prefab Overrides",
            disabledReason: () => scope.writingProblem(),
            run: target => void scope.workspace().revertPrefab(target.root),
        }),
    };
}

export function prefabMenuEntries(prefab: PrefabCommands, targetOrNone: PrefabInstanceTarget | undefined): readonly MenuEntry[] {
    if (targetOrNone === undefined) return NO_MENU_ENTRIES;
    return [MENU_SEPARATOR, commandEntryFor(prefab.apply, targetOrNone), commandEntryFor(prefab.revert, targetOrNone)];
}
