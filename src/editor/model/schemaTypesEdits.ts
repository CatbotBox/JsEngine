import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonValue} from "../../engine/scene";
import type {SchemaEdit} from "./schemaEdits";
import type {SchemaDocument} from "./schemaStructs";
import {isListSpelling, withoutNullable} from "./schemaTypeChoices";
import {typesEntryNameProblem} from "./schemaTypeProblems";

const NO_RESETS: readonly string[] = [];
const KEY_SEPARATOR = ".";
const USER_SEPARATOR = ", ";

function collectUsers(spelling: SceneJsonValue, name: string, keyPath: string, found: string[]): void {
    if (isListSpelling(spelling)) collectUsers(spelling[0], name, keyPath, found);
    else if (isSceneJsonObject(spelling)) for (const key of Object.keys(spelling)) collectUsers(spelling[key], name, keyPath + KEY_SEPARATOR + key, found);
    else if (typeof spelling === "string" && withoutNullable(spelling) === name) found.push(keyPath);
}

export function typesEntryUsers(document: SchemaDocument, name: string): string[] {
    const found: string[] = [];
    collectUsers(document.schema, name, "schema", found);
    for (const entry of Object.keys(document.types)) {
        if (entry !== name) collectUsers(document.types[entry], name, `types${KEY_SEPARATOR}${entry}`, found);
    }
    return found;
}

export function addTypesEntry(name: string, definition: SceneJsonValue): SchemaEdit {
    return document => {
        const problem = typesEntryNameProblem(name, document.types, document.type);
        if (problem !== undefined) throw new Error(problem);
        return {document: {...document, types: {...document.types, [name]: definition}}, resetKeys: NO_RESETS};
    };
}

export function removeTypesEntry(name: string): SchemaEdit {
    return document => {
        if (document.types[name] === undefined) throw new Error(`${name} is not in types`);
        const users = typesEntryUsers(document, name);
        if (users.length > 0) throw new Error(`${name} is still used by ${users.join(USER_SEPARATOR)}`);
        const types = Object.fromEntries(Object.entries(document.types).filter(([entry]) => entry !== name));
        return {document: {...document, types}, resetKeys: NO_RESETS};
    };
}
