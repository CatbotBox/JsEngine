import type {Command} from "./commandRegistry";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface UndoCommands {
    readonly undo: Command<void>;
    readonly redo: Command<void>;
}

export const EDIT_CATEGORY = "Edit";

const UNDO_WHILE_PLAYING_REASON = "Undo is not available while the game runs; stop it first";
const REDO_WHILE_PLAYING_REASON = "Redo is not available while the game runs; stop it first";
const NOTHING_TO_UNDO_REASON = "Nothing to undo";
const NOTHING_TO_REDO_REASON = "Nothing to redo";
const UNDO_LABEL = "Undo";
const REDO_LABEL = "Redo";

function labelWith(prefix: string, label: string | undefined): string {
    return label === undefined ? prefix : `${prefix} ${label}`;
}

export function registerUndoCommands(scope: WorkspaceCommandScope): UndoCommands {
    return {
        undo: scope.action("edit.undo", EDIT_CATEGORY, UNDO_LABEL, workspace => void workspace.undoLast(), {
            labelFor: () => labelWith(UNDO_LABEL, scope.workspaceOrNone()?.undo.undoLabel),
            shortcuts: ["Ctrl+Z"],
            inTextEntry: "allowedWithoutEdits",
            disabledReason: scope.whenOpen(workspace => !workspace.recording ? UNDO_WHILE_PLAYING_REASON : workspace.undo.canUndo ? undefined : NOTHING_TO_UNDO_REASON),
            explainsWhenDisabled: () => scope.playing(),
        }),
        redo: scope.action("edit.redo", EDIT_CATEGORY, REDO_LABEL, workspace => void workspace.redoLast(), {
            labelFor: () => labelWith(REDO_LABEL, scope.workspaceOrNone()?.undo.redoLabel),
            shortcuts: ["Ctrl+Y", "Ctrl+Shift+Z"],
            inTextEntry: "allowedWithoutEdits",
            disabledReason: scope.whenOpen(workspace => !workspace.recording ? REDO_WHILE_PLAYING_REASON : workspace.undo.canRedo ? undefined : NOTHING_TO_REDO_REASON),
            explainsWhenDisabled: () => scope.playing(),
        }),
    };
}
