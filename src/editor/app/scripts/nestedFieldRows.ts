import type {Component, Entity} from "@jsengine/engine/core";
import {UiInteractable, UiText} from "@jsengine/engine/ui";
import type {UiLayout} from "@jsengine/engine/ui";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {editorAppLookOf} from "./editorAppLook";
import {plainButton} from "./inspectorDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {editableFieldTooltip, fieldRowLabelParts} from "./inspectorFoldoutParts";

export type DrawerFactory = (context: DrawerContext, values: readonly EditorFieldValue[]) => InspectorDrawer;

export interface NestedRowSpec {
    readonly under: Entity;
    readonly name: string;
    readonly label: string;
    readonly labelColumns: number;
    readonly field: EditorFieldDescription;
    readonly layout: UiLayout;
}

export interface NestedRow {
    readonly row: Entity;
    readonly drawer: InspectorDrawer;
    readonly items: Entity[];
}

export const PART_SEPARATOR = "/";

const NO_SIBLING_VALUES = undefined;
const LABEL_PART = "label";

export function partName(owner: string, part: string): string {
    return owner + PART_SEPARATOR + part;
}

export function foldoutPathOf(context: DrawerContext): string {
    return `${context.inspected.typeName}.${context.field.key}`;
}

export function nestedContext(parent: DrawerContext, field: EditorFieldDescription, row: Entity, rowName: string, items: Entity[]): DrawerContext {
    const services = parent.services;
    return {
        world: parent.world,
        field,
        inspected: {...parent.inspected, key: field.key},
        rotations: parent.rotations,
        services,
        entityName: entity => parent.entityName(entity),
        siblingValues: () => NO_SIBLING_VALUES,
        spawn: (widgetName, components) => {
            const widget = services.spawnUnder(row, partName(rowName, widgetName), components);
            items.push(widget);
            return widget;
        },
    };
}

export function spawnNestedRow(parent: DrawerContext, spec: NestedRowSpec, values: readonly EditorFieldValue[], create: DrawerFactory): NestedRow {
    const services = parent.services;
    const row = services.spawnUnder(spec.under, spec.name, [spec.layout]);
    const label = {text: spec.label, columns: spec.labelColumns, tooltip: editableFieldTooltip(spec.field, spec.field.key)};
    const items = [services.spawnUnder(row, partName(spec.name, LABEL_PART), fieldRowLabelParts(spec.field, editorAppLookOf(parent.world), label))];
    const drawer = create(nestedContext(parent, spec.field, row, spec.name, items), values);
    return {row, drawer, items};
}

export const BUTTON_ENABLED = false;

export function textButtonParts(text: string, disabled: boolean): readonly Component[] {
    return [plainButton(), Object.assign(new UiText(), {text}), Object.assign(new UiInteractable(), {disabled})];
}
