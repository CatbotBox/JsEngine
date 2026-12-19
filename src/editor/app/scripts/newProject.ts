import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiModal, KEYBOARD_FOCUS, UiEvents, UiFocus, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {defaultNewProjectParent} from "../../model/newProjectForm";
import type {ProjectStart} from "../../model/projectStart";
import {EditorAppProject} from "./editorAppProject";
import {spawnNewProjectModal} from "./newProjectModal";
import type {NewProjectModal} from "./newProjectModal";
import {newProjectRequestIn, showNewProjectState} from "./newProjectState";
import {EditorAppStartScreenSystem} from "./startScreen";

const NOT_SHOWN = undefined;

export class EditorAppNewProjectSystem extends System {
    private _shown: NewProjectModal | undefined;
    private _spawned = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppStartScreenSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const project = this.world.resources.tryGet(EditorAppProject);
        const start = project?.start;
        if (project === undefined || start === undefined) return;
        const shown = this._shown;
        if (shown === undefined) {
            if (start.newProjectShown) this.show(start);
            return;
        }
        if (!start.newProjectShown) {
            closeUiModal(this.world, shown.modal, WITHOUT_CANCEL);
            this._shown = NOT_SHOWN;
            return;
        }
        if (!this.entityManager.exists(shown.modal)) {
            if (this._spawned) this.dismiss(start);
            return;
        }
        if (!this._spawned) this.world.resources.getOrCreate(UiFocus).focus(shown.firstFocus, KEYBOARD_FOCUS);
        this._spawned = true;
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this.follow(shown, events, start, project);
        showNewProjectState(this.world, shown, start);
    }

    private show(start: ProjectStart): void {
        this._shown = spawnNewProjectModal(this.world, defaultNewProjectParent(start.recent));
        this._spawned = false;
    }

    private dismiss(start: ProjectStart): void {
        this._shown = NOT_SHOWN;
        start.closeNewProject();
    }

    private follow(shown: NewProjectModal, events: UiEvents, start: ProjectStart, project: EditorAppProject): void {
        if (events.clicked(shown.cancel)) {
            closeUiModal(this.world, shown.modal, WITHOUT_CANCEL);
            this.dismiss(start);
            return;
        }
        const submitted = events.submitted(shown.name) || events.submitted(shown.parentFolder) || events.clicked(shown.create);
        if (submitted) void start.create(newProjectRequestIn(this.world, shown), project.opener);
    }
}
