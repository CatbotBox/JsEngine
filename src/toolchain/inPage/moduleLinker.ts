import {relative} from "path";
import * as ts from "typescript";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {compilerHostOf} from "../generate/compilerHost";
import {isInside, projectCompilerOptions} from "../generate/projectSources";
import {engineImportError} from "../build/engineImportCheck";
import {ENGINE_IMPORT_PREFIX} from "../projectLayout";
import {slashed} from "../repoPaths";
import {base64Of} from "../../editor/project/base64";
import {joinedSourceMap} from "./joinedSourceMap";
import type {ModuleMap} from "./joinedSourceMap";
import type {EngineNames} from "./engineParts";
import type {LinkedEngine} from "./linkedEngine";
import {prebuiltEngineExport} from "./prebuiltEngineExports";

export const LinkedFor = {
    Editor: "editor",
    Website: "website",
} as const;

export type LinkedFor = typeof LinkedFor[keyof typeof LinkedFor];

export interface LinkRequest {
    readonly projectFolder: string;
    readonly entry: string;
    readonly engine: LinkedEngine;
    readonly constants: Readonly<Record<string, string>>;
}

export type LinkResult =
    | {readonly ok: true; readonly code: string; readonly inputs: readonly string[]}
    | {readonly ok: false; readonly errors: readonly string[]};

interface CompiledModule {
    readonly source: string;
    readonly code: string;
    readonly mappings: string;
    readonly specifiers: readonly string[];
    readonly engineNames: ReadonlyMap<string, EngineNames>;
    readonly errors: readonly string[];
}

interface LinkedModule {
    readonly file: string;
    readonly compiled: CompiledModule;
    readonly imports: ReadonlyMap<string, string>;
}

const LINE_BREAK = "\n";
const NO_ENGINE_NAMES: ReadonlyMap<string, EngineNames> = new Map();
const EVERY_NAME: EngineNames = "every";
const JSON_SUFFIX = ".json";
const DECLARATION_SUFFIX = ".d.ts";
const SOURCE_MAP_COMMENT = /\n?\/\/# sourceMappingURL=.*$/;
const REQUIRE = "require";
const MESSAGE_CHAIN_SEPARATOR = " ";
export const TOP_LEVEL_AWAIT_ERROR = "awaits outside a function; the editor in a browser cannot run that, so move it into an async function";
const SOURCE_MAP_PREFIX = "//# sourceMappingURL=data:application/json;base64,";
const LOADER = [
    "const $loaded = new Map();",
    "function $load(file) {",
    "const known = $loaded.get(file);",
    "if (known !== undefined) return known.exports;",
    "const module = {exports: {}}, [run, imports] = $modules[file];",
    "$loaded.set(file, module);",
    "run(module.exports, specifier => {",
    "if (imports[specifier] === undefined) throw new Error(`${specifier} is not loaded with the game: import() needs a path written out in the code`);",
    "return imports[specifier]();",
    "}, module);",
    "return module.exports;",
    "}",
].join(" ");

const {moduleResolution: _, ...OPTIONS_FOR_ONE_FILE} = projectCompilerOptions();
const COMPILER_OPTIONS: ts.CompilerOptions = {
    ...OPTIONS_FOR_ONE_FILE,
    module: ts.ModuleKind.CommonJS,
    esModuleInterop: false,
    sourceMap: true,
    noEmit: false,
};

function lineOf(text: string, position: number): number {
    return text.slice(0, position).split(LINE_BREAK).length;
}

function isFunctionScope(node: ts.Node): boolean {
    return ts.isFunctionLike(node) || ts.isClassStaticBlockDeclaration(node);
}

function awaitsOutsideFunctions(node: ts.Node): boolean {
    if (ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier !== undefined)) return true;
    return !isFunctionScope(node) && ts.forEachChild(node, awaitsOutsideFunctions) === true;
}

function engineNamesImportedBy(statement: ts.Statement): EngineNames {
    const named = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : ts.isExportDeclaration(statement) ? statement.exportClause : undefined;
    if (named === undefined || !(ts.isNamedImports(named) || ts.isNamedExports(named))) return EVERY_NAME;
    return new Set([...named.elements].map(({propertyName, name}) => (propertyName ?? name).text));
}

