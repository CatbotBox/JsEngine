import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {EditorResourceDescription, EditorResourceDetails} from "../../editorProtocol";
import type {SettingsResources} from "../../model/settingsResources";
import {FieldForm} from "./fieldForm";

export interface ResourceTrailing {
    readonly source: Entity;
    readonly badge: Entity;
    readonly remove: Entity;
}

export const NOTHING_SHOWN = "";

export class EditorAppSettingsPanel extends Resource {
    public readonly form = new FieldForm();
    public readonly trailing = new Map<string, ResourceTrailing>();
    public readonly removeButtons = new Map<Entity, string>();
    public readonly dataAssetPaths = new Map<string, string | null>();
    public resources: SettingsResources | undefined = undefined;
    public foldouts: Entity[] = [];
    public shownKey = NOTHING_SHOWN;
    public shownSchemas: ReadonlyMap<string, EditorResourceDescription> | undefined = undefined;
    public refreshRequested = true;
    public reading = false;
    public sinceReadMs = 0;
    public pending: readonly EditorResourceDetails[] | undefined = undefined;

    public clear(): void {
        this.form.clear();
        this.trailing.clear();
        this.removeButtons.clear();
        this.dataAssetPaths.clear();
        this.foldouts = [];
        this.shownKey = NOTHING_SHOWN;
        this.shownSchemas = undefined;
    }
}
