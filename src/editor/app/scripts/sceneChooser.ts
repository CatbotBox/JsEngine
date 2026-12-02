import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiPicker, pickerItem, UiEvents, UiFocus, UiPicker, UiPickerItem, UiPickerState} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {sceneAndPrefabPaths} from "../../model/projectFiles";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSceneChooser} from "./menuComponents";

export const NO_SCENES_TEXT = "No scenes or prefabs in the project";

const CHOOSER_COMPONENTS = {picker: UiPicker, state: UiPickerState};
const WITH_ENTITY = {includeEntity: true as const};

function choicesOf(paths: readonly string[]): UiPickerItem[] {
    if (paths.length === 0) return [Object.assign(new UiPickerItem(), {label: NO_SCENES_TEXT, disabled: true})];
    return paths.map(path => pickerItem(path));
}

export class EditorAppSceneChooserSystem extends System {
    private readonly _choosers = this.createEntityQuery([EditorAppSceneChooser, UiPicker, UiPickerState]);
    private _paths: readonly string[] = [];
    private _loaded: readonly string[] | undefined;
    private _returnFocus: Entity = NULL_ENTITY;
    private _open = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._choosers);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        if (project.dialogs.take("sceneChooser") && workspace !== undefined) this.load(workspace);
        const chooser = this._choosers.tryGetSingleton(CHOOSER_COMPONENTS, WITH_ENTITY);
        if (chooser === undefined) return;
        const focus = this.world.resources.getOrCreate(UiFocus);
        const loaded = this._loaded;
        if (loaded !== undefined) {
            this._loaded = undefined;
            this._paths = loaded;
            chooser.picker.items = choicesOf(loaded);
            this._returnFocus = focus.focused;
            openUiPicker(this.world, chooser.entity);
        }
        const open = chooser.state.popup !== NULL_ENTITY;
        if (!open && this._open) this.returnFocus(focus, chooser.entity);
        this._open = open;
        for (const submit of this.world.resources.tryGet(UiEvents)?.of("submit") ?? []) {
            const path = submit.target === chooser.entity ? this._paths[submit.index] : undefined;
            if (path !== undefined && workspace !== undefined) void workspace.scenes.open(path);
        }
    }

    private load(workspace: EditorWorkspace): void {
        workspace.session.files.list()
            .then(entries => this._loaded = sceneAndPrefabPaths(entries))
            .catch(error => workspace.reportError(error));
    }

    private returnFocus(focus: UiFocus, chooser: Entity): void {
        const target = this._returnFocus;
        this._returnFocus = NULL_ENTITY;
        const lost = focus.focused === NULL_ENTITY || focus.focused === chooser || !this.entityManager.exists(focus.focused);
        if (lost && target !== NULL_ENTITY && this.entityManager.exists(target)) focus.focus(target, focus.focusVisible);
    }
}
