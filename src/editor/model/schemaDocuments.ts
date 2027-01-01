import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import type {DataAssetHeader} from "../../engine/scene/dataAssetSchemaDocument";
import type {SceneJsonObject} from "../../engine/scene";
import {dataAssetText, savedDraft} from "./dataAssetDrafts";
import type {DataAssetDraft} from "./dataAssetDrafts";
import {writeFileForUndo} from "./fileUndo";
import type {ProjectFileOperations} from "./fileUndo";
import type {FieldRename} from "./resourceFieldRename";
import type {SchemaEdit} from "./schemaEdits";
import type {SchemaDocument} from "./schemaStructs";
import type {UndoCommand} from "./undoStack";

export interface AppliedSchemaEdit {
    readonly command: UndoCommand;
    readonly saved: SchemaDocument;
    readonly resetFields: readonly string[];
    readonly renamedField: FieldRename | undefined;
}

const NO_TYPES: SceneJsonObject = {};

export function schemaDocumentOf(header: DataAssetHeader, fields: SceneJsonObject): SchemaDocument | undefined {
    if (header.schema === undefined) return undefined;
    return {type: header.type, types: header.types ?? NO_TYPES, schema: header.schema, fields};
}

export function headerOfSchemaDocument(document: SchemaDocument): DataAssetHeader {
    const types = Object.keys(document.types).length === 0 ? undefined : document.types;
    return {type: document.type, types, schema: document.schema};
}

export async function applySchemaEditToFile(files: ProjectFileOperations, path: string, label: string, edit: SchemaEdit): Promise<AppliedSchemaEdit> {
    const parsed = parseDataAssetDocumentWithSchema(new TextDecoder().decode(await files.read(path)), path);
    const document = schemaDocumentOf(parsed, parsed.fields);
    if (document === undefined) throw new Error(`${path} has no schema block to edit`);
    const result = edit(document);
    const command = await writeFileForUndo(files, label, path, dataAssetText(headerOfSchemaDocument(result.document), result.document.fields));
    return {command, saved: result.document, resetFields: result.resetFields, renamedField: result.renamedField};
}

function editedDraftFields(draft: DataAssetDraft, edit: SchemaEdit, saved: SchemaDocument): SceneJsonObject {
    const current = schemaDocumentOf(draft, draft.fields);
    if (current === undefined) return saved.fields;
    try {
        return edit(current).document.fields;
    } catch {
        return saved.fields;
    }
}

export function draftWithSchemaEdit(draft: DataAssetDraft, edit: SchemaEdit, saved: SchemaDocument): DataAssetDraft {
    return savedDraft({...draft, ...headerOfSchemaDocument(saved), fields: editedDraftFields(draft, edit, saved)}, saved.fields);
}
