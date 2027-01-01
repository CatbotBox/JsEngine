import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import type {FieldForm} from "./fieldForm";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {drawerFor} from "./inspectorDrawers";
import {InspectorFieldBinding} from "./inspectorFieldBinding";
import {editorAppLookOf} from "./editorAppLook";
import {editableFieldTooltip, fieldLabelParts, fieldRowLabelParts, fieldRowLayout, NO_FIELDS_TEXT} from "./inspectorFoldoutParts";
import {workspaceInspectorServices} from "./inspectorServices";
import type {InspectorServices} from "./inspectorServices";

export interface FieldRowsSource {
    readonly typeName: string;
    readonly fields: readonly EditorFieldDescription[];
    readonly emptyText?: string;

    valuesOf(key: string): readonly EditorFieldValue[];

    commitOf(field: EditorFieldDescription): FieldValueCommit;

    endGesture?(coalesceKey: string): void;

    labelOrNoneOf?(field: EditorFieldDescription): string | undefined;

    drawerOf?(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer | undefined;
}

const NO_ENTITIES: readonly Entity[] = [];

export class FieldFormBuilder {
    private readonly services: InspectorServices;
    private readonly labelColumns: number;

    public constructor(private readonly world: World, private readonly buffer: EntityCommandBuffer, private readonly workspace: EditorWorkspace, private readonly form: FieldForm,
                       labelColumnsOrNone?: number) {
        this.services = workspaceInspectorServices(workspace, buffer, form.files.of(workspace), form);
        this.labelColumns = labelColumnsOrNone ?? editorAppLookOf(world).inspector.labelColumns;
    }

    public rows(parent: Entity, name: string, source: FieldRowsSource): Entity[] {
        if (source.fields.length === 0) return [this.child(parent, `${name}.empty`, fieldLabelParts(source.emptyText ?? NO_FIELDS_TEXT, this.labelColumns))];
        return source.fields.map(field => this.row(parent, `${name}.${field.key}`, source, field));
    }

    public control(parent: Entity, name: string, source: FieldRowsSource, field: EditorFieldDescription): Entity[] {
        const items: Entity[] = [];
        this.bind(parent, name, source, field, items);
        return items;
    }

    public child(parent: Entity, name: string, components: readonly Component[]): Entity {
        return this.buffer.createEntity(name, [new Parent(parent), ...components]);
    }

    private row(parent: Entity, name: string, source: FieldRowsSource, field: EditorFieldDescription): Entity {
        const row = this.child(parent, name, [fieldRowLayout(this.world, field)]);
        const label = source.labelOrNoneOf === undefined ? field.key : source.labelOrNoneOf(field);
        const items = label === undefined ? [] : [this.child(row, `${name}.label`, fieldRowLabelParts(field, editorAppLookOf(this.world), {text: label, columns: this.labelColumns, tooltip: editableFieldTooltip(field, label)}))];
        this.bind(row, name, source, field, items);
        this.buffer.addComponents(row, [new Children(...items)]);
        return row;
    }

    private bind(parent: Entity, name: string, source: FieldRowsSource, field: EditorFieldDescription, items: Entity[]): void {
        const {workspace, form} = this;
        const values = source.valuesOf(field.key);
        const context: DrawerContext = {
            world: this.world,
            field,
            inspected: {entities: NO_ENTITIES, typeName: source.typeName, key: field.key},
            rotations: form.rotations,
            services: this.services,
            entityName: entity => workspace.summaryOf(entity)?.name,
            siblingValues: key => form.valuesOf(source.typeName, key),
            spawn: (widgetName, components) => {
                const widget = this.child(parent, `${name}.${widgetName}`, components);
                items.push(widget);
                return widget;
            },
        };
        form.bind(source.typeName, field.key, new InspectorFieldBinding(`${source.typeName}.${field.key}`, source.drawerOf?.(context, values) ?? drawerFor(context, values), values, source.commitOf(field), {
            endGesture: coalesceKey => source.endGesture === undefined ? workspace.endGesture(coalesceKey) : source.endGesture(coalesceKey),
            reportInvalid: message => workspace.notice("warn", message),
        }));
    }
}
