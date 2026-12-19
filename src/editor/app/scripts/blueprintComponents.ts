import {Component} from "@jsengine/engine/core";
import type {ComponentCtor} from "@jsengine/engine/core";

const EDITOR_CATEGORY = "Editor";

export class EditorAppBlueprintView extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintTabs extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintEmpty extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintGraphs extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintCanvas extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintNodes extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintOverlay extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintLiterals extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintLiteral extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public node = "";
    public pin = "";
}

export class EditorAppBlueprintSetting extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public node = "";
    public setting = "";
}

export class EditorAppBlueprintPalette extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintStatus extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppBlueprintDetails extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export const BLUEPRINT_VIEW_COMPONENTS: readonly ComponentCtor<Component>[] = [
    EditorAppBlueprintView, EditorAppBlueprintTabs, EditorAppBlueprintEmpty, EditorAppBlueprintGraphs, EditorAppBlueprintCanvas, EditorAppBlueprintNodes, EditorAppBlueprintOverlay, EditorAppBlueprintLiterals, EditorAppBlueprintPalette,
    EditorAppBlueprintStatus,
];
