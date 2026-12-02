import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiBox, UiButton, UiInteractable, UiLayout, UiModal, UiSize, UiText, wrapTextLines} from "@jsengine/engine/ui";
import type {UiAlign, UiJustify} from "@jsengine/engine/ui";

export const DIALOG_BUTTON_GAP = 2;
export const DIALOG_ROW_GAP = 1;
export const PROBLEM_COLOR = TextColor.RED;
export const NOTE_COLOR = TextColor.BRIGHT_BLACK;
export const NO_TEXT = "";

const FILL_WIDTH = 1;

const LINE_BREAK = "\n";

export function textOf(text: string, foreground: TextColor = TextColor.DEFAULT): UiText {
    return Object.assign(new UiText(), {text, foreground});
}

export function wrappedText(text: string, widthColumns: number): string {
    return wrapTextLines(text, widthColumns).join(LINE_BREAK);
}

export function rowLayout(gap: number, justify: UiJustify = "start", align: UiAlign = "center"): UiLayout {
    return Object.assign(new UiLayout(), {direction: "row", gap, justify, align});
}

export function columnLayout(gap: number): UiLayout {
    return Object.assign(new UiLayout(), {direction: "column", gap});
}

export function fixedWidth(width: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width});
}

export function fillWidth(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", width: FILL_WIDTH});
}

export function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width, heightMode: "fixed", height});
}

export function wrappedTextParts(text: string, widthColumns: number, foreground: TextColor = TextColor.DEFAULT): Component[] {
    return [textOf(wrappedText(text, widthColumns), foreground), fixedWidth(widthColumns)];
}

export function buttonParts(text: string): Component[] {
    return [new UiButton(), textOf(text)];
}

export function showText(world: World, entity: Entity, text: string): void {
    const shown = world.entityManager.getComponent<UiText>(entity, UiText);
    if (shown !== undefined && shown.text !== text) shown.text = text;
}

export function showWrappedText(world: World, entity: Entity, text: string, widthColumns: number): void {
    showText(world, entity, wrappedText(text, widthColumns));
}

export function showDisabled(world: World, entity: Entity, disabled: boolean): void {
    const interactable = world.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
    if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
}

export function showEnabled(world: World, entity: Entity, enabled: boolean): void {
    const entityManager = world.entityManager;
    if (entityManager.exists(entity) && entityManager.isEnabled(entity) !== enabled) entityManager.setEnabledState(entity, enabled);
}

export class DialogTree {
    public readonly modal: Entity;
    public readonly dialog: Entity;
    private readonly _buffer: EntityCommandBuffer;
    private readonly _children = new Map<Entity, Entity[]>();

    public constructor(world: World, private readonly _name: string, title: string, modal: UiModal = new UiModal()) {
        this._buffer = commandBufferOf(world);
        this.modal = this._buffer.createEntity(_name, [modal]);
        this.dialog = this.add(this.modal, "dialog", [new UiBox(), columnLayout(DIALOG_ROW_GAP)]);
        this.add(this.dialog, "title", [textOf(title)]);
    }

    public add(parent: Entity, name: string, components: readonly Component[]): Entity {
        const entity = this._buffer.createEntity(`${this._name}.${name}`, [new Parent(parent), ...components]);
        const siblings = this._children.get(parent);
        if (siblings === undefined) this._children.set(parent, [entity]);
        else siblings.push(entity);
        return entity;
    }

    public labeled(parent: Entity, name: string, label: string, labelWidth: number, control: readonly Component[]): Entity {
        const row = this.add(parent, `${name}Row`, [rowLayout(DIALOG_ROW_GAP)]);
        this.add(row, `${name}Label`, [textOf(label), fixedWidth(labelWidth)]);
        return this.add(row, name, control);
    }

    public finish(): void {
        for (const [parent, children] of this._children) this._buffer.addComponents(parent, [new Children(...children)]);
    }
}
