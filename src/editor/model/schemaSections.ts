import type {DataAssetHeader} from "../../engine/scene/dataAssetSchemaDocument";
import type {SceneJsonObject} from "../../engine/scene";
import type {DataAssetsPanel} from "./dataAssetsPanel";
import {engineEnumNamesOf, schemaTypeContextOf} from "./schemaAuthoring";
import {schemaDocumentOf} from "./schemaDocuments";
import {SchemaKeyFlows} from "./schemaKeyFlows";
import type {SchemaAuthoringServices} from "./schemaKeyFlows";
import {schemaRowsOf, typesEntriesOf} from "./schemaRows";
import type {SchemaRow, TypesEntryView} from "./schemaRows";
import {SCHEMA_ROOT, schemaKeyPathText} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {SchemaTypesFlows} from "./schemaTypesFlows";

export interface SchemaAction {
    readonly label: string;
    readonly title: string;

    run(): Promise<void>;
}

export interface SchemaLine {
    readonly keyPath: string;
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
export const ADD_KEY_TEXT = "Add Key";
export const ADD_TYPE_TEXT = "Add Type";
export const RENAME_KEY_TEXT = "Rename";
export const RETYPE_KEY_TEXT = "Change Type";
export const REMOVE_KEY_TEXT = "Remove";
export const NO_KEYS_TEXT = "No keys yet";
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
    private readonly keys: SchemaKeyFlows;
    private readonly types: SchemaTypesFlows;

    public constructor(services: SchemaAuthoringServices) {
        this.keys = new SchemaKeyFlows(services);
        this.types = new SchemaTypesFlows(services, this.keys);
    }

    public of(header: DataAssetHeader, fields: SceneJsonObject): SchemaSectionView[] {
        const document = schemaDocumentOf(header, fields);
        if (document === undefined) return [];
        return [
            {title: SCHEMA_SECTION_TITLE, emptyText: NO_KEYS_TEXT, add: this.addKey(document, SCHEMA_ROOT), lines: schemaRowsOf(document).map(row => this.keyLine(document, row))},
            {
                title: TYPES_SECTION_TITLE,
                emptyText: NO_TYPES_TEXT,
                add: {label: ADD_TYPE_TEXT, title: "Add a shared struct or enum to types", run: () => this.types.addEntry(document)},
                lines: typesEntriesOf(document).flatMap(entry => [this.typeLine(document, entry), ...entry.rows.map(row => this.keyLine(document, row))]),
            },
        ];
    }

    private keyLine(document: SchemaDocument, row: SchemaRow): SchemaLine {
        const {keyPath, members} = row;
        const retype: SchemaAction = {label: RETYPE_KEY_TEXT, title: `Change the type of ${keyPath}`, run: () => this.keys.retypeKey(document, row)};
        return {
            keyPath,
            name: row.key,
            typeLabel: row.label,
            depth: row.depth,
            retypeOrNone: retype,
            actions: [
                ...this.addMember(document, members),
                {label: RENAME_KEY_TEXT, title: `Rename ${keyPath}`, run: () => this.keys.renameKey(document, row)},
                retype,
                {label: REMOVE_KEY_TEXT, title: `Remove ${keyPath} and its values`, run: () => this.keys.removeKey(row)},
            ],
        };
    }

    private typeLine(document: SchemaDocument, entry: TypesEntryView): SchemaLine {
        return {
            keyPath: schemaKeyPathText({typesEntry: entry.name, keys: []}),
            name: entry.name,
            typeLabel: entry.label,
            depth: TOP_DEPTH,
            retypeOrNone: undefined,
            actions: [...this.addMember(document, entry.members), {label: REMOVE_KEY_TEXT, title: `Remove ${entry.name} from types`, run: () => this.types.removeEntry(entry.name)}],
        };
    }

    private addMember(document: SchemaDocument, membersOrNone: SchemaStructPath | undefined): SchemaAction[] {
        return membersOrNone === undefined ? [] : [this.addKey(document, membersOrNone)];
    }

    private addKey(document: SchemaDocument, at: SchemaStructPath): SchemaAction {
        return {label: ADD_KEY_TEXT, title: `Add a key to ${schemaKeyPathText(at)}`, run: () => this.keys.addKey(document, at)};
    }
}
