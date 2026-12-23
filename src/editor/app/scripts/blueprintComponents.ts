import type {Component, ComponentCtor} from "@jsengine/engine/core";
import {EditorAppComponent} from "./editorAppComponent";

export class EditorAppBlueprintView extends EditorAppComponent {
}

export class EditorAppBlueprintTabs extends EditorAppComponent {
}

export class EditorAppBlueprintEmpty extends EditorAppComponent {
}

export class EditorAppBlueprintGraphs extends EditorAppComponent {
}

export class EditorAppBlueprintCanvas extends EditorAppComponent {
}

export class EditorAppBlueprintNodes extends EditorAppComponent {
}

export class EditorAppBlueprintOverlay extends EditorAppComponent {
}

export class EditorAppBlueprintLiterals extends EditorAppComponent {
}

export class EditorAppBlueprintLiteral extends EditorAppComponent {
    public node = "";
    public pin = "";
}

export class EditorAppBlueprintSetting extends EditorAppComponent {
    public node = "";
    public setting = "";
}

export class EditorAppBlueprintPalette extends EditorAppComponent {
}

export class EditorAppBlueprintStatus extends EditorAppComponent {
}

export class EditorAppBlueprintDetails extends EditorAppComponent {
}

export const BLUEPRINT_VIEW_COMPONENTS: readonly ComponentCtor<Component>[] = [
    EditorAppBlueprintView, EditorAppBlueprintTabs, EditorAppBlueprintEmpty, EditorAppBlueprintGraphs, EditorAppBlueprintCanvas, EditorAppBlueprintNodes, EditorAppBlueprintOverlay, EditorAppBlueprintLiterals, EditorAppBlueprintPalette,
    EditorAppBlueprintStatus,
];
