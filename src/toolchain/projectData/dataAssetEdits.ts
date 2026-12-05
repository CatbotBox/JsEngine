import type {ComponentSchemaRegistry, SceneFieldValues, SceneJsonValue} from "../../engine/scene";
import {dataAssetDocumentWithFields} from "../../engine/scene/dataAssetSchemaDocument";
import type {TypedDataAssetDocument} from "../../engine/scene/dataAssetSchemaDocument";
import {CliError, usageError} from "../cliArguments";
import {closeMatchHint} from "./closeMatchHint";
import {fieldPathText, parseFieldPath} from "./fieldPath";
import {fieldTypeAt, labelUnder, valueAtOrNone, withValueAt} from "./fieldPathWrites";
import {ENTITIES_OF_THE_FILE, FieldValueChecker} from "./fieldValueJson";
import type {EditOutcome} from "./sceneEdits";
import {jsonText} from "./textTree";

export interface DataAssetEditTarget {
    readonly registry: ComponentSchemaRegistry;
    readonly projectFolder: string;
    readonly documentLabel: string;
}

export interface DataAssetEdit {
    readonly document: TypedDataAssetDocument;
    readonly outcome: EditOutcome;
}

const KEY_SEGMENT = 0;
const SUB_PATH_START = 1;
const NO_ENTITIES: ReadonlySet<number> = new Set();

export function setDataAssetField(document: TypedDataAssetDocument, fieldPathArgument: string, value: SceneJsonValue, target: DataAssetEditTarget): DataAssetEdit {
    const schema = target.registry.resourceByName(document.type);
    if (schema === undefined) throw new CliError(`the project has no resource type ${document.type} for ${target.documentLabel}; run jsengine generate, or drop --no-generate`);
    const path = parseFieldPath(fieldPathArgument);
    const key = path[KEY_SEGMENT];
    const keys = schema.fields.map(field => field.key);
    const field = schema.fields.find(candidate => candidate.key === key);
    if (field === undefined) throw usageError(`${document.type} has no field "${key}"${closeMatchHint(String(key), keys)}`);
    const fieldLabel = fieldPathText(path);
    const type = fieldTypeAt(field, path.slice(SUB_PATH_START), String(key));
    const checker = new FieldValueChecker({registry: target.registry, projectFolder: target.projectFolder, entityIds: NO_ENTITIES, entitiesHolder: ENTITIES_OF_THE_FILE});
    const canonical = checker.canonical(type, value, fieldLabel);
    const previous = valueAtOrNone(document.fields, path) ?? null;
    const fields = withValueAt(document.fields, path, canonical, labelUnder(target.documentLabel)) as SceneFieldValues;
    return {
        document: dataAssetDocumentWithFields(document, fields),
        outcome: {
            summary: `set ${fieldLabel} = ${jsonText(canonical)} (was ${jsonText(previous)})`,
            json: {op: "set", field: fieldLabel, value: canonical, previous},
        },
    };
}
