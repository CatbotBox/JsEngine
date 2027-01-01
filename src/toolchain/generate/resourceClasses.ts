import {GENERATED_RESOURCES_FILE} from "../projectLayout";
import {projectResourceAssets} from "./resourceAssets";
import {ResourceDeclarations} from "./resourceDeclarations";
import type {ResourceClass, ResourceEnum} from "./resourceDeclarations";
import {ResourceImports, RESERVED_RESOURCE_NAMES, RESOURCE_CLASS} from "./resourceImports";
import {ResourceTypes, propertyKey} from "./resourceTypes";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {GENERATED_INDENT, generatedText, importLines} from "./generatedModule";
import type {ProjectSources} from "./projectSources";

export const RESOURCES_GENERATOR_NAME = "resources";
export const RESOURCES_GENERATOR_VERSION = 1;
export const RESOURCES_GENERATED_HEADER = generatedFileHeader(RESOURCES_GENERATOR_NAME, RESOURCES_GENERATOR_VERSION);

function enumLines(declaration: ResourceEnum): string[] {
    return [
        `export const ${declaration.name} = {`,
        ...declaration.members.map(member => `${GENERATED_INDENT}${propertyKey(member.name)}: ${JSON.stringify(member.value)},`),
        "} as const;",
        "",
        `export type ${declaration.name} = typeof ${declaration.name}[keyof typeof ${declaration.name}];`,
        "",
    ];
}

function classLines(declaration: ResourceClass, heritage: string, types: ResourceTypes): string[] {
    const fields = declaration.fields.map(field => `${GENERATED_INDENT}public ${propertyKey(field.key)}: ${types.typeText(field)} = ${types.defaultValue(field)};`);
    return [`export class ${declaration.name}${heritage} {`, ...fields, "}", ""];
}

function resourcesSource(sources: ProjectSources, declarations: ResourceDeclarations): string {
    const imports = new ResourceImports(sources.repoRoot);
    const types = new ResourceTypes(declarations, imports);
    const body = [
        ...declarations.enums.flatMap(enumLines),
        ...declarations.structs.flatMap(declaration => classLines(declaration, "", types)),
        ...declarations.resources.flatMap(declaration => classLines(declaration, ` extends ${imports.use(RESOURCE_CLASS)}`, types)),
    ];
    return generatedText([
        RESOURCES_GENERATED_HEADER,
        ...importLines(sources, GENERATED_RESOURCES_FILE, imports.moduleImports(sources)),
        "",
        ...body.slice(0, -1),
    ]);
}

function resourcesOf(sources: ProjectSources): GeneratorOutput {
    const {assets, warnings} = projectResourceAssets(sources);
    if (assets.length === 0) return {sources: [], warnings};
    const declarations = new ResourceDeclarations(RESERVED_RESOURCE_NAMES);
    for (const asset of assets) declarations.declareAsset(asset);
    return {sources: [{file: GENERATED_RESOURCES_FILE, source: resourcesSource(sources, declarations)}], warnings};
}

export const RESOURCES_GENERATOR: ProjectGenerator = {
    name: RESOURCES_GENERATOR_NAME,
    version: RESOURCES_GENERATOR_VERSION,
    files: [GENERATED_RESOURCES_FILE],
    emitsProjectSources: true,
    generate: resourcesOf,
};