function engineNamesIn(file: ts.SourceFile): ReadonlyMap<string, EngineNames> {
    const names = new Map<string, EngineNames>();
    for (const statement of file.statements) {
        if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || statement.moduleSpecifier === undefined || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
        const {text} = statement.moduleSpecifier;
        if (text.startsWith(ENGINE_IMPORT_PREFIX)) names.set(text, bothNames(names.get(text), engineNamesImportedBy(statement)));
    }
    return names;
}

function bothNames(knownOrNone: EngineNames | undefined, more: EngineNames): EngineNames {
    return knownOrNone === undefined ? more : knownOrNone === EVERY_NAME || more === EVERY_NAME ? EVERY_NAME : new Set([...knownOrNone, ...more]);
}

function requiredSpecifiers(found: Set<string>): ts.TransformerFactory<ts.SourceFile> {
    return context => root => {
        const visit = (node: ts.Node): ts.Node => {
            if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === REQUIRE) {
                const [specifier] = node.arguments;
                if (specifier !== undefined && ts.isStringLiteral(specifier)) found.add(specifier.text);
            }
            return ts.visitEachChild(node, visit, context);
        };
        return ts.visitNode(root, visit, ts.isSourceFile);
    };
}

function syntaxErrorText(source: string, {start, messageText}: ts.Diagnostic): string {
    return `:${lineOf(source, start ?? 0)} ${ts.flattenDiagnosticMessageText(messageText, MESSAGE_CHAIN_SEPARATOR)}`;
}

function compiledJson(source: string): CompiledModule {
    return {source, code: `const value = ${source.trim()};${LINE_BREAK}module.exports = {...(Array.isArray(value) ? {} : value), default: value, __esModule: true};`, mappings: "", specifiers: [], engineNames: NO_ENGINE_NAMES, errors: []};
}

function compiledScript(file: string, source: string, linkedFor: LinkedFor): CompiledModule {
    const specifiers = new Set<string>();
    const {outputText, sourceMapText, diagnostics = []} = ts.transpileModule(source, {
        fileName: file,
        compilerOptions: {...COMPILER_OPTIONS, removeComments: linkedFor === LinkedFor.Website},
        reportDiagnostics: true,
        transformers: {after: [requiredSpecifiers(specifiers)]},
    });
    const errors = diagnostics.map(diagnostic => syntaxErrorText(source, diagnostic));
    const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    if (awaitsOutsideFunctions(parsed)) errors.push(` ${TOP_LEVEL_AWAIT_ERROR}`);
    const {mappings} = JSON.parse(sourceMapText!) as {readonly mappings: string};
    return {source, code: outputText.replace(SOURCE_MAP_COMMENT, ""), mappings, specifiers: [...specifiers], engineNames: engineNamesIn(parsed), errors};
}

function constantLine(name: string, value: string): string {
    return name.includes(".") ? `${name} = ${value};` : `const ${name} = ${value};`;
}

class Link {
    private readonly modules = new Map<string, LinkedModule>();
    private readonly engineNames = new Map<string, EngineNames>();
    private readonly errors: string[] = [];
    private readonly host: ts.CompilerHost;
    private readonly resolutions: ts.ModuleResolutionCache;
    private readonly options = projectCompilerOptions();

    public constructor(private readonly request: LinkRequest, fileSystem: ToolchainFileSystem, private readonly linkedFor: LinkedFor, private readonly compiledOf: (file: string) => CompiledModule) {
        this.host = compilerHostOf(fileSystem);
        this.resolutions = ts.createModuleResolutionCache(request.projectFolder, file => this.host.getCanonicalFileName(file), this.options);
    }

    public run(): LinkResult {
        this.add(slashed(this.request.entry));
        return this.errors.length > 0 ? {ok: false, errors: this.errors} : {ok: true, code: this.code(), inputs: [...this.modules.keys()]};
    }

