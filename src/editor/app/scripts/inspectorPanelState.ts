import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {EditorComponentDescription, EditorFieldValue} from "../../editorProtocol";
import {AnimationClipNames} from "../../model/animationClipNames";
import type {SelectionDetails} from "../../model/editorRefresh";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {fieldValuesOf, sharedComponents} from "../../model/multiSelection";
import {RotationEulerCache} from "../../model/rotationEulerCache";
import type {CommandUiMenu} from "./commandMenuItems";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";
import type {FoldoutStates} from "./inspectorServices";

export interface InspectedFieldBinding {
    readonly typeName: string;
    readonly key: string;
    readonly binding: InspectorFieldBinding;
}

export interface MarkedFieldLabel {
    readonly typeName: string;
    readonly key: string;
}

export const NOTHING_SHOWN_KEY = "";

const NO_ENTITIES: readonly Entity[] = [];

export class EditorAppInspectorPanel extends Resource implements FoldoutStates {
    public readonly rotations = new RotationEulerCache();
    public readonly closedTypes = new Set<string>();
    public readonly openPaths = new Map<string, boolean>();
    public readonly nestedFoldouts = new Map<Entity, string>();
    public readonly foldoutTypes = new Map<Entity, string>();
    public readonly menuButtons = new Map<Entity, string>();
    public readonly bindingsByWidget = new Map<Entity, InspectorFieldBinding>();
    public readonly fieldLabels = new Map<Entity, MarkedFieldLabel>();
    public readonly componentMarkers = new Map<Entity, string>();
    public fields: InspectedFieldBinding[] = [];
    public foldouts: Entity[] = [];
    public entities: readonly Entity[] = NO_ENTITIES;
    public shownKey = NOTHING_SHOWN_KEY;
    public shownDetails: SelectionDetails | undefined = undefined;
    public shownSchemas: ReadonlyMap<string, EditorComponentDescription> | undefined = undefined;
    public shownName = "";
    public rebuildPending = false;
    public menu: CommandUiMenu | undefined = undefined;
    private clipNames: AnimationClipNames | undefined = undefined;
    private clipNamesWorkspace: EditorWorkspace | undefined = undefined;

    public get editing(): boolean {
        return this.fields.some(({binding}) => binding.drawer.editing() || binding.gestureOpen);
    }

    public clipNamesOf(workspace: EditorWorkspace): AnimationClipNames {
        if (this.clipNames === undefined || this.clipNamesWorkspace !== workspace) {
            this.clipNames?.dispose();
            this.clipNames = new AnimationClipNames(() => workspace.session.files);
            this.clipNamesWorkspace = workspace;
        }
        return this.clipNames;
    }

    public shownFieldValues(typeName: string, key: string): readonly EditorFieldValue[] | undefined {
        const shown = sharedComponents(this.shownDetails?.details ?? []).find(component => component.typeName === typeName);
        return shown === undefined ? undefined : fieldValuesOf(shown, key);
    }

    public clear(): void {
        for (const {binding} of this.fields) binding.dispose();
        this.fields = [];
        this.foldouts = [];
        this.entities = NO_ENTITIES;
        for (const map of [this.foldoutTypes, this.menuButtons, this.bindingsByWidget, this.fieldLabels, this.componentMarkers, this.nestedFoldouts]) map.clear();
        this.shownKey = NOTHING_SHOWN_KEY;
    }

    public dispose(): void {
        this.clear();
        this.clipNames?.dispose();
        this.clipNames = undefined;
        this.clipNamesWorkspace = undefined;
    }
}
