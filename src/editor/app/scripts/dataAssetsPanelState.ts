import {Resource} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {EditorResourceDescription} from "../../editorProtocol";
import type {DataAssetsPanel} from "../../model/dataAssetsPanel";
import {dataAssetGroupsOf, dataAssetsEmptyText} from "../../model/dataAssetsPanelView";
import type {DataAssetItemView} from "../../model/dataAssetsPanelView";
import type {SchemaAction, SchemaLine, SchemaSections} from "../../model/schemaSections";
import {FieldForm} from "./fieldForm";
import type {ParticlePreviewParts} from "./particlePreviewParts";

export type DataAssetLine =
    | {readonly kind: "heading", readonly text: string, readonly unregistered: boolean}
    | {readonly kind: "item", readonly item: DataAssetItemView};

export interface SchemaButton {
    readonly action: SchemaAction;
    readonly foldoutPath?: string;
}

export const NOTHING_SHOWN = "";
export const NOT_SHOWN = -1;

const REGISTERED = false;

export function dataAssetLinesOf(panel: DataAssetsPanel): DataAssetLine[] {
    const groups = dataAssetGroupsOf(panel);
    if (groups.length === 0) return [{kind: "heading", text: dataAssetsEmptyText(panel), unregistered: REGISTERED}];
    return groups.flatMap((group): DataAssetLine[] => [
        {kind: "heading", text: group.label, unregistered: group.unregisteredTitle !== undefined},
        ...group.items.map((item): DataAssetLine => ({kind: "item", item})),
    ]);
}

export class EditorAppDataAssetsPanel extends Resource {
    public readonly form = new FieldForm();
    public lines: readonly DataAssetLine[] = [];
    public linesVersion = 0;
    public changes = 0;
    public shownChanges = NOT_SHOWN;
    public detailsKey = NOTHING_SHOWN;
    public detailsDescription: EditorResourceDescription | undefined = undefined;
    public details: Entity[] = [];
    public particlePreview: ParticlePreviewParts | undefined = undefined;
    public schemaSectionsOrNone: SchemaSections | undefined = undefined;
    public readonly schemaButtons = new Map<Entity, SchemaButton>();
    public readonly schemaMenuButtons = new Map<Entity, SchemaLine>();
    public readonly schemaRows = new Map<Entity, SchemaLine>();

    public forgetDetails(): void {
        this.form.clear();
        this.particlePreview?.preview.dispose();
        this.particlePreview = undefined;
        this.details = [];
        this.schemaButtons.clear();
        this.schemaMenuButtons.clear();
        this.schemaRows.clear();
        this.detailsKey = NOTHING_SHOWN;
        this.detailsDescription = undefined;
    }
}
