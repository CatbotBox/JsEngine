import type {Entity} from "@jsengine/engine/core";
import {closeUiModal, KEYBOARD_FOCUS, UiEvents, UiFocus, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";

export interface ShownDialog {
    readonly modal: Entity;
    readonly firstFocus: Entity;
}

export abstract class EditorAppDialogSystem<Shown extends ShownDialog> extends EditorAppSystem {
    protected abstract readonly kind: EditorAppDialogKind;
    private _shown: Shown | undefined;
    private _spawned = false;

    protected get shown(): Shown | undefined {
        return this._shown;
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const requested = project.dialogs.take(this.kind);
        const shown = this._shown;
        if (shown === undefined) {
            if (requested) this.show(project);
            return;
        }
        if (!this.entityManager.exists(shown.modal)) {
            if (this._spawned) this.forget(shown);
            return;
        }
        if (!this._spawned || requested) this.world.resources.getOrCreate(UiFocus).focus(shown.firstFocus, KEYBOARD_FOCUS);
        this._spawned = true;
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this.follow(shown, events, project);
    }

    protected override onDestroy(): void {
        const shown = this._shown;
        if (shown !== undefined) this.forget(shown);
    }

    protected close(): void {
        const shown = this._shown;
        if (shown === undefined) return;
        closeUiModal(this.world, shown.modal, WITHOUT_CANCEL);
        this.forget(shown);
    }

    protected forgotten(_shown: Shown): void {
    }

    protected abstract spawn(project: EditorAppProject): Shown;

    protected abstract follow(shown: Shown, events: UiEvents, project: EditorAppProject): void;

    private show(project: EditorAppProject): void {
        this._shown = this.spawn(project);
        this._spawned = false;
    }

    private forget(shown: Shown): void {
        this._shown = undefined;
        this.forgotten(shown);
    }
}
