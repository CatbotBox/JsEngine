import type {Entity} from "@jsengine/engine/core";
import type {FileFact} from "../../model/fileFacts";
import {fillWidth, fixedWidth, rowLayout, textOf} from "./dialogTree";
import type {EditorAppLook} from "./editorAppLook";
import type {EditorAppSystemsLook} from "./systemsLook";
import type {UiTreeBuilder} from "./uiTreeBuilder";

export function addFileFactRows(tree: UiTreeBuilder, parent: Entity, facts: readonly FileFact[], look: EditorAppLook, spacing: EditorAppSystemsLook): Entity[] {
    return facts.map(([label, value]) => {
        const row = tree.add(parent, `fact${label}`, [rowLayout(spacing.inspectorColumnGap), fillWidth()]);
        tree.add(row, `fact${label}Label`, [textOf(label, look.note), fixedWidth(spacing.inspectorLabelWidth)]);
        return tree.add(row, `fact${label}Value`, [Object.assign(textOf(value, look.text), {overflow: "ellipsis"}), fillWidth()]);
    });
}
