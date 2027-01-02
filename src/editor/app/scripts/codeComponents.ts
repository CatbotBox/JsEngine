import type {Component, ComponentCtor} from "@jsengine/engine/core";
import {EditorAppComponent} from "./editorAppComponent";

export type CodeFindActionName = "previous" | "next" | "replace" | "replaceAll" | "close";

export class EditorAppCodeView extends EditorAppComponent {
}

export class EditorAppCodeEmpty extends EditorAppComponent {
}

export class EditorAppCodeTabs extends EditorAppComponent {
}

export class EditorAppCodeText extends EditorAppComponent {
}

export class EditorAppCodeStatus extends EditorAppComponent {
}

export class EditorAppCodeFind extends EditorAppComponent {
}

export class EditorAppCodeFindText extends EditorAppComponent {
}

export class EditorAppCodeReplaceText extends EditorAppComponent {
}

export class EditorAppCodeFindCount extends EditorAppComponent {
}

export class EditorAppCodeFindCase extends EditorAppComponent {
}

export class EditorAppCodeFindAction extends EditorAppComponent {
    public action = "";
}

export const CODE_VIEW_COMPONENTS: readonly ComponentCtor<Component>[] = [
    EditorAppCodeView, EditorAppCodeEmpty, EditorAppCodeTabs, EditorAppCodeText, EditorAppCodeStatus, EditorAppCodeFind, EditorAppCodeFindText, EditorAppCodeReplaceText, EditorAppCodeFindCount, EditorAppCodeFindCase,
];
