import type {DataAssetHeader} from "../../engine/scene/dataAssetSchemaDocument";
import type {SceneJsonObject} from "../../engine/scene";
import type {DataAssetsPanel} from "./dataAssetsPanel";
import {engineEnumNamesOf, schemaTypeContextOf} from "./schemaAuthoring";
import {schemaDocumentOf} from "./schemaDocuments";
import {SchemaFieldFlows} from "./schemaFieldFlows";
import type {SchemaAuthoringServices} from "./schemaFieldFlows";
import {schemaRowsOf, typesEntriesOf} from "./schemaRows";
import type {SchemaRow, TypesEntryView} from "./schemaRows";
import {SCHEMA_ROOT, schemaFieldPathText} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {SchemaTypesFlows} from "./schemaTypesFlows";

export interface SchemaAction {
    readonly label: string;
    readonly title: string;

    run(): Promise<void>;
}

export interface SchemaLine {
    readonly fieldPath: string;
    readonly name: string;
    readonly typeLabel: string;
    readonly depth: number;
    readonly retypeOrNone: SchemaAction | undefined;
    readonly actions: readonly SchemaAction[];
}

export interface SchemaSectionView {
    readonly title: string;
    readonly emptyText: string;
    readonly add: SchemaAction;
    readonly lines: readonly SchemaLine[];
}

export const SCHEMA_SECTION_TITLE = "Schema";
export const TYPES_SECTION_TITLE = "Types";
export const ADD_FIELD_TEXT = "Add Field";
export const ADD_TYPE_TEXT = "Add Type";
export const RENAME_FIELD_TEXT = "Rename";
export const RETYPE_FIELD_TEXT = "Change Type";
export const REMOVE_FIELD_TEXT = "Remove";
export const NO_SCHEMA_FIELDS_TEXT = "No fields yet";
export const NO_TYPES_TEXT = "No shared types";

const TOP_DEPTH = 0;

export function schemaServicesOf(panel: DataAssetsPanel): SchemaAuthoringServices {
    const workspace = panel.workspace;
    return {
        prompts: workspace.prompts,
        typeContext: types => schemaTypeContextOf(workspace, types),
        engineEnumNames: types => engineEnumNamesOf(workspace, types),
        apply: (label, edit) => panel.editSchema(label, edit),
    };
}

export class SchemaSections {
    private readonly fields: SchemaFieldFlows;
    private readonly types: SchemaTypesFlows;

    public constructor(services: SchemaAuthoringServices) {
        this.fields = new SchemaFieldFlows(services);
        this.types = new SchemaTypesFlows(services, this.fields);
    }

    public of(header: DataAssetHeader, fields: SceneJsonObject): SchemaSectionView[] {
        const document = schemaDocumentOf(header, fields);
        if (document === undefined) return [];
        return [
            {title: SCHEMA_SECTION_TITLE, emptyText: NO_SCHEMA_FIELDS_TEXT, add: this.addField(document, SCHEMA_ROOT), lines: schemaRowsOf(document).map(row => this.fieldLine(document, row))},
            {
                title: TYPES_SECTION_TITLE,
                emptyText: NO_TYPES_TEXT,
                add: {label: ADD_TYPE_TEXT, title: "Add a shared struct or enum to types", run: () => this.types.addEntry(document)},
                lines: typesEntriesOf(document).flatMap(entry => [this.typeLine(document, entry), ...entry.rows.map(row => this.fieldLine(document, row))]),
            },
        ];
    }

    private fieldLine(document: SchemaDocument, row: SchemaRow): SchemaLine {
        const {fieldPath, members} = row;
        const retype: SchemaAction = {label: RETYPE_FIELD_TEXT, title: `Change the type of ${fieldPath}`, run: () => this.fields.retypeField(document, row)};
        return {
            fieldPath,
            name: row.key,
            typeLabel: row.label,
            depth: row.depth,
            retypeOrNone: retype,
            actions: [
                ...this.addMember(document, members),
                {label: RENAME_FIELD_TEXT, title: `Rename ${fieldPath}`, run: () => this.fields.renameField(document, row)},
                retype,
                {label: REMOVE_FIELD_TEXT, title: `Remove ${fieldPath} and its values`, run: () => this.fields.removeField(row)},
            ],
        };
    }

    private typeLine(document: SchemaDocument, entry: TypesEntryView): SchemaLine {
        return {
            fieldPath: schemaFieldPathText({typesEntry: entry.name, keys: []}),
            name: entry.name,
            typeLabel: entry.label,
            depth: TOP_DEPTH,
            retypeOrNone: undefined,
            actions: [...this.addMember(document, entry.members), {label: REMOVE_FIELD_TEXT, title: `Remove ${entry.name} from types`, run: () => this.types.removeEntry(entry.name)}],
        };
    }

    private addMember(document: SchemaDocument, membersOrNone: SchemaStructPath | undefined): SchemaAction[] {
        return membersOrNone === undefined ? [] : [this.addField(document, membersOrNone)];
    }

    private addField(document: SchemaDocument, at: SchemaStructPath): SchemaAction {
        return {label: ADD_FIELD_TEXT, title: `Add a field to ${schemaFieldPathText(at)}`, run: () => this.fields.addField(document, at)};
    }
}