    private add(file: string): void {
        if (this.modules.has(file)) return;
        const compiled = this.compiledOf(file), imports = new Map<string, string>();
        this.modules.set(file, {file, compiled, imports});
        this.errors.push(...compiled.errors.map(error => this.projectPath(file) + error));
        for (const specifier of compiled.specifiers) {
            const loading = specifier.startsWith(ENGINE_IMPORT_PREFIX) ? this.engineModule(file, specifier, compiled.engineNames.get(specifier) ?? EVERY_NAME) : this.projectModule(file, specifier);
            if (loading !== undefined) imports.set(specifier, loading);
        }
    }

    private projectPath(file: string): string {
        return slashed(relative(this.request.projectFolder, file));
    }

    private engineModule(importer: string, specifier: string, names: EngineNames): string | undefined {
        const entryPoint = specifier.slice(ENGINE_IMPORT_PREFIX.length);
        if (!this.request.engine.entryPoints.has(entryPoint)) {
            this.errors.push(`${this.projectPath(importer)}: ${engineImportError(specifier) ?? `${specifier} does not run in a browser`}`);
            return undefined;
        }
        this.engineNames.set(entryPoint, bothNames(this.engineNames.get(entryPoint), names));
        return prebuiltEngineExport(entryPoint);
    }

    private projectModule(importer: string, specifier: string): string | undefined {
        const resolved = ts.resolveModuleName(specifier, importer, this.options, this.host, this.resolutions).resolvedModule?.resolvedFileName;
        if (resolved === undefined || resolved.endsWith(DECLARATION_SUFFIX)) {
            this.errors.push(`${this.projectPath(importer)} imports "${specifier}", which is not a file of the project or a part of the engine; installed packages are not available in a browser`);
            return undefined;
        }
        if (!isInside(this.request.projectFolder, resolved)) {
            this.errors.push(`${this.projectPath(importer)} imports "${specifier}", which is outside the project`);
            return undefined;
        }
        this.add(resolved);
        return `$load(${JSON.stringify(this.projectPath(resolved))})`;
    }

    private code(): string {
        const lines = [
            ...this.request.engine.codeWith(this.engineNames).split(LINE_BREAK),
            Object.entries(this.request.constants).map(([name, value]) => constantLine(name, value)).join(" "),
            LOADER,
            "const $modules = {",
        ];
        const maps: ModuleMap[] = [];
        for (const {file, compiled, imports} of this.modules.values()) {
            lines.push(`${JSON.stringify(this.projectPath(file))}: [function (exports, require, module) {`);
            maps.push({source: file, text: compiled.source, mappings: compiled.mappings, firstLine: lines.length});
            lines.push(...compiled.code.split(LINE_BREAK), `}, {${[...imports].map(([specifier, loading]) => `${JSON.stringify(specifier)}: () => ${loading}`).join(", ")}}],`);
        }
        lines.push("};", `$load(${JSON.stringify(this.projectPath(slashed(this.request.entry)))});`);
        if (this.linkedFor === LinkedFor.Editor) lines.push(SOURCE_MAP_PREFIX + base64Of(joinedSourceMap(maps)));
        lines.push("");
        return lines.join(LINE_BREAK);
    }
}

export class ModuleLinker {
    private readonly compiled = new Map<string, CompiledModule>();

    public constructor(private readonly fileSystem: ToolchainFileSystem, private readonly linkedFor: LinkedFor = LinkedFor.Editor) {
    }

    public link(request: LinkRequest): LinkResult {
        const result = new Link(request, this.fileSystem, this.linkedFor, file => this.compiledOf(file)).run();
        if (result.ok) this.forgetAllBut(new Set(result.inputs));
        return result;
    }

    private compiledOf(file: string): CompiledModule {
        const source = this.fileSystem.readText(file), known = this.compiled.get(file);
        if (known !== undefined && known.source === source) return known;
        const compiled = file.endsWith(JSON_SUFFIX) ? compiledJson(source) : compiledScript(file, source, this.linkedFor);
        this.compiled.set(file, compiled);
        return compiled;
    }

    private forgetAllBut(used: ReadonlySet<string>): void {
        for (const file of [...this.compiled.keys()]) if (!used.has(file)) this.compiled.delete(file);
    }
}
