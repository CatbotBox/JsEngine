import {GENERATED_CONFIG_FILE} from "../projectLayout";
import {projectConfigAssets} from "./configAssets";
import {ConfigDeclarations} from "./configDeclarations";
import type {ConfigEnum, ConfigResource, ConfigStruct} from "./configDeclarations";
import {ConfigTypes, RESERVED_CONFIG_NAMES, RESOURCE_CLASS} from "./configTypes";
import {ConfigValues, propertyKey} from "./configValues";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {GENERATED_INDENT, generatedText, importLines} from "./generatedModule";
import type {ProjectSources} from "./projectSources";

export const CONFIG_GENERATOR_NAME = "config";
export const CONFIG_GENERATOR_VERSION = 1;
export const CONFIG_GENERATED_HEADER = generatedFileHeader(CONFIG_GENERATOR_NAME, CONFIG_GENERATOR_VERSION);

function enumLines(declaration: ConfigEnum): string[] {
    return [
        `export const ${declaration.name} = {`,
        ...declaration.members.map(member => `${GENERATED_INDENT}${propertyKey(member.name)}: ${JSON.stringify(member.value)},`),
        "} as const;",
        "",
        `export type ${declaration.name} = typeof ${declaration.name}[keyof typeof ${declaration.name}];`,
        "",
    ];
}

function structLines(declaration: ConfigStruct, types: ConfigTypes): string[] {
    const fields = declaration.fields.map(field => `${GENERATED_INDENT}public ${propertyKey(field.key)}: ${types.typeText(field)} = ${types.defaultValue(field)};`);
    return [`export class ${declaration.name} {`, ...fields, "}", ""];
}

function resourceLines(declaration: ConfigResource, declarations: ConfigDeclarations, types: ConfigTypes): string[] {
    const values = new ConfigValues(declaration.path, declarations, types);
    const fields = declaration.fields.map(field => {
        const value = values.valueOf(field, declaration.values[field.key], field.key, GENERATED_INDENT);
        return `${GENERATED_INDENT}public ${propertyKey(field.key)}: ${types.typeText(field)} = ${value};`;
    });
    return [`export class ${declaration.name} extends ${types.use(RESOURCE_CLASS)} {`, ...fields, "}", ""];
}

function configSource(sources: ProjectSources, declarations: ConfigDeclarations): string {
    const types = new ConfigTypes(declarations);
    const body = [
        ...declarations.enums.flatMap(enumLines),
        ...declarations.structs.flatMap(declaration => structLines(declaration, types)),
        ...declarations.resources.flatMap(declaration => resourceLines(declaration, declarations, types)),
    ];
    return generatedText([
        CONFIG_GENERATED_HEADER,
        ...importLines(sources, GENERATED_CONFIG_FILE, types.moduleImports(sources)),
        "",
        ...body.slice(0, -1),
    ]);
}

function configOf(sources: ProjectSources): GeneratorOutput {
    const {assets, warnings} = projectConfigAssets(sources);
    if (assets.length === 0) return {sources: [], warnings};
    const declarations = new ConfigDeclarations(RESERVED_CONFIG_NAMES);
    for (const asset of assets) declarations.declareAsset(asset);
    return {sources: [{file: GENERATED_CONFIG_FILE, source: configSource(sources, declarations)}], warnings};
}

export const CONFIG_GENERATOR: ProjectGenerator = {
    name: CONFIG_GENERATOR_NAME,
    version: CONFIG_GENERATOR_VERSION,
    files: [GENERATED_CONFIG_FILE],
    emitsProjectSources: true,
    generate: configOf,
};
