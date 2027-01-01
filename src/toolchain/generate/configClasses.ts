import {GENERATED_CONFIG_FILE} from "../projectLayout";
import {projectResourceAssets} from "./resourceAssets";
import {ConfigDeclarations} from "./configDeclarations";
import type {ConfigClass, ConfigEnum} from "./configDeclarations";
import {ConfigImports, RESERVED_CONFIG_NAMES, RESOURCE_CLASS} from "./configImports";
import {ConfigTypes, propertyKey} from "./configTypes";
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

function classLines(declaration: ConfigClass, heritage: string, types: ConfigTypes): string[] {
    const fields = declaration.fields.map(field => `${GENERATED_INDENT}public ${propertyKey(field.key)}: ${types.typeText(field)} = ${types.defaultValue(field)};`);
    return [`export class ${declaration.name}${heritage} {`, ...fields, "}", ""];
}

function configSource(sources: ProjectSources, declarations: ConfigDeclarations): string {
    const imports = new ConfigImports(sources.repoRoot);
    const types = new ConfigTypes(declarations, imports);
    const body = [
        ...declarations.enums.flatMap(enumLines),
        ...declarations.structs.flatMap(declaration => classLines(declaration, "", types)),
        ...declarations.resources.flatMap(declaration => classLines(declaration, ` extends ${imports.use(RESOURCE_CLASS)}`, types)),
    ];
    return generatedText([
        CONFIG_GENERATED_HEADER,
        ...importLines(sources, GENERATED_CONFIG_FILE, imports.moduleImports(sources)),
        "",
        ...body.slice(0, -1),
    ]);
}

function configOf(sources: ProjectSources): GeneratorOutput {
    const {assets, warnings} = projectResourceAssets(sources);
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
