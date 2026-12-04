import type {Entity} from "../../engine/core";
import type {Command, CommandRegistry, VoidCommandSpec} from "./commandRegistry";
import type {EditorWorkspace} from "./editorWorkspace";
import {READ_ONLY_GUEST_REASON} from "./guestAccess";

export const WAITING_REASON = "Waiting for the game…";
export const SESSION_ENDED_REASON = "The editor session ended";
export const NOTHING_SELECTED_REASON = "Nothing is selected";
export const STOP_GAME_REASON = "Stop the game first; scenes change only while editing";

const NOTHING_SELECTED: readonly Entity[] = [];

export function selectionProblem(entities: readonly Entity[]): string | undefined {
    return entities.length === 0 ? NOTHING_SELECTED_REASON : undefined;
}

export function editingProblem(workspace: EditorWorkspace): string | undefined {
    return workspace.mode === "edit" ? undefined : STOP_GAME_REASON;
}

export function writingProblem(workspace: EditorWorkspace): string | undefined {
    return workspace.readOnly ? READ_ONLY_GUEST_REASON : undefined;
}

export class WorkspaceCommandScope {
    public constructor(public readonly registry: CommandRegistry, public readonly workspaceOrNone: () => EditorWorkspace | undefined) {
    }

    public workspace(): EditorWorkspace {
        const workspace = this.workspaceOrNone();
        if (workspace === undefined) throw new Error(WAITING_REASON);
        return workspace;
    }

    public sessionProblem(): string | undefined {
        const workspace = this.workspaceOrNone();
        if (workspace === undefined) return WAITING_REASON;
        return workspace.closed ? SESSION_ENDED_REASON : undefined;
    }

    public whenOpen(problem: (workspace: EditorWorkspace) => string | undefined): () => string | undefined {
        return () => {
            const workspace = this.workspaceOrNone();
            return this.sessionProblem() ?? (workspace === undefined ? undefined : problem(workspace));
        };
    }

    public editingProblem(): string | undefined {
        return this.whenOpen(editingProblem)();
    }

    public writingProblem(): string | undefined {
        return this.whenOpen(writingProblem)();
    }

    public writing(problem: (workspace: EditorWorkspace) => string | undefined): () => string | undefined {
        return this.whenOpen(workspace => writingProblem(workspace) ?? problem(workspace));
    }

    public selection(): readonly Entity[] {
        return this.workspaceOrNone()?.selection ?? NOTHING_SELECTED;
    }

    public primary(): Entity | undefined {
        return this.workspaceOrNone()?.primary;
    }

    public playing(): boolean {
        return this.workspaceOrNone()?.recording === false;
    }

    public action(id: string, category: string, label: string, run: (workspace: EditorWorkspace) => void, extra: Partial<VoidCommandSpec> = {}): Command<void> {
        return this.registry.add({id, category, label, disabledReason: () => this.sessionProblem(), run: () => run(this.workspace()), ...extra});
    }

    public writingAction(id: string, category: string, label: string, run: (workspace: EditorWorkspace) => void, extra: Partial<VoidCommandSpec> = {}): Command<void> {
        return this.action(id, category, label, run, {disabledReason: () => this.writingProblem(), ...extra});
    }
}
