import type {EditorMode} from "../editorProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import type {PlayControls} from "./playCommands";
import {pauseToggleTarget, playToggleProblem, playToggleTarget, worldStoppedReason} from "./playModeRules";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

const EDIT_MODE: EditorMode = "edit";
const PLAY_MODE: EditorMode = "play";

function setModeFromGesture(workspace: EditorWorkspace, mode: EditorMode): void {
    if (mode === PLAY_MODE) workspace.session.audio?.unlock();
    void workspace.setMode(mode);
}

export class WorkspacePlayControls implements PlayControls {
    public constructor(private readonly scope: WorkspaceCommandScope) {
    }

    public get mode(): EditorMode {
        return this.scope.workspaceOrNone()?.mode ?? EDIT_MODE;
    }

    public get playProblem(): string | undefined {
        return this.scope.whenOpen(workspace => playToggleProblem(workspace.mode, workspace.worldStoppedError))();
    }

    public get pauseProblem(): string | undefined {
        return this.scope.whenOpen(workspace => worldStoppedReason(workspace.worldStoppedError))();
    }

    public get stepProblem(): string | undefined {
        return this.pauseProblem;
    }

    public togglePlay(): void {
        const workspace = this.scope.workspace();
        setModeFromGesture(workspace, playToggleTarget(workspace.mode));
    }

    public togglePause(): void {
        const workspace = this.scope.workspace();
        setModeFromGesture(workspace, pauseToggleTarget(workspace.mode));
    }

    public step(): void {
        void this.scope.workspace().step();
    }
}
