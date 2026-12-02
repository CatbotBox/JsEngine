import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {CommandUiMenu} from "./commandMenuItems";
import {EditorAppHierarchyTree} from "./hierarchyTree";

const NOTHING_SHOWN: readonly Entity[] = [];

export class EditorAppHierarchyPanel extends Resource {
    public readonly tree = new EditorAppHierarchyTree();
    public shownSelection: readonly Entity[] = NOTHING_SHOWN;
    public menu: CommandUiMenu | undefined = undefined;
}
