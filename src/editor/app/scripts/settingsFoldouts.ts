import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {Children} from "@jsengine/engine/translation";
import {UiFoldout, UiInteractable, UiLayout, UiTooltip} from "@jsengine/engine/ui";
import type {EditorFieldDescription, EditorResourceDetails} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {REMOVE_RESOURCE_TEXT, resourceLookOf} from "../../model/settingsLooks";
import type {ResourceLook} from "../../model/settingsLooks";
import type {SettingsResources} from "../../model/settingsResources";
import {showDisabled, showText, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {FieldFormBuilder} from "./fieldFormBuilder";
import {plainButton, widgetOf} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";
import type {EditorAppSettingsPanel} from "./settingsPanelState";

const RESOURCE_FOLDOUT_PREFIX = "resource:";
const OPEN_BY_DEFAULT = true;

function tooltipOf(text: string): UiTooltip {
    return Object.assign(new UiTooltip(), {text});
}

function resourceCommit(resources: SettingsResources, typeName: string, field: EditorFieldDescription): FieldValueCommit {
    return async (_before, after, coalesceKey) => {
        const value = after[0];
        if (value === undefined) return undefined;
        const result = await resources.setField(typeName, field.key, value as SceneJsonValue, coalesceKey);
        return result === undefined ? undefined : [result.value];
    };
}

export function showResourceLook(world: World, panel: EditorAppSettingsPanel, typeName: string, look: ResourceLook): void {
    const trailing = panel.trailing.get(typeName);
    if (trailing === undefined) return;
    showText(world, trailing.source, look.source);
    showText(world, trailing.badge, look.badge);
    showDisabled(world, trailing.remove, !look.removable);
    const tooltip = widgetOf(world, trailing.remove, UiTooltip);
    if (tooltip !== undefined && tooltip.text !== look.removeTitle) tooltip.text = look.removeTitle;
}

export class SettingsFoldoutBuilder {
    private readonly builder: FieldFormBuilder;

    public constructor(private readonly world: World, private readonly workspace: EditorWorkspace, private readonly panel: EditorAppSettingsPanel, private readonly resources: SettingsResources) {
        this.builder = new FieldFormBuilder(world, commandBufferOf(world), workspace, panel.form);
    }

    public build(list: Entity, details: EditorResourceDetails): Entity | undefined {
        const description = this.workspace.resourceSchemas.get(details.typeName);
        if (description === undefined) return undefined;
        const typeName = details.typeName, name = `settings.${typeName}`, path = RESOURCE_FOLDOUT_PREFIX + typeName;
        const form = this.panel.form;
        const foldoutWidget = Object.assign(new UiFoldout(), {open: form.openPaths.get(path) ?? OPEN_BY_DEFAULT, label: typeName});
        const foldout = this.builder.child(list, name, [foldoutWidget, Object.assign(new UiLayout(), {direction: "column"})]);
        form.nestedFoldouts.set(foldout, path);
        foldoutWidget.trailing = this.trailing(foldout, name, details);
        const rows = this.builder.rows(foldout, name, {
            typeName,
            fields: description.fields,
            valuesOf: key => details.fields[key] === undefined ? [] : [details.fields[key]],
            commitOf: field => resourceCommit(this.resources, typeName, field),
        });
        commandBufferOf(this.world).addComponents(foldout, [new Children(foldoutWidget.trailing, ...rows)]);
        this.panel.dataAssetPaths.set(typeName, details.dataAssetPath);
        return foldout;
    }

    private trailing(foldout: Entity, name: string, details: EditorResourceDetails): Entity {
        const look = resourceLookOf(details.typeName, details.dataAssetPath, this.workspace.mode);
        const trailing = this.builder.child(foldout, `${name}.trailing`, [rowLayout(editorAppLookOf(this.world))]);
        const note = editorAppLookOf(this.world).note;
        const source = this.builder.child(trailing, `${name}.source`, [textOf(look.source, note), tooltipOf(look.sourceTitle)]);
        const badge = this.builder.child(trailing, `${name}.badge`, [textOf(look.badge, note), tooltipOf(look.badgeTitle)]);
        const remove = this.builder.child(trailing, `${name}.remove`, [plainButton(), textOf(REMOVE_RESOURCE_TEXT), Object.assign(new UiInteractable(), {disabled: !look.removable}), tooltipOf(look.removeTitle)]);
        commandBufferOf(this.world).addComponents(trailing, [new Children(source, badge, remove)]);
        this.panel.trailing.set(details.typeName, {source, badge, remove});
        this.panel.removeButtons.set(remove, details.typeName);
        return trailing;
    }
}
