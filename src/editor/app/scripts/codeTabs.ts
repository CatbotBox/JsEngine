import type {Component, ComponentCtor} from "@jsengine/engine/core";
import {EditorAppCodeTabs} from "./codeComponents";
import {EditorAppDocumentTabsSystem} from "./documentTabs";
import type {ShownDocuments} from "./documentTabs";
import type {EditorAppProject} from "./editorAppProject";

export class EditorAppCodeTabsSystem extends EditorAppDocumentTabsSystem {
    protected strip(): ComponentCtor<Component> {
        return EditorAppCodeTabs;
    }

    protected shownDocuments({code}: EditorAppProject): ShownDocuments {
        return {documents: code.documents, show: path => code.show(path), close: path => code.close(path)};
    }
}
