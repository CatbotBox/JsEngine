import type {Component, Entity, World} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiButton, UiInteractable, UiLayout, UiModal, UiSize, UiText, uiTextMetricsOf, wrapTextLines} from "@jsengine/engine/ui";
import type {UiAlign, UiJustify, UiTextMetrics} from "@jsengine/engine/ui";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {UiTreeBuilder} from "./uiTreeBuilder";

export const DIALOG_BUTTON_GAP = 2;
export const DIALOG_ROW_GAP = 1;
export const NO_TEXT = "";

const FILL_WIDTH = 1;

const LINE_BREAK = "\n";

export function textOf(text: string, foreground: TextColor = TextColor.DEFAULT): UiText {
    return Object.assign(new UiText(), {text, foreground});
}

export function wrappedText(text: string, widthColumns: number, metrics: UiTextMetrics): string {
    return wrapTextLines(text, widthColumns, metrics).join(LINE_BREAK);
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

export function wrappedTextParts(text: string, widthColumns: number, metrics: UiTextMetrics, foreground: TextColor = TextColor.DEFAULT): Component[] {
    return [textOf(wrappedText(text, widthColumns, metrics), foreground), fixedWidth(widthColumns)];
}

export function buttonParts(text: string): Component[] {
    return [new UiButton(), textOf(text)];
}

export function showText(world: World, entity: Entity, text: string): void {
    const shown = world.entityManager.getComponent<UiText>(entity, UiText);
    if (shown !== undefined && shown.text !== text) shown.text = text;
}

export function showWrappedText(world: World, entity: Entity, text: string, widthColumns: number): void {
    showText(world, entity, wrappedText(text, widthColumns, uiTextMetricsOf(world)));
}

export function showDisabled(world: World, entity: Entity, disabled: boolean): void {
    const interactable = world.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
    if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
}

export function showEnabled(world: World, entity: Entity, enabled: boolean): void {
    const entityManager = world.entityManager;
    if (entityManager.exists(entity) && entityManager.isEnabled(entity) !== enabled) entityManager.setEnabledState(entity, enabled);
}

export class DialogTree extends UiTreeBuilder {
    public readonly modal: Entity;
    public readonly dialog: Entity;
    public readonly look: EditorAppLook;
    public readonly metrics: UiTextMetrics;

    public constructor(world: World, name: string, title: string, modal: UiModal = new UiModal()) {
        super(world, name);
        this.look = editorAppLookOf(world);
        this.metrics = uiTextMetricsOf(world);
        this.modal = this.buffer.createEntity(name, [modal]);
        this.dialog = this.add(this.modal, "dialog", [new UiBox(), columnLayout(DIALOG_ROW_GAP)]);
        this.add(this.dialog, "title", [textOf(title)]);
    }
}

export function labeledRow(tree: UiTreeBuilder, parent: Entity, name: string, label: string, labelWidth: number, control: readonly Component[]): Entity {
    const row = tree.add(parent, `${name}Row`, [rowLayout(DIALOG_ROW_GAP)]);
    tree.add(row, `${name}Label`, [textOf(label), fixedWidth(labelWidth)]);
    return tree.add(row, name, control);
}
