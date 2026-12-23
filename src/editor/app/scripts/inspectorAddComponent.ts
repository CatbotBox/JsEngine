import {ENTITIES_INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiPicker, UiEvents, UiPicker, UiPickerState} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {componentStep, pendingComponentOf, requiredStep, SEARCH_COMPONENTS_PLACEHOLDER, withRequiredValue} from "./addComponentSteps";
import type {AddComponentStep, PendingComponent} from "./addComponentSteps";
import {showDisabled} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {inspectionOf} from "./inspection";
import type {Inspection} from "./inspection";
import {EditorAppInspector, EditorAppInspectorAddComponent} from "./inspectorComponents";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppInspectorEditSystem} from "./inspectorEdits";
import {showIf} from "./shownEntities";

export class EditorAppInspectorAddComponentSystem extends EditorAppSystem {
    private readonly _lists = this.createEntityQuery([EditorAppInspector]);
    private readonly _buttons = this.createEntityQuery([EditorAppInspectorAddComponent, UiPicker]);
    private step: AddComponentStep | undefined = undefined;
    private pending: PendingComponent | undefined = undefined;
    private shownPopup: Entity = NULL_ENTITY;
    private stepPopup: Entity = NULL_ENTITY;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppInspectorEditSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const inspection = inspectionOf(workspace);
        const buttons: Entity[] = [];
        this._buttons.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => void buttons.push(entity));
        for (const button of buttons) {
            showIf(this.world, button, inspection.kind === "shown");
            showDisabled(this.world, button, workspace?.readOnly === true);
        }
        const events = resources.tryGet(UiEvents);
        if (workspace === undefined || inspection.kind !== "shown") return;
        for (const submit of events?.of("submit") ?? []) {
            if (buttons.includes(submit.target)) this.chosen(submit.target, workspace, inspection, submit.index);
        }
        for (const button of buttons) this.followPopup(button, workspace, inspection);
    }

    private followPopup(button: Entity, workspace: EditorWorkspace, inspection: Inspection): void {
        const popup = widgetOf(this.world, button, UiPickerState)?.popup ?? NULL_ENTITY;
        if (popup === NULL_ENTITY && this.pending !== undefined) this.finish(button);
        if (popup === NULL_ENTITY || popup === this.shownPopup) return;
        this.shownPopup = popup;
        if (popup === this.stepPopup) return;
        this.pending = undefined;
        this.show(button, componentStep(workspace, inspection.details));
        const schemas = workspace.schemas;
        void workspace.loadSchemas().then(() => {
            if (this.shownPopup === popup && this.pending === undefined && workspace.schemas !== schemas) this.show(button, componentStep(workspace, inspection.details));
        });
    }

    private chosen(button: Entity, workspace: EditorWorkspace, inspection: Inspection, index: number): void {
        const choice = this.step?.choices[index];
        const pending = typeof choice === "string" ? pendingComponentOf(workspace, choice, inspection.entities)
            : choice === undefined || this.pending === undefined ? undefined : withRequiredValue(this.pending, choice);
        this.finish(button);
        if (pending === undefined) return;
        if (pending.remaining.length === 0) {
            void workspace.addComponent(pending.entities, pending.typeName, pending.values);
            return;
        }
        const step = requiredStep(workspace, pending);
        if (step === undefined) {
            workspace.notice("warn", `${pending.typeName} needs an entity for ${pending.remaining[0].key}, and there is none to choose`);
            return;
        }
        this.pending = pending;
        this.show(button, step);
        openUiPicker(this.world, button);
        this.stepPopup = widgetOf(this.world, button, UiPickerState)?.popup ?? NULL_ENTITY;
    }

    private finish(button: Entity): void {
        this.pending = undefined;
        const picker = widgetOf(this.world, button, UiPicker);
        if (picker !== undefined) picker.placeholder = SEARCH_COMPONENTS_PLACEHOLDER;
    }

    private show(button: Entity, step: AddComponentStep): void {
        const picker = widgetOf(this.world, button, UiPicker);
        if (picker === undefined) return;
        this.step = step;
        picker.items = step.items;
        picker.placeholder = step.placeholder;
    }
}
