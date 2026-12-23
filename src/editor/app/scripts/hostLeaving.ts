import {System} from "@jsengine/engine/core";
import {errorText} from "@jsengine/engine/debugging";
import type {LeaveConfirmation} from "@jsengine/engine/platform";
import {EditorAppProject} from "./editorAppProject";
import {editorAppHasUnsavedDocuments} from "./projectClosing";

function nothingToStop(): void {
}

export class EditorAppHostLeavingSystem extends System {
    private _project!: EditorAppProject;
    private _stopConfirmingHostQuits: () => void = nothingToStop;
    private _stopHoldingReloads: () => void = nothingToStop;
    private _shown: LeaveConfirmation = "allow";
    private _changesKept = false;

    protected onCreate(): void {
        const project = this._project = this.world.resources.getOrCreate(EditorAppProject);
        this._stopConfirmingHostQuits = this.world.app?.confirmHostQuitRequests(() => project.ui.askToQuit()) ?? nothingToStop;
        this._stopHoldingReloads = this.world.platform.holdReloadUntil?.(() => this.keepChangesForReload()) ?? nothingToStop;
    }

    protected override onDestroy(): void {
        this._stopConfirmingHostQuits();
        this._stopHoldingReloads();
    }

    onUpdate(): void {
        this.showConfirmation(editorAppHasUnsavedDocuments(this._project) && !this._changesKept ? "confirm" : "allow");
    }

    private showConfirmation(confirmation: LeaveConfirmation): void {
        if (confirmation === this._shown) return;
        this._shown = confirmation;
        this.world.platform.confirmLeaving?.(confirmation);
    }

    private async keepChangesForReload(): Promise<void> {
        const project = this._project;
        try {
            if (project.play.mode !== "edit") await project.play.togglePlay();
            await project.workspaceHost.whenSettled();
            const keeping = project.changeKeeping;
            if (keeping === undefined) return;
            await keeping.keepForReload();
        } catch (error) {
            project.notice("error", `The unsaved changes could not be kept for the reload: ${errorText(error)}`);
            return;
        }
        this._changesKept = true;
        this.showConfirmation("allow");
    }
}
