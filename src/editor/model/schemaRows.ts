import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonValue} from "../../engine/scene";
import {childStructPath, inlineStructOf, SCHEMA_ROOT, schemaFieldPathText, structAt} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {spellingLabel} from "./schemaTypeChoices";

export interface SchemaRow {
    readonly at: SchemaStructPath;
    readonly key: string;
    readonly fieldPath: string;
    readonly spelling: SceneJsonValue;
    readonly label: string;
    readonly depth: number;
    readonly members?: SchemaStructPath;
}

export interface TypesEntryView {
    readonly name: string;
    readonly label: string;
    readonly members?: SchemaStructPath;
    readonly rows: readonly SchemaRow[];
}

const TOP_DEPTH = 0;
const NESTED_DEPTH_STEP = 1;
const NO_ROWS: readonly SchemaRow[] = [];

export function schemaRowsOf(document: SchemaDocument, at: SchemaStructPath = SCHEMA_ROOT, depth: number = TOP_DEPTH): SchemaRow[] {
    const struct = structAt(document, at);
    return Object.keys(struct).flatMap(key => {
        const spelling = struct[key];
        const fieldPath = schemaFieldPathText(at, key);
        const label = spellingLabel(spelling);
        if (inlineStructOf(spelling) === undefined) return [{at, key, fieldPath, spelling, label, depth}];
        const members = childStructPath(at, key);
        return [{at, key, fieldPath, spelling, label, depth, members}, ...schemaRowsOf(document, members, depth + NESTED_DEPTH_STEP)];
    });
}

export function typesEntriesOf(document: SchemaDocument): TypesEntryView[] {
    return Object.keys(document.types).map(name => {
        const definition = document.types[name];
        if (!isSceneJsonObject(definition)) return {name, label: spellingLabel(definition), rows: NO_ROWS};
        const members: SchemaStructPath = {typesEntry: name, keys: []};
        return {name, label: spellingLabel(definition), members, rows: schemaRowsOf(document, members, TOP_DEPTH + NESTED_DEPTH_STEP)};
    });
}
