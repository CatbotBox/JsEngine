import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiFoldout, UiLayout} from "@jsengine/engine/ui";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {workspaceFieldCommit} from "../../model/inspectorFieldCommit";
import {isEditableComponent} from "../../model/inspectorSelection";
import {fieldValuesOf} from "../../model/multiSelection";
import type {SharedComponent} from "../../model/multiSelection";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {drawerFor} from "./inspectorDrawers";
import {InspectorFieldBinding} from "./inspectorFieldBinding";
import {componentEnabledField, componentToggleDrawer, fieldLabelParts, foldoutLabelOf, menuButtonParts, NO_FIELDS_TEXT, rowLayout} from "./inspectorFoldoutParts";
import type {EditorAppInspectorPanel} from "./inspectorPanelState";

export class InspectorFoldoutBuilder {
    public constructor(private readonly world: World, private readonly buffer: EntityCommandBuffer, private readonly workspace: EditorWorkspace, private readonly panel: EditorAppInspectorPanel) {
    }

    public build(list: Entity, component: SharedComponent): Entity {
        const {typeName} = component;
        const schema = this.workspace.schemas.get(typeName);
        const editable = isEditableComponent(component, schema);
        const foldoutWidget = Object.assign(new UiFoldout(), {open: !this.panel.closedTypes.has(typeName), label: foldoutLabelOf(component, editable)});
        const foldout = this.buffer.createEntity(`inspector.${typeName}`, [new Parent(list), foldoutWidget, Object.assign(new UiLayout(), {direction: "column"})]);
        this.panel.foldoutTypes.set(foldout, typeName);
        if (!editable || schema === undefined) return foldout;
        const enabledField = componentEnabledField(schema);
        const trailing = this.trailing(foldout, component, enabledField);
        foldoutWidget.trailing = trailing;
        const fields = schema.fields.filter(field => field !== enabledField);
        const rows = fields.length === 0 ? [this.child(foldout, `inspector.${typeName}.empty`, fieldLabelParts(NO_FIELDS_TEXT))] : fields.map(field => this.row(foldout, component, field));
        this.buffer.addComponents(foldout, [new Children(trailing, ...rows)]);
        return foldout;
    }

    private trailing(foldout: Entity, component: SharedComponent, enabledField: EditorFieldDescription | undefined): Entity {
        const name = `inspector.${component.typeName}.trailing`;
        const trailing = this.child(foldout, name, [rowLayout()]);
        const items: Entity[] = [];
        if (enabledField !== undefined) this.bind(component, enabledField, this.context(trailing, name, component, enabledField, items), componentToggleDrawer);
        const menu = this.child(trailing, `${name}.menu`, menuButtonParts());
        this.panel.menuButtons.set(menu, component.typeName);
        this.buffer.addComponents(trailing, [new Children(...items, menu)]);
        return trailing;
    }

    private row(foldout: Entity, component: SharedComponent, field: EditorFieldDescription): Entity {
        const name = `inspector.${component.typeName}.${field.key}`;
        const row = this.child(foldout, name, [rowLayout()]);
        const items = [this.child(row, `${name}.label`, fieldLabelParts(field.key))];
        this.bind(component, field, this.context(row, name, component, field, items), drawerFor);
        this.buffer.addComponents(row, [new Children(...items)]);
        return row;
    }

    private bind(component: SharedComponent, field: EditorFieldDescription, context: DrawerContext, create: (context: DrawerContext, values: readonly EditorFieldValue[]) => InspectorDrawer): void {
        const values = fieldValuesOf(component, field.key);
        const workspace = this.workspace;
        const commit = workspaceFieldCommit(workspace, this.panel.entities, component.typeName, field.key, field);
        const binding = new InspectorFieldBinding(`${component.typeName}.${field.key}`, create(context, values), values, commit, {
            endGesture: coalesceKey => workspace.endGesture(coalesceKey),
            reportInvalid: message => workspace.notice("warn", message),
        });
        for (const widget of binding.drawer.widgets) this.panel.bindingsByWidget.set(widget, binding);
        this.panel.fields.push({typeName: component.typeName, key: field.key, binding});
    }

    private context(parent: Entity, name: string, component: SharedComponent, field: EditorFieldDescription, items: Entity[]): DrawerContext {
        const workspace = this.workspace;
        return {
            world: this.world,
            field,
            inspected: {entities: this.panel.entities, typeName: component.typeName, key: field.key},
            rotations: this.panel.rotations,
            entityName: entity => workspace.summaryOf(entity)?.name,
            spawn: (widgetName, components) => {
                const widget = this.child(parent, `${name}.${widgetName}`, components);
                items.push(widget);
                return widget;
            },
        };
    }

    private child(parent: Entity, name: string, components: readonly Component[]): Entity {
        return this.buffer.createEntity(name, [new Parent(parent), ...components]);
    }
}
