import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {MIXED_VALUE_TEXT, UiEvents, UiInteractable, UiText, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {entityHeaderOf, entityNameOfText, LOADING_TEXT, NO_SELECTION_TEXT} from "../../model/inspectorSelection";
import {EditorAppProject} from "./editorAppProject";
import {inspectionOf} from "./inspection";
import type {Inspection} from "./inspection";
import {EditorAppInspector, EditorAppInspectorEnabled, EditorAppInspectorHandle, EditorAppInspectorHeader, EditorAppInspectorName, EditorAppInspectorPlaceholder} from "./inspectorComponents";
import {focusedOrPressed, markedWidgetOf} from "./inspectorDrawer";
import {EditorAppInspectorPanel} from "./inspectorPanelState";
import {entitiesIncludingDisabled} from "./shownEntities";

export class EditorAppInspectorHeaderSystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppInspector]);
    private readonly _headers = this.createEntityQuery([EditorAppInspectorHeader]);
    private readonly _placeholders = this.createEntityQuery([EditorAppInspectorPlaceholder, UiText]);
    private readonly _toggles = this.createEntityQuery([EditorAppInspectorEnabled, UiToggle]);
    private readonly _names = this.createEntityQuery([EditorAppInspectorName, UiTextField]);
    private readonly _handles = this.createEntityQuery([EditorAppInspectorHandle, UiText]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        const panel = resources.getOrCreate(EditorAppInspectorPanel);
        const inspection = inspectionOf(workspace);
        const events = resources.tryGet(UiEvents);
        if (workspace !== undefined && !workspace.readOnly && events !== undefined && inspection.kind === "shown") this.applyEdits(events, workspace, inspection, panel);
        const buffer = commandBufferOf(this.world);
        if (workspace?.readOnly === true) this.disableEditing(buffer);
        const placeholderText = inspection.kind === "loading" ? LOADING_TEXT : NO_SELECTION_TEXT;
        this._placeholders.stream({write: {text: UiText}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, text}) => {
            this.showIf(buffer, entity, inspection.kind !== "shown");
            if (text.text === placeholderText) return Unchanged;
            text.text = placeholderText;
            return undefined;
        });
        this._headers.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => this.showIf(buffer, entity, inspection.kind === "shown"));
        if (inspection.kind === "shown") this.showHeader(inspection, panel);
    }

    private showHeader(inspection: Inspection, panel: EditorAppInspectorPanel): void {
        const header = entityHeaderOf(inspection.details, MIXED_VALUE_TEXT);
        this._toggles.stream({write: {toggle: UiToggle}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, toggle}) => {
            const on = header.enabled === true, mixed = header.enabled === undefined;
            if (focusedOrPressed(this.world, [entity]) || (toggle.on === on && toggle.mixed === mixed)) return Unchanged;
            toggle.on = on;
            toggle.mixed = mixed;
            return undefined;
        });
        this._names.stream({write: {field: UiTextField}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, field}) => {
            if (focusedOrPressed(this.world, [entity])) return Unchanged;
            panel.shownName = header.name;
            if (field.text === header.name && field.placeholder === header.namePlaceholder) return Unchanged;
            field.text = header.name;
            field.placeholder = header.namePlaceholder;
            return undefined;
        });
        this._handles.stream({write: {text: UiText}}, ENTITIES_INCLUDING_DISABLED).consume(({text}) => {
            if (text.text === header.handle) return Unchanged;
            text.text = header.handle;
            return undefined;
        });
    }

    private applyEdits(events: UiEvents, workspace: EditorWorkspace, inspection: Inspection, panel: EditorAppInspectorPanel): void {
        for (const change of events.of("change")) {
            const toggle = markedWidgetOf(this.world, change.target, EditorAppInspectorEnabled, UiToggle);
            if (toggle !== undefined) void workspace.setEnabled(inspection.entities, toggle.on);
        }
        for (const submit of events.of("submit")) {
            const field = markedWidgetOf(this.world, submit.target, EditorAppInspectorName, UiTextField);
            if (field === undefined || field.text === panel.shownName) continue;
            const name = entityNameOfText(field.text);
            for (const entity of inspection.entities) void workspace.rename(entity, name);
        }
    }

    private disableEditing(buffer: EntityCommandBuffer): void {
        const entityManager = this.entityManager;
        for (const entity of [...entitiesIncludingDisabled(this._toggles), ...entitiesIncludingDisabled(this._names)]) {
            const interactable = entityManager.getComponent<UiInteractable>(entity, UiInteractable);
            if (interactable === undefined) buffer.addComponents(entity, [Object.assign(new UiInteractable(), {disabled: true})]);
            else if (!interactable.disabled) interactable.disabled = true;
        }
    }

    private showIf(buffer: EntityCommandBuffer, entity: Entity, shown: boolean): void {
        if (this.entityManager.isEnabled(entity) !== shown) buffer.setEnabledState(entity, shown);
    }
}
