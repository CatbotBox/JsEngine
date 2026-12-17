import type {Command} from "./commandRegistry";
import type {EditorWorkspace} from "./editorWorkspace";
import type {UndoStack} from "./undoStack";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface UndoCommands {
    readonly undo: Command<void>;
    readonly redo: Command<void>;
}

export type FocusedUndo = () => UndoStack | undefined;

interface UndoSide {
    readonly id: string;
    readonly label: string;
    readonly shortcuts: readonly string[];
    readonly whilePlayingReason: string;
    readonly nothingReason: string;

    labelOn(stack: UndoStack): string | undefined;

    possibleOn(stack: UndoStack): boolean;

    stepOn(stack: UndoStack): Promise<boolean>;

    stepWorkspace(workspace: EditorWorkspace): Promise<void>;
}

export const EDIT_CATEGORY = "Edit";

const NOTHING_FOCUSED: FocusedUndo = () => undefined;

const UNDO_SIDE: UndoSide = {
    id: "edit.undo",
    label: "Undo",
    shortcuts: ["Ctrl+Z"],
    whilePlayingReason: "Undo is not available while the game runs; stop it first",
    nothingReason: "Nothing to undo",
    labelOn: stack => stack.undoLabel,
    possibleOn: stack => stack.canUndo,
    stepOn: stack => stack.undo(),
    stepWorkspace: workspace => workspace.undoLast(),
};

const REDO_SIDE: UndoSide = {
    id: "edit.redo",
    label: "Redo",
    shortcuts: ["Ctrl+Y", "Ctrl+Shift+Z"],
    whilePlayingReason: "Redo is not available while the game runs; stop it first",
    nothingReason: "Nothing to redo",
    labelOn: stack => stack.redoLabel,
    possibleOn: stack => stack.canRedo,
    stepOn: stack => stack.redo(),
    stepWorkspace: workspace => workspace.redoLast(),
};

function labelWith(prefix: string, label: string | undefined): string {
    return label === undefined ? prefix : `${prefix} ${label}`;
}

function undoCommand(scope: WorkspaceCommandScope, focusedUndo: FocusedUndo, side: UndoSide): Command<void> {
    const workspaceProblem = scope.writing(workspace => !workspace.recording ? side.whilePlayingReason : side.possibleOn(workspace.undo) ? undefined : side.nothingReason);
    return scope.action(side.id, EDIT_CATEGORY, side.label, workspace => void side.stepWorkspace(workspace), {
        labelFor: () => {
            const stack = focusedUndo() ?? scope.workspaceOrNone()?.undo;
            return labelWith(side.label, stack === undefined ? undefined : side.labelOn(stack));
        },
        shortcuts: side.shortcuts,
        inTextEntry: "allowedWithoutEdits",
        disabledReason: () => {
            const focused = focusedUndo();
            if (focused === undefined) return workspaceProblem();
            return side.possibleOn(focused) ? undefined : side.nothingReason;
        },
        explainsWhenDisabled: () => focusedUndo() === undefined && scope.playing(),
        run: () => {
            const focused = focusedUndo();
            if (focused === undefined) void side.stepWorkspace(scope.workspace());
            else void side.stepOn(focused);
        },
    });
}

export function registerUndoCommands(scope: WorkspaceCommandScope, focusedUndo: FocusedUndo = NOTHING_FOCUSED): UndoCommands {
    return {undo: undoCommand(scope, focusedUndo, UNDO_SIDE), redo: undoCommand(scope, focusedUndo, REDO_SIDE)};
}
