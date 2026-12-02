import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {EditorComponentDescription} from "../../editorProtocol";
import type {SelectionDetails} from "../../model/editorRefresh";
import {RotationEulerCache} from "../../model/rotationEulerCache";
import type {CommandUiMenu} from "./commandMenuItems";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";

export interface InspectedFieldBinding {
    readonly typeName: string;
    readonly key: string;
    readonly binding: InspectorFieldBinding;
}

export const NOTHING_SHOWN_KEY = "";

const NO_ENTITIES: readonly Entity[] = [];

export class EditorAppInspectorPanel extends Resource {
    public readonly rotations = new RotationEulerCache();
    public readonly closedTypes = new Set<string>();
    public readonly foldoutTypes = new Map<Entity, string>();
    public readonly menuButtons = new Map<Entity, string>();
    public readonly bindingsByWidget = new Map<Entity, InspectorFieldBinding>();
    public fields: InspectedFieldBinding[] = [];
    public foldouts: Entity[] = [];
    public entities: readonly Entity[] = NO_ENTITIES;
    public shownKey = NOTHING_SHOWN_KEY;
    public shownDetails: SelectionDetails | undefined = undefined;
    public shownSchemas: ReadonlyMap<string, EditorComponentDescription> | undefined = undefined;
    public shownName = "";
    public rebuildPending = false;
    public menu: CommandUiMenu | undefined = undefined;

    public get editing(): boolean {
        return this.fields.some(({binding}) => binding.drawer.editing() || binding.gestureOpen);
    }

    public clear(): void {
        for (const {binding} of this.fields) binding.dispose();
        this.fields = [];
        this.foldouts = [];
        this.entities = NO_ENTITIES;
        this.foldoutTypes.clear();
        this.menuButtons.clear();
        this.bindingsByWidget.clear();
        this.shownKey = NOTHING_SHOWN_KEY;
    }
}
