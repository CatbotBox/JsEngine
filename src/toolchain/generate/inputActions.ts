import {existsSync, readFileSync} from "fs";
import {join} from "path";
import {INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {GENERATED_INPUT_ACTIONS_FILE} from "../projectLayout";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {GENERATED_INDENT, generatedText, importLines} from "./generatedModule";
import type {ModuleImport} from "./generatedModule";
import type {ProjectSources} from "./projectSources";

export const INPUT_ACTIONS_GENERATOR_NAME = "inputActions";
export const INPUT_ACTIONS_GENERATOR_VERSION = 1;
export const INPUT_ACTIONS_GENERATED_HEADER = generatedFileHeader(INPUT_ACTIONS_GENERATOR_NAME, INPUT_ACTIONS_GENERATOR_VERSION);
export const INPUT_ACTION_NAMES_EXPORT = "projectInputActionNames";
export const INPUT_ACTIONS_TYPE_EXPORT = "ProjectInputActions";
export const INPUT_ACTIONS_OF_EXPORT = "projectInputActionsOf";
export const MISSING_INPUT_MAP_WARNING = "does not exist, so the project has no input actions";
export const UNREADABLE_INPUT_MAP_WARNING = "could not be read for its input action names";
export const UNNAMED_INPUT_ACTION_WARNING = "has an action without a name";
export const DUPLICATE_INPUT_ACTION_WARNING = "names this input action more than once";

const ENGINE_CORE_ENTRY_POINT = "engine/core";
const ENGINE_INPUT_ENTRY_POINT = "engine/input";
const IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const NO_NAMES: readonly string[] = [];

export interface ActionNames {
    readonly names: readonly string[];
    readonly warnings: readonly string[];
}

type JsonObject = {readonly [key: string]: unknown};

function isJsonObject(value: unknown): value is JsonObject {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rawActionsOf(document: unknown): readonly unknown[] {
    const fields = isJsonObject(document) && isJsonObject(document.fields) ? document.fields : undefined;
    return fields !== undefined && Array.isArray(fields.actions) ? fields.actions : [];
}

function actionNamesIn(path: string, document: unknown): ActionNames {
    const names: string[] = [];
    const warnings: string[] = [];
    for (const action of rawActionsOf(document)) {
        const name = isJsonObject(action) ? action.name : undefined;
        if (typeof name !== "string" || name.length === 0) warnings.push(`${path} ${UNNAMED_INPUT_ACTION_WARNING}`);
        else if (names.includes(name)) warnings.push(`${path} ${DUPLICATE_INPUT_ACTION_WARNING}: ${JSON.stringify(name)}`);
        else names.push(name);
    }
    return {names, warnings};
}

export function projectActionNames(sources: ProjectSources): ActionNames {
    const binding = sources.manifest?.resources?.find(each => each.type === INPUT_MAP_RESOURCE_NAME);
    if (binding === undefined) return {names: NO_NAMES, warnings: []};
    const file = join(sources.folder, binding.path);
    if (!existsSync(file)) return {names: NO_NAMES, warnings: [`${binding.path} ${MISSING_INPUT_MAP_WARNING}`]};
    try {
        return actionNamesIn(binding.path, JSON.parse(readFileSync(file, "utf8")));
    } catch (error) {
        return {names: NO_NAMES, warnings: [`${binding.path} ${UNREADABLE_INPUT_MAP_WARNING}: ${error instanceof Error ? error.message : String(error)}`]};
    }
}

function propertyKey(name: string): string {
    return IDENTIFIER_PATTERN.test(name) ? name : JSON.stringify(name);
}

function nameTableLines(names: readonly string[]): string[] {
    const declaration = `export const ${INPUT_ACTION_NAMES_EXPORT} = {`;
    if (names.length === 0) return [`${declaration}} as const;`];
    return [declaration, ...names.map(name => `${GENERATED_INDENT}${propertyKey(name)}: ${JSON.stringify(name)},`), "} as const;"];
}

function inputActionImports(sources: ProjectSources): ModuleImport[] {
    return [
        {names: ["World"], module: sources.entryPointModule(ENGINE_CORE_ENTRY_POINT), typeOnly: true},
        {names: ["resolveInputActions"], module: sources.entryPointModule(ENGINE_INPUT_ENTRY_POINT)},
        {names: ["ResolvedInputActions"], module: sources.entryPointModule(ENGINE_INPUT_ENTRY_POINT), typeOnly: true},
    ];
}

function inputActionsSource(sources: ProjectSources, names: readonly string[]): string {
    return generatedText([
        INPUT_ACTIONS_GENERATED_HEADER,
        ...importLines(sources, GENERATED_INPUT_ACTIONS_FILE, inputActionImports(sources)),
        "",
        ...nameTableLines(names),
        "",
        `export type ${INPUT_ACTIONS_TYPE_EXPORT} = ResolvedInputActions<typeof ${INPUT_ACTION_NAMES_EXPORT}>;`,
        "",
        `export function ${INPUT_ACTIONS_OF_EXPORT}(world: World): ${INPUT_ACTIONS_TYPE_EXPORT} {`,
        `${GENERATED_INDENT}return resolveInputActions(world, ${INPUT_ACTION_NAMES_EXPORT});`,
        "}",
    ]);
}

function inputActionsOf(sources: ProjectSources): GeneratorOutput {
    const {names, warnings} = projectActionNames(sources);
    return {sources: [{file: GENERATED_INPUT_ACTIONS_FILE, source: inputActionsSource(sources, names)}], warnings};
}

export const INPUT_ACTIONS_GENERATOR: ProjectGenerator = {
    name: INPUT_ACTIONS_GENERATOR_NAME,
    version: INPUT_ACTIONS_GENERATOR_VERSION,
    files: [GENERATED_INPUT_ACTIONS_FILE],
    generate: inputActionsOf,
};
