import {System} from "@jsengine/engine/core";
import type {LeaveConfirmation} from "@jsengine/engine/platform";
import {EditorAppProject} from "./editorAppProject";
import {editorAppHasUnsavedDocuments} from "./projectClosing";

function nothingToStop(): void {
}

export class EditorAppHostLeavingSystem extends System {
    private _project!: EditorAppProject;
    private _stopConfirmingHostQuits: () => void = nothingToStop;
    private _shown: LeaveConfirmation = "allow";

    protected onCreate(): void {
        const project = this._project = this.world.resources.getOrCreate(EditorAppProject);
        this._stopConfirmingHostQuits = this.world.app?.confirmHostQuitRequests(() => project.ui.askToQuit()) ?? nothingToStop;
    }

    protected override onDestroy(): void {
        this._stopConfirmingHostQuits();
    }

    onUpdate(): void {
        const confirmation: LeaveConfirmation = editorAppHasUnsavedDocuments(this._project) ? "confirm" : "allow";
        if (confirmation === this._shown) return;
        this._shown = confirmation;
        this.world.platform.confirmLeaving?.(confirmation);
    }
}
