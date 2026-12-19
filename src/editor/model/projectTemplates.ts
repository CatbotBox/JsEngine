import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";

export interface ScriptTemplate {
    readonly fileStem: string;
    readonly componentName: string;
    readonly systemName: string;
    readonly text: string;
}

export const SCRIPT_EXTENSION = ".ts";
export const DEFAULT_PREFAB_NAME = "New Prefab";
export const DEFAULT_SCRIPT_NAME = "NewScript";

const ENGINE_CORE_MODULE = "@jsengine/engine/core";
const SYSTEM_SUFFIX = "System";
const WORD_SEPARATORS = /[^\p{L}\p{Nd}]+/u;
const STARTS_WITH_DIGIT = /^[0-9]/;
const DIGIT_PREFIX = "Script";
const LINE_BREAK = "\n";
const INDENT = "    ";

function capitalized(word: string): string {
    return word.charAt(0).toUpperCase() + word.slice(1);
}

function lowerFirst(word: string): string {
    return word.charAt(0).toLowerCase() + word.slice(1);
}

export function scriptComponentName(name: string): string {
    const words = name.split(WORD_SEPARATORS).filter(word => word.length > 0);
    let identifier = words.map(capitalized).join("");
    if (identifier.endsWith(SYSTEM_SUFFIX) && identifier.length > SYSTEM_SUFFIX.length) identifier = identifier.slice(0, -SYSTEM_SUFFIX.length);
    if (identifier === SYSTEM_SUFFIX || identifier.length === 0) identifier = DEFAULT_SCRIPT_NAME;
    return STARTS_WITH_DIGIT.test(identifier) ? DIGIT_PREFIX + identifier : identifier;
}

export interface ScriptBody {
    readonly coreImports: readonly string[];
    readonly imports: readonly string[];
    readonly constants: readonly string[];
    readonly componentFields: readonly string[];
    readonly queryComponents: readonly string[];
    readonly systemGroupOrNone?: string;
    readonly systemFields: readonly string[];
    readonly onCreate: readonly string[];
    readonly onUpdate: readonly string[];
    readonly systemMembers: readonly string[];
}

export const EMPTY_SCRIPT_BODY: ScriptBody = {coreImports: [], imports: [], constants: [], componentFields: [], queryComponents: [], systemFields: [], onCreate: [], onUpdate: [], systemMembers: []};

const CORE_CLASS_IMPORTS: readonly string[] = ["Component", "System"];

function indented(lines: readonly string[], depth: number): string[] {
    return lines.map(line => line.length === 0 ? line : INDENT.repeat(depth) + line);
}

function separated(lines: readonly string[]): string[] {
    return lines.length === 0 ? [] : ["", ...lines];
}

function systemGroupLines(systemGroupOrNone: string | undefined): string[] {
    if (systemGroupOrNone === undefined) return [];
    return ["", ...indented(["protected override systemGroup() {", `${INDENT}return ${systemGroupOrNone};`, "}"], 1)];
}

export function scriptTemplate(name: string, body: ScriptBody = EMPTY_SCRIPT_BODY): ScriptTemplate {
    const componentName = scriptComponentName(name);
    const systemName = componentName + SYSTEM_SUFFIX;
    const queryField = `_${lowerFirst(componentName)}Entities`;
    const coreImports = [...new Set([...CORE_CLASS_IMPORTS, ...body.coreImports])].sort();
    const lines = [
        `import {${coreImports.join(", ")}} from "${ENGINE_CORE_MODULE}";`,
        ...body.imports,
        ...separated(body.constants),
        "",
        `export class ${componentName} extends Component {`,
        ...indented(body.componentFields, 1),
        "}",
        "",
        `export class ${systemName} extends System {`,
        `${INDENT}private readonly ${queryField} = this.createEntityQuery([${[componentName, ...body.queryComponents].join(", ")}]);`,
        ...indented(body.systemFields, 1),
        ...systemGroupLines(body.systemGroupOrNone),
        "",
        `${INDENT}protected onCreate(): void {`,
        `${INDENT}${INDENT}this.requireAllForUpdate(this.${queryField});`,
        ...indented(body.onCreate, 2),
        `${INDENT}}`,
        "",
        `${INDENT}onUpdate(): void {`,
        ...indented(body.onUpdate, 2),
        `${INDENT}}`,
        ...indented(separated(body.systemMembers), 1),
        "}",
        "",
    ];
    return {fileStem: lowerFirst(componentName), componentName, systemName, text: lines.join(LINE_BREAK)};
}

export function prefabTemplateText(rootName: string): string {
    return sceneDocumentText({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{id: FIRST_SCENE_ENTITY_ID, name: rootName, enabled: true, components: {}}],
    });
}
