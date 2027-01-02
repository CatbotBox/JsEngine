import type {Component, ComponentCtor} from "@jsengine/engine/core";
import {EditorAppBlueprintTabs} from "./blueprintComponents";
import {EditorAppDocumentTabsSystem} from "./documentTabs";
import type {ShownDocuments} from "./documentTabs";
import type {EditorAppProject} from "./editorAppProject";

export class EditorAppBlueprintTabsSystem extends EditorAppDocumentTabsSystem {
    protected strip(): ComponentCtor<Component> {
        return EditorAppBlueprintTabs;
    }

    protected shownDocuments({blueprints}: EditorAppProject): ShownDocuments {
        return {documents: blueprints.editors(), show: path => blueprints.showBlueprint(path), close: path => blueprints.close(path)};
    }
}
