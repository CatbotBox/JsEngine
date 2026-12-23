import type {Component, Entity, World} from "../../core";
import {componentOf, fixedWidth} from "../../testing/uiTestRig";
import {UiFocus} from "../input/uiFocus";
import {UiTextField} from "./uiTextField";
import {fieldEditing} from "./uiTextFieldEditing";
import {UiTextFieldState} from "./uiTextFieldState";

const FIELD_WIDTH = 10;

export interface FieldOptions {
    readonly text?: string;
    readonly selectOnFocus?: boolean;
    readonly maxLength?: number;
    readonly width?: number;
    readonly extra?: readonly Component[];
}

export function createField(world: World, name: string, options: FieldOptions = {}): Entity {
    const textField = new UiTextField();
    textField.text = options.text ?? "";
    textField.selectOnFocus = options.selectOnFocus ?? textField.selectOnFocus;
    textField.maxLength = options.maxLength ?? textField.maxLength;
    return world.entityManager.createEntity(name, [textField, fixedWidth(options.width ?? FIELD_WIDTH), ...(options.extra ?? [])]);
}

export function textOf(world: World, field: Entity): string {
    return componentOf(world.entityManager, field, UiTextField).text;
}

export function selectionOf(world: World, field: Entity): [number, number] {
    const editing = fieldEditing(componentOf(world.entityManager, field, UiTextFieldState));
    return [editing.anchor, editing.caret];
}

export function blurField(world: World): void {
    world.resources.get(UiFocus).blur();
    world.step();
}
