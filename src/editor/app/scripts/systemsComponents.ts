import {Component} from "@jsengine/engine/core";

const EDITOR_CATEGORY = "Editor";
const NO_SYSTEM = "";

export class EditorAppSystemTree extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppSystemsPlaceholder extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppSystemRowState extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppSystemRowTiming extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppEntitySystems extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppEntitySystemsPlaceholder extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppEntitySystemsHeading extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppSystemInspector extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppInspectorEntityParts extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppSystemLink extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public system = NO_SYSTEM;
}
