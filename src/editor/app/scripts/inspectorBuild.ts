import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiFoldout, UiLayout} from "@jsengine/engine/ui";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import type {ComponentCommands} from "../../model/componentCommands";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {workspaceFieldCommit} from "../../model/inspectorFieldCommit";
import {isEditableComponent} from "../../model/inspectorSelection";
import {fieldValuesOf} from "../../model/multiSelection";
import type {SharedComponent} from "../../model/multiSelection";
import type {PrefabOverrideMarks} from "../../model/prefabOverrideMarks";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {drawerFor} from "./inspectorDrawers";
import {readOnlyDrawer} from "./textDrawers";
import {InspectorFieldBinding} from "./inspectorFieldBinding";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppInspectorLook} from "./editorAppLook";
import {textOf} from "./dialogTree";
import {
    componentEnabledField, componentToggleDrawer, disabledMenuButtonParts, editableFieldTooltip, fieldLabelParts, fieldRowLabelParts, fieldRowLayout, foldoutLabelOf, menuButtonParts, NO_FIELDS_TEXT, overrideMarkerParts, rowLayout,
} from "./inspectorFoldoutParts";
import {componentMarkText, fieldLabelColor} from "./inspectorOverrideMarks";
import type {EditorAppInspectorPanel} from "./inspectorPanelState";
import {workspaceInspectorServices} from "./inspectorServices";
import type {InspectorServices} from "./inspectorServices";

const NO_BADGE: readonly Entity[] = [];

function paddedRow(layout: UiLayout, inspector: EditorAppInspectorLook): UiLayout {
    return Object.assign(layout, {paddingLeft: inspector.rowPaddingX, paddingRight: inspector.rowPaddingX});
}

export class InspectorFoldoutBuilder {
    private readonly services: InspectorServices;

    public constructor(private readonly world: World, private readonly buffer: EntityCommandBuffer, private readonly workspace: EditorWorkspace, private readonly panel: EditorAppInspectorPanel,
                       private readonly marks: PrefabOverrideMarks, componentCommands: ComponentCommands) {
        this.services = workspaceInspectorServices(workspace, buffer, panel.files.of(workspace), panel, componentCommands);
    }

    public build(list: Entity, component: SharedComponent): Entity {
        const {typeName} = component;
        const schema = this.workspace.schemas.get(typeName);
        const editable = isEditableComponent(component, schema), look = editorAppLookOf(this.world);
        const foldoutWidget = Object.assign(new UiFoldout(), {open: !this.panel.closedTypes.has(typeName), label: foldoutLabelOf(component, editable, look)});
        if (!editable && look.readOnlyBadgeOrNone !== undefined) foldoutWidget.titleForeground = look.note;
        const inspector = look.inspector;
        const foldoutLayout = Object.assign(new UiLayout(), {direction: "column", gap: inspector.rowGap, paddingBottom: inspector.foldoutPaddingBottom});
        const foldout = this.buffer.createEntity(`inspector.${typeName}`, [new Parent(list), foldoutWidget, foldoutLayout]);
        this.panel.foldoutTypes.set(foldout, typeName);
        if (!editable && look.readOnlyBadgeOrNone !== undefined) {
            foldoutWidget.trailing = this.readOnlyTrailing(foldout, component, look.readOnlyBadgeOrNone);
            this.buffer.addComponents(foldout, [new Children(foldoutWidget.trailing)]);
        }
        if (!editable || schema === undefined) return foldout;
        const enabledField = componentEnabledField(schema);
        const trailing = this.trailing(foldout, component, enabledField);
        foldoutWidget.trailing = trailing;
        const fields = schema.fields.filter(field => field !== enabledField);
        const empty = (): Entity => this.child(foldout, `inspector.${typeName}.empty`, [...fieldLabelParts(NO_FIELDS_TEXT, inspector.labelColumns), paddedRow(new UiLayout(), inspector)]);
        const rows = fields.length === 0 ? [empty()] : fields.map(field => this.row(foldout, component, field));
        this.buffer.addComponents(foldout, [new Children(trailing, ...rows)]);
        return foldout;
    }

