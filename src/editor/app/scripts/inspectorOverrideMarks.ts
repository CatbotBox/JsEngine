import type {World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiText} from "@jsengine/engine/ui";
import type {PrefabOverrideMarks} from "../../model/prefabOverrideMarks";
import {editorAppLookOf} from "./editorAppLook";
import {widgetOf} from "./inspectorDrawer";
import type {EditorAppInspectorPanel} from "./inspectorPanelState";
import {PREFAB_COLOR} from "./prefabColor";

export const ADDED_COMPONENT_MARK = "+";

const NO_MARK = "";

export function fieldLabelColor(world: World, overridden: boolean): TextColor {
    return overridden ? PREFAB_COLOR : editorAppLookOf(world).fieldLabel;
}

export function componentMarkText(added: boolean): string {
    return added ? ADDED_COMPONENT_MARK : NO_MARK;
}

export function showOverrideMarks(world: World, panel: EditorAppInspectorPanel, marks: PrefabOverrideMarks): void {
    for (const [label, {typeName, key}] of panel.fieldLabels) {
        const text = widgetOf(world, label, UiText);
        const foreground = fieldLabelColor(world, marks.fieldKeys(typeName).has(key));
        if (text !== undefined && text.foreground !== foreground) text.foreground = foreground;
    }
    for (const [marker, typeName] of panel.componentMarkers) {
        const text = widgetOf(world, marker, UiText);
        const mark = componentMarkText(marks.componentOverridden(typeName));
        if (text !== undefined && text.text !== mark) text.text = mark;
    }
}
