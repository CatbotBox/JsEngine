import type {Component, Entity, World} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UiButton, UiFoldout, UiLayout, UiTooltip} from "@jsengine/engine/ui";
import type {EditorFieldDescription, EditorFieldValue} from "../../editorProtocol";
import {detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {enumDrawer, toggleDrawer} from "./choiceDrawers";
import {fillWidth, showText, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {FieldRowsSource} from "./fieldFormBuilder";
import {fieldButton, plainButton} from "./inspectorDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";
import {pickerDrawer} from "./pickerDrawer";
import type {PickerChoice} from "./pickerDrawer";
import {noOutline} from "./windowBoxPaints";

export type DetailsSectionAdd =
    | {readonly kind: "action", run(): void}
    | {readonly kind: "pick", readonly typeName: string, readonly placeholder: string, choices(): readonly string[], add(name: string): void};

export interface DetailsSection {
    readonly key: string;
    readonly heading: string;
    readonly addOrNone: DetailsSectionAdd | undefined;
}

export interface DetailsListItem {
    readonly name: string;
    readonly text: string;

    remove(): void;

    currentText?(): string | undefined;
}

export const SECTION_ADD_TEXT = "+ Add";
export const ADD_LISTED_KEY = "add";
export const REMOVE_ITEM_TOOLTIP_PREFIX = "Remove ";
export const SECTION_PATH_PREFIX = "blueprintSection:";

const OPEN_BY_DEFAULT = true;
const NO_NAME = "";
const NO_PADDING_Y = 0;
const ADD_PICKER_WIDGET = "picker";
const ADD_FIELD: EditorFieldDescription = {key: ADD_LISTED_KEY, kind: "string", nullable: false};
const WORD_BREAK = /([a-z0-9])([A-Z])/g;
const TOGGLE_WIDGET = "boolean";
const NO_TOGGLE_LABEL = "";

export function sectionName(key: string): string {
    return `section.${key}`;
}

export function sentenceCaseOf(key: string): string {
    const words = key.replace(WORD_BREAK, "$1 $2").toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

export function detailsButtonParts(build: BlueprintDetailsBuild, text: string): Component[] {
    const look = build.look;
    const button = look.blueprint.details.buttonShape === "framed" ? Object.assign(new UiButton(), {paddingX: look.inspector.pickPaddingX, paddingY: NO_PADDING_Y}) : plainButton();
    return [button, textOf(text)];
}

export function compactButton(build: BlueprintDetailsBuild, parent: Entity, name: string, text: string, action: () => void): Entity {
    const button = build.builder.child(parent, name, detailsButtonParts(build, text));
    build.buttons.set(button, action);
    return button;
}

export function buildButtonRow(build: BlueprintDetailsBuild, parent: Entity, name: string, text: string, action: () => void): Entity {
    const row = build.builder.child(parent, `${name}.row`, [rowLayout(build.look)]);
    build.buffer.addComponents(row, [new Children(compactButton(build, row, name, text, action))]);
    return row;
}

function pickChoicesOf(add: Extract<DetailsSectionAdd, {kind: "pick"}>): Promise<readonly PickerChoice[]> {
    return Promise.resolve(add.choices().map(name => ({label: name, value: name})));
}

export function buildAdd(build: BlueprintDetailsBuild, parent: Entity, name: string, add: DetailsSectionAdd): Entity[] {
    if (add.kind === "action") return [compactButton(build, parent, name, SECTION_ADD_TEXT, () => add.run())];
    return build.builder.control(parent, name, {
        typeName: add.typeName,
        fields: [ADD_FIELD],
        valuesOf: () => [NO_NAME],
        commitOf: () => async (_before, after) => {
            const chosen = after[0];
            if (typeof chosen === "string" && chosen !== NO_NAME) add.add(chosen);
            return undefined;
        },
        endGesture: coalesceKey => build.canvas.editor.endGesture(coalesceKey),
        drawerOf: (context, values) => pickerDrawer(context, {placeholder: add.placeholder, labelOf: () => SECTION_ADD_TEXT, choices: () => pickChoicesOf(add)}, values, ADD_PICKER_WIDGET,
            detailsButtonParts(build, SECTION_ADD_TEXT)),
    }, ADD_FIELD);
}

export function buildSection(build: BlueprintDetailsBuild, parent: Entity, section: DetailsSection, body: (content: Entity) => readonly Entity[]): Entity {
    const {builder, form, look, buffer} = build, inspector = look.inspector, path = SECTION_PATH_PREFIX + section.key, name = sectionName(section.key);
    const widget = Object.assign(new UiFoldout(), {open: form.openPaths.get(path) ?? OPEN_BY_DEFAULT, label: section.heading});
    const foldout = builder.child(parent, name, [widget, Object.assign(new UiLayout(), {direction: "column"})]);
    form.nestedFoldouts.set(foldout, path);
    const content = builder.child(foldout, `${name}.body`, [Object.assign(new UiLayout(), {
        direction: "column",
        gap: inspector.rowGap,
        paddingLeft: inspector.rowPaddingX,
        paddingRight: inspector.rowPaddingX,
        paddingTop: inspector.rowGap,
        paddingBottom: look.blueprint.details.sectionGap,
    })]);
    buffer.addComponents(content, [new Children(...body(content))]);
    const add = section.addOrNone;
    if (add === undefined) {
        buffer.addComponents(foldout, [new Children(content)]);
        return foldout;
    }
    const trailing = widget.trailing = builder.child(foldout, `${name}.trailing`, [rowLayout(look)]);
    buffer.addComponents(trailing, [new Children(...buildAdd(build, trailing, `${name}.add`, add))]);
    buffer.addComponents(foldout, [new Children(trailing, content)]);
    return foldout;
}

export function buildListItem(build: BlueprintDetailsBuild, parent: Entity, item: DetailsListItem): Entity {
    const {builder, buffer, look} = build;
    const row = builder.child(parent, item.name, [rowLayout(look), fillWidth()]);
    const shown = builder.child(row, `${item.name}.text`, [Object.assign(textOf(item.text), {overflow: "ellipsis"}), fillWidth()]);
    const remove = builder.child(row, `${item.name}.button`, [plainButton(), textOf(look.glyphs.removeItem), noOutline(), Object.assign(new UiTooltip(), {text: REMOVE_ITEM_TOOLTIP_PREFIX + item.text})]);
    build.buttons.set(remove, () => item.remove());
    if (item.currentText !== undefined) build.refreshers.push(() => showText(build.world, shown, item.currentText?.() ?? item.text));
    buffer.addComponents(row, [new Children(shown, remove)]);
    return row;
}

export function buildListItems(build: BlueprintDetailsBuild, parent: Entity, name: string, items: readonly DetailsListItem[], emptyText: string): Entity[] {
    if (items.length === 0) return [detailsText(build, parent, `${name}.empty`, emptyText, build.look.note)];
    return items.map(item => buildListItem(build, parent, item));
}

export function buildListHeading(build: BlueprintDetailsBuild, parent: Entity, name: string, heading: string, add: DetailsSectionAdd): Entity {
    const {builder, buffer, look} = build;
    const row = builder.child(parent, `${name}.heading`, [rowLayout(look), fillWidth()]);
    const shown = builder.child(row, `${name}.headingText`, [Object.assign(textOf(heading, look.text), {overflow: "ellipsis"}), fillWidth()]);
    buffer.addComponents(row, [new Children(shown, ...buildAdd(build, row, `${name}.add`, add))]);
    return row;
}

export function fieldControlButton(world: World): UiButton {
    return Object.assign(fieldButton(world), {paddingY: editorAppLookOf(world).fieldPaddingY});
}

function rowDrawerOf(build: BlueprintDetailsBuild, context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer | undefined {
    const field = context.field, look = build.look;
    if (field.kind === "boolean") return toggleDrawer(context, values, TOGGLE_WIDGET, NO_TOGGLE_LABEL, [Object.assign(plainButton(), {paddingY: look.fieldPaddingY})]);
    return field.kind === "enum" ? enumDrawer(context, field.enumNames, values, [fieldControlButton(build.world), fillWidth()]) : undefined;
}

export function detailsRows(build: BlueprintDetailsBuild, parent: Entity, name: string, source: FieldRowsSource): Entity[] {
    return build.builder.rows(parent, name, {
        ...source,
        labelOrNoneOf: field => source.labelOrNoneOf === undefined ? sentenceCaseOf(field.key) : source.labelOrNoneOf(field),
        drawerOf: (context, values) => source.drawerOf?.(context, values) ?? rowDrawerOf(build, context, values),
    });
}
