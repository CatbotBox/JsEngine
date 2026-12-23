import {EditorAppComponent} from "./editorAppComponent";

const NO_SYSTEM = "";

export class EditorAppSystemTree extends EditorAppComponent {
}

export class EditorAppSystemsPlaceholder extends EditorAppComponent {
}

export class EditorAppSystemRowState extends EditorAppComponent {
}

export class EditorAppSystemRowTiming extends EditorAppComponent {
}

export class EditorAppSystemRowWarning extends EditorAppComponent {
}

export class EditorAppEntitySystems extends EditorAppComponent {
}

export class EditorAppEntitySystemsPlaceholder extends EditorAppComponent {
}

export class EditorAppEntitySystemsHeading extends EditorAppComponent {
}

export class EditorAppSystemInspector extends EditorAppComponent {
}

export class EditorAppInspectorEntityParts extends EditorAppComponent {
}

export class EditorAppSystemLink extends EditorAppComponent {
    public system = NO_SYSTEM;
}
