import {BLUEPRINT_FILE_SUFFIX, migrateBlueprintJson} from "../../engine/blueprints/blueprintFile";
import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import {filesWithSuffixes} from "./assetChoices";
import {blueprintComponentNameOf, blueprintComponentNameProblem, blueprintDeclaredNamesOf, blueprintFileStemOf} from "./blueprints/blueprintComponentNames";
import type {EditorWorkspace} from "./editorWorkspace";
import {allProjectPaths, joinProjectPath} from "./projectFiles";

export const NEW_BLUEPRINT_NAME = "NewBlueprint";

const FIRST_NUMBERED_NAME = 2;

export function newBlueprintPathOf(folder: string, name: string): string {
    return joinProjectPath(folder, `${blueprintFileStemOf(name)}${BLUEPRINT_FILE_SUFFIX}`);
}

function graphComponentNameOf(text: string, path: string): string | undefined {
    try {
        const component = migrateBlueprintJson(text, path).component;
        return isSceneJsonObject(component) && typeof component.name === "string" ? component.name : undefined;
    } catch {
        return undefined;
    }
}

export interface BlueprintNaming {
    readonly takenNames: ReadonlySet<string>;
    readonly existingPaths: ReadonlySet<string>;
}

export async function blueprintNamingOf(workspace: EditorWorkspace): Promise<BlueprintNaming> {
    const files = workspace.session.files;
    const entries = await files.list();
    const takenNames = new Set([...workspace.schemas.keys(), ...workspace.resourceSchemas.keys(), ...workspace.assetTypes.keys()]);
    for (const path of filesWithSuffixes(entries, [BLUEPRINT_FILE_SUFFIX])) {
        const name = graphComponentNameOf(await files.readText(path).catch(() => ""), path);
        if (name !== undefined) for (const declared of blueprintDeclaredNamesOf(name)) takenNames.add(declared);
    }
    return {takenNames, existingPaths: allProjectPaths(entries)};
}

export function newBlueprintNameProblem(naming: BlueprintNaming, folder: string, name: string): string | undefined {
    const problem = blueprintComponentNameProblem(blueprintComponentNameOf(name), naming.takenNames);
    if (problem !== undefined) return problem;
    const path = newBlueprintPathOf(folder, name);
    return naming.existingPaths.has(path) ? `${path} already exists` : undefined;
}

export function freeBlueprintNameOf(problemOf: (name: string) => string | undefined): string {
    if (problemOf(NEW_BLUEPRINT_NAME) === undefined) return NEW_BLUEPRINT_NAME;
    for (let number = FIRST_NUMBERED_NAME; ; number++) {
        const name = `${NEW_BLUEPRINT_NAME}${number}`;
        if (problemOf(name) === undefined) return name;
    }
}
