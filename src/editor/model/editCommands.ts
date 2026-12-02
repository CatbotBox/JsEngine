import type {Entity} from "../../engine/core";
import type {Command, CommandRegistry, VoidCommandSpec} from "./commandRegistry";
import {EDIT_CATEGORY, registerUndoCommands} from "./undoCommands";
import type {UndoCommands} from "./undoCommands";
import {NOTHING_SELECTED_REASON, selectionProblem} from "./workspaceCommandScope";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface EditCommands extends UndoCommands {
    readonly undoHistory: Command<void>;
    readonly cut: Command<readonly Entity[]>;
    readonly copy: Command<readonly Entity[]>;
    readonly paste: Command<void>;
    readonly duplicate: Command<readonly Entity[]>;
    readonly rename: Command<Entity | undefined>;
    readonly remove: Command<readonly Entity[]>;
    readonly selectAll: Command<void>;
    readonly frameSelected: Command<void>;
    readonly preferences: Command<void>;
}

export type EditCommandHook = {readonly run: () => void} | {readonly plannedReason: string};

export interface EditCommandHooks {
    readonly showHistory: EditCommandHook;
    readonly frameSelection: EditCommandHook;
    readonly openPreferences: EditCommandHook;

    beginRename(entity: Entity): void;

    textSelected(): boolean;

    entityKeysFocused(): boolean;
}

const EMPTY_CLIPBOARD_REASON = "Nothing copied yet";
const NO_ENTITIES_REASON = "The scene has no entities";
const FRAME_NEEDS_SCENE_VIEW_REASON = "Frame Selected works in the Scene view, which is hidden while the game view is maximized";

type HookedCommandSpec = Omit<VoidCommandSpec, "run">;

function hookedCommand(registry: CommandRegistry, spec: HookedCommandSpec, hook: EditCommandHook): Command<void> {
    if ("plannedReason" in hook) return registry.addPlanned({id: spec.id, category: spec.category, label: spec.label, shortcuts: spec.shortcuts, reason: hook.plannedReason});
    return registry.add({...spec, run: hook.run});
}

export function registerEditCommands(scope: WorkspaceCommandScope, hooks: EditCommandHooks): EditCommands {
    const registry = scope.registry;
    const selection = (): readonly Entity[] => scope.selection();
    const entitiesCommand = (id: string, label: string, shortcut: string, run: (entities: readonly Entity[]) => void, extra: {readonly yieldsKey?: () => boolean} = {}): Command<readonly Entity[]> =>
        registry.addTargeted<readonly Entity[]>({id, category: EDIT_CATEGORY, label, shortcuts: [shortcut], target: selection, disabledReason: entities => scope.sessionProblem() ?? selectionProblem(entities), run, ...extra});
    return {
        ...registerUndoCommands(scope),
        undoHistory: hookedCommand(registry, {id: "edit.undoHistory", category: EDIT_CATEGORY, label: "Undo History"}, hooks.showHistory),
        cut: entitiesCommand("edit.cut", "Cut", "Ctrl+X", entities => void scope.workspace().cut(entities)),
        copy: entitiesCommand("edit.copy", "Copy", "Ctrl+C", entities => void scope.workspace().copy(entities), {yieldsKey: () => hooks.textSelected()}),
        paste: scope.action("edit.paste", EDIT_CATEGORY, "Paste", workspace => void workspace.paste(), {
            shortcuts: ["Ctrl+V"],
            disabledReason: scope.whenOpen(workspace => workspace.entityClipboard === undefined ? EMPTY_CLIPBOARD_REASON : undefined),
        }),
        duplicate: entitiesCommand("edit.duplicate", "Duplicate", "Ctrl+D", entities => void scope.workspace().duplicate(entities)),
        rename: registry.addTargeted<Entity | undefined>({
            id: "edit.rename", category: EDIT_CATEGORY, label: "Rename", shortcuts: ["F2"], target: () => scope.primary(),
            disabledReason: entity => scope.sessionProblem() ?? (entity === undefined ? NOTHING_SELECTED_REASON : undefined),
            run: entity => {
                if (entity !== undefined) hooks.beginRename(entity);
            },
        }),
        remove: entitiesCommand("edit.delete", "Delete", "Delete", entities => void scope.workspace().destroy(entities)),
        selectAll: scope.action("edit.selectAll", EDIT_CATEGORY, "Select All", workspace => workspace.select(workspace.entities.map(summary => summary.entity)), {
            shortcuts: ["Ctrl+A"],
            yieldsKey: () => !hooks.entityKeysFocused(),
            disabledReason: scope.whenOpen(workspace => workspace.entities.length === 0 ? NO_ENTITIES_REASON : undefined),
        }),
        frameSelected: hookedCommand(registry, {
            id: "edit.frameSelected", category: EDIT_CATEGORY, label: "Frame Selected", shortcuts: ["F"],
            disabledReason: scope.whenOpen(workspace => {
                if (workspace.selection.length === 0) return NOTHING_SELECTED_REASON;
                return workspace.sceneViewShown ? undefined : FRAME_NEEDS_SCENE_VIEW_REASON;
            }),
        }, hooks.frameSelection),
        preferences: hookedCommand(registry, {id: "edit.preferences", category: EDIT_CATEGORY, label: "Preferences…"}, hooks.openPreferences),
    };
}
