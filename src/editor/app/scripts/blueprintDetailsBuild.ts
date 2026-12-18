import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import type {UiTextWrap} from "@jsengine/engine/ui";
import type {BlueprintCanvasController} from "../../model/blueprints";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {buttonParts, fillWidth, rowLayout, textOf} from "./dialogTree";
import type {EditorAppLook} from "./editorAppLook";
import type {FieldForm} from "./fieldForm";
import type {FieldFormBuilder} from "./fieldFormBuilder";

export interface BlueprintDetailsBuild {
    readonly world: World;
    readonly buffer: EntityCommandBuffer;
    readonly builder: FieldFormBuilder;
    readonly form: FieldForm;
    readonly look: EditorAppLook;
    readonly canvas: BlueprintCanvasController;
    readonly workspace: EditorWorkspace;
    readonly buttons: Map<Entity, () => void>;
    readonly refreshers: (() => void)[];
}

const WORD_WRAP: UiTextWrap = "word";

export function detailsText(build: BlueprintDetailsBuild, parent: Entity, name: string, text: string, color: TextColor = build.look.text): Entity {
    return build.builder.child(parent, name, [Object.assign(new UiText(), {text, foreground: color, wrap: WORD_WRAP}), fillWidth()]);
}

export function detailsLine(build: BlueprintDetailsBuild, parent: Entity, name: string, text: string, color: TextColor = build.look.text): Entity {
    return build.builder.child(parent, name, [textOf(text, color)]);
}

export function detailsButton(build: BlueprintDetailsBuild, parent: Entity, name: string, label: string, action: () => void): Entity {
    const button = build.builder.child(parent, name, buttonParts(label));
    build.buttons.set(button, action);
    return button;
}

export function detailsRowWithButton(build: BlueprintDetailsBuild, parent: Entity, name: string, text: string, label: string, action: () => void): Entity {
    const row = build.builder.child(parent, name, [rowLayout(build.look.inspector.columnGap), fillWidth()]);
    const shown = build.builder.child(row, `${name}.text`, [Object.assign(textOf(text), {overflow: "ellipsis"}), fillWidth()]);
    build.buffer.addComponents(row, [new Children(shown, detailsButton(build, row, `${name}.button`, label, action))]);
    return row;
}