    private trailing(foldout: Entity, component: SharedComponent, enabledField: EditorFieldDescription | undefined): Entity {
        const typeName = component.typeName, name = `inspector.${typeName}.trailing`;
        const trailing = this.child(foldout, name, [rowLayout(editorAppLookOf(this.world))]);
        const marker = this.child(trailing, `${name}.override`, overrideMarkerParts(componentMarkText(this.marks.componentOverridden(typeName))));
        this.panel.componentMarkers.set(marker, typeName);
        const items: Entity[] = [marker, ...this.inferredBadge(trailing, component)];
        const readOnly = this.workspace.readOnly;
        if (enabledField !== undefined && !readOnly) this.bind(component, enabledField, this.context(trailing, name, component, enabledField, items), componentToggleDrawer);
        const menu = this.child(trailing, `${name}.menu`, readOnly ? disabledMenuButtonParts(this.world) : menuButtonParts(this.world));
        if (!readOnly) this.panel.menuButtons.set(menu, typeName);
        this.buffer.addComponents(trailing, [new Children(...items, menu)]);
        return trailing;
    }

    private readOnlyTrailing(foldout: Entity, component: SharedComponent, badge: string): Entity {
        const name = `inspector.${component.typeName}.trailing`, look = editorAppLookOf(this.world);
        const trailing = this.child(foldout, name, [rowLayout(look)]);
        const inferred = this.inferredBadge(trailing, component);
        const shown = this.child(trailing, `${name}.readOnly`, [textOf(badge, look.note)]);
        const menu = this.child(trailing, `${name}.menu`, disabledMenuButtonParts(this.world));
        this.buffer.addComponents(trailing, [new Children(...inferred, shown, menu)]);
        return trailing;
    }

    private inferredBadge(trailing: Entity, component: SharedComponent): readonly Entity[] {
        const look = editorAppLookOf(this.world), badge = look.inferredBadgeOrNone;
        if (!component.inferred || badge === undefined) return NO_BADGE;
        return [this.child(trailing, `inspector.${component.typeName}.trailing.inferred`, [textOf(badge, look.warning)])];
    }

    private row(foldout: Entity, component: SharedComponent, field: EditorFieldDescription): Entity {
        const typeName = component.typeName, name = `inspector.${typeName}.${field.key}`;
        const look = editorAppLookOf(this.world);
        const row = this.child(foldout, name, [paddedRow(fieldRowLayout(this.world, field), look.inspector)]);
        const label = this.child(row, `${name}.label`, fieldRowLabelParts(field, look, {
            text: field.key,
            columns: look.inspector.labelColumns,
            tooltip: this.workspace.readOnly ? field.key : editableFieldTooltip(field, field.key),
            foreground: fieldLabelColor(this.world, this.marks.fieldKeys(typeName).has(field.key)),
        }));
        this.panel.fieldLabels.set(label, {typeName, key: field.key});
        const items = [label];
        this.bind(component, field, this.context(row, name, component, field, items), this.workspace.readOnly ? readOnlyDrawer : drawerFor);
        this.buffer.addComponents(row, [new Children(...items)]);
        return row;
    }

    private bind(component: SharedComponent, field: EditorFieldDescription, context: DrawerContext, create: (context: DrawerContext, values: readonly EditorFieldValue[]) => InspectorDrawer): void {
        const values = fieldValuesOf(component, field.key), workspace = this.workspace;
        const commit = workspaceFieldCommit(workspace, this.panel.entities, component.typeName, field.key, field);
        const binding = new InspectorFieldBinding(`${component.typeName}.${field.key}`, create(context, values), values, commit, {
            endGesture: coalesceKey => workspace.endGesture(coalesceKey),
            reportInvalid: message => workspace.notice("warn", message),
        });
        for (const widget of binding.drawer.widgets) this.panel.bindingsByWidget.set(widget, binding);
        this.panel.fields.push({typeName: component.typeName, key: field.key, binding});
    }

    private context(parent: Entity, name: string, component: SharedComponent, field: EditorFieldDescription, items: Entity[]): DrawerContext {
        const {workspace, panel} = this;
        return {
            world: this.world,
            field,
            inspected: {entities: panel.entities, typeName: component.typeName, key: field.key},
            rotations: panel.rotations,
            services: this.services,
            entityName: entity => workspace.summaryOf(entity)?.name,
            siblingValues: key => panel.shownFieldValues(component.typeName, key),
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
