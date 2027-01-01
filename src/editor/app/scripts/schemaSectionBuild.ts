import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UiButton, UiFoldout, UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import type {UiText} from "@jsengine/engine/ui";
import type {SchemaAction, SchemaLine, SchemaSectionView} from "../../model/schemaSections";
import type {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import {columnLayout, fixedWidth, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import type {FieldFormBuilder} from "./fieldFormBuilder";
import {fieldButton} from "./inspectorDrawer";
import {disabledMenuButtonParts, fieldLabelParts, menuButtonParts, rowLayout} from "./inspectorFoldoutParts";

export type SchemaEditing = "allowed" | "readOnly";

const FOLDOUT_GAP = 0;
const SECTION_NAME_PREFIX = "dataAssets.";
const INDENT_COLUMNS_PER_DEPTH = 2;
const NO_PADDING_Y = 0;
const NAME_COLUMNS = 24;
const TYPE_COLUMNS = 24;
const ELLIPSIS: Partial<UiText> = {overflow: "ellipsis"};

export function schemaFoldoutPath(section: SchemaSectionView): string {
    return SECTION_NAME_PREFIX + section.title;
}

export class SchemaSectionBuilder {
    private readonly look: EditorAppLook;
    private readonly disabled: boolean;

    public constructor(private readonly world: World, private readonly builder: FieldFormBuilder, private readonly state: EditorAppDataAssetsPanel, editing: SchemaEditing) {
        this.look = editorAppLookOf(world);
        this.disabled = editing === "readOnly";
    }

    public section(parent: Entity, view: SchemaSectionView, openByDefault: boolean): Entity {
        const {builder, look, state} = this;
        const path = schemaFoldoutPath(view), form = state.form;
        const widget = Object.assign(new UiFoldout(), {open: form.openPaths.get(path) ?? openByDefault, label: view.title});
        const foldout = builder.child(parent, path, [widget, columnLayout(FOLDOUT_GAP)]);
        form.nestedFoldouts.set(foldout, path);
        const trailing = widget.trailing = builder.child(foldout, `${path}.trailing`, [rowLayout(look)]);
        this.adopt(trailing, [this.addButton(trailing, `${path}.add`, view)]);
        const lines = view.lines.length === 0 ? [builder.child(foldout, `${path}.empty`, [textOf(view.emptyText, look.note)])] : view.lines.map(line => this.line(foldout, line));
        this.adopt(foldout, [trailing, ...lines]);
        return foldout;
    }

    private addButton(trailing: Entity, name: string, view: SchemaSectionView): Entity {
        const button = Object.assign(new UiButton(), {paddingX: this.look.inspector.pickPaddingX, paddingY: NO_PADDING_Y});
        const add = this.builder.child(trailing, name, [button, textOf(view.add.label), Object.assign(new UiInteractable(), {disabled: this.disabled}), Object.assign(new UiTooltip(), {text: view.add.title})]);
        this.state.schemaButtons.set(add, {action: view.add, foldoutPath: schemaFoldoutPath(view)});
        return add;
    }

    private line(foldout: Entity, line: SchemaLine): Entity {
        const {builder, look, state, world} = this;
        const name = SECTION_NAME_PREFIX + line.fieldPath, indent = line.depth * INDENT_COLUMNS_PER_DEPTH;
        const row = builder.child(foldout, name, [Object.assign(rowLayout(look), {paddingLeft: look.inspector.rowPaddingX + indent}), new UiInteractable()]);
        const key = builder.child(row, `${name}.key`, [...fieldLabelParts(line.name, NAME_COLUMNS - indent), Object.assign(new UiTooltip(), {text: line.fieldPath})]);
        const type = builder.child(row, `${name}.type`, this.typeParts(line));
        const menu = builder.child(row, `${name}.menu`, this.disabled ? disabledMenuButtonParts(world) : menuButtonParts(world));
        if (line.retypeOrNone !== undefined && !this.disabled) state.schemaButtons.set(type, {action: line.retypeOrNone});
        if (!this.disabled) {
            state.schemaMenuButtons.set(menu, line);
            state.schemaRows.set(row, line);
        }
        this.adopt(row, [key, type, menu]);
        return row;
    }

    private typeParts(line: SchemaLine) {
        const retype: SchemaAction | undefined = line.retypeOrNone;
        if (retype === undefined || this.disabled) return [textOf(line.typeLabel, this.look.note), fixedWidth(TYPE_COLUMNS)];
        return [fieldButton(this.world), Object.assign(textOf(line.typeLabel), ELLIPSIS), fixedWidth(TYPE_COLUMNS), Object.assign(new UiTooltip(), {text: retype.title})];
    }

    private adopt(parent: Entity, children: readonly Entity[]): void {
        commandBufferOf(this.world).addComponents(parent, [new Children(...children)]);
    }
}
