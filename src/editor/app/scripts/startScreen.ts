import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {closeUiModal, KEYBOARD_FOCUS, UiEvents, UiFocus, UiTextField, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {ProjectStart} from "../../model/projectStart";
import {PAIRING_CODE_PARAMETER} from "../../project/projectServerApi";
import {editorKeyValueStorage} from "../../model/recentProjects";
import {NO_TEXT} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {editedProjectPathOf} from "./projectWorld";
import {spawnStartScreenModal} from "./startScreenModal";
import type {StartScreenModal} from "./startScreenModal";
import {showStartScreenState} from "./startScreenState";

const NOT_SHOWN = undefined;

function pairingCodeOf(parameters: LaunchParameters | undefined): string | undefined {
    const code = parameters?.get(PAIRING_CODE_PARAMETER)?.trim() ?? "";
    return code.length === 0 ? undefined : code;
}

export class EditorAppStartScreenSystem extends System {
    private _shown: StartScreenModal | undefined;
    private _spawned = false;
    private _pairingFocused = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const start = project.start ??= this.begin(project);
        const shown = this._shown;
        if (shown === undefined) {
            if (start.screenShown) this.show();
            return;
        }
        if (!start.screenShown) {
            closeUiModal(this.world, shown.modal, WITHOUT_CANCEL);
            this._shown = NOT_SHOWN;
            return;
        }
        if (!this.entityManager.exists(shown.modal)) return;
        if (!this._spawned) this.world.resources.getOrCreate(UiFocus).focus(shown.folder, KEYBOARD_FOCUS);
        this._spawned = true;
        if (start.pairingNeeded && !this._pairingFocused) this.world.resources.getOrCreate(UiFocus).focus(shown.pairingCode, KEYBOARD_FOCUS);
        this._pairingFocused = start.pairingNeeded;
        const events = this.world.resources.tryGet(UiEvents);
        if (events !== undefined) this.follow(shown, events, start, project);
        showStartScreenState(this.world, shown, start);
    }

    private begin(project: EditorAppProject): ProjectStart {
        const start = new ProjectStart(editorKeyValueStorage(editorAppStorageOf(this.world)), Date.now);
        const parameters = this.world.resources.tryGet(LaunchParameters);
        void start.begin(editedProjectPathOf(parameters), pairingCodeOf(parameters), project.opener);
        return start;
    }

    private show(): void {
        this._shown = spawnStartScreenModal(this.world);
        this._spawned = false;
        this._pairingFocused = false;
    }

    private follow(shown: StartScreenModal, events: UiEvents, start: ProjectStart, project: EditorAppProject): void {
        const recent = start.recent;
        for (const [index, slot] of shown.slots.entries()) {
            const listed = recent[index];
            if (listed === undefined) continue;
            if (events.clicked(slot.open)) void start.open(listed.path, project.opener);
            if (events.clicked(slot.forget)) start.forget(listed.path);
        }
        if (events.submitted(shown.folder) || events.clicked(shown.openFolder)) {
            void start.open(this.entityManager.getComponent<UiTextField>(shown.folder, UiTextField)?.text ?? NO_TEXT, project.opener);
        }
        if (events.clicked(shown.newProject)) start.openNewProject();
        if (events.submitted(shown.pairingCode) || events.clicked(shown.pair)) {
            void start.pair(this.entityManager.getComponent<UiTextField>(shown.pairingCode, UiTextField)?.text ?? NO_TEXT, project.opener);
        }
    }
}
