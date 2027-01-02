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
import {prebuiltEngineExport} from "./prebuiltEngineExports";

export interface LinkRequest {
    readonly projectFolder: string;
    readonly entry: string;
    readonly engineUrl: string;
    readonly engineEntryPoints: ReadonlySet<string>;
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
    readonly errors: readonly string[];
}

interface LinkedModule {
    readonly file: string;
    readonly compiled: CompiledModule;
    readonly imports: ReadonlyMap<string, string>;
}

const LINE_BREAK = "\n";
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

function syntaxErrorText(source: string, {start = 0, messageText}: ts.Diagnostic): string {
    return `:${lineOf(source, start)}:${start - source.lastIndexOf(LINE_BREAK, start - 1)} ${ts.flattenDiagnosticMessageText(messageText, MESSAGE_CHAIN_SEPARATOR)}`;
}

function compiledJson(source: string): CompiledModule {
    return {source, code: `const value = ${source.trim()};${LINE_BREAK}module.exports = {...(Array.isArray(value) ? {} : value), default: value, __esModule: true};`, mappings: "", specifiers: [], errors: []};
}

function compiledScript(file: string, source: string): CompiledModule {
    const specifiers = new Set<string>();
    const {outputText, sourceMapText, diagnostics = []} = ts.transpileModule(source, {
        fileName: file,
        compilerOptions: COMPILER_OPTIONS,
        reportDiagnostics: true,
        transformers: {after: [requiredSpecifiers(specifiers)]},
    });
    const errors = diagnostics.map(diagnostic => syntaxErrorText(source, diagnostic));
    if (awaitsOutsideFunctions(ts.createSourceFile(file, source, ts.ScriptTarget.Latest))) errors.push(` ${TOP_LEVEL_AWAIT_ERROR}`);
    const {mappings} = JSON.parse(sourceMapText!) as {readonly mappings: string};
    return {source, code: outputText.replace(SOURCE_MAP_COMMENT, ""), mappings, specifiers: [...specifiers], errors};
}

function constantLine(name: string, value: string): string {
    return name.includes(".") ? `${name} = ${value};` : `const ${name} = ${value};`;
}

class Link {
    private readonly modules = new Map<string, LinkedModule>();
    private readonly engineNames = new Map<string, string>();
    private readonly errors: string[] = [];
    private readonly host: ts.CompilerHost;
    private readonly resolutions: ts.ModuleResolutionCache;
    private readonly options = projectCompilerOptions();

    public constructor(private readonly request: LinkRequest, fileSystem: ToolchainFileSystem, private readonly compiledOf: (file: string) => CompiledModule) {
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
            const loading = specifier.startsWith(ENGINE_IMPORT_PREFIX) ? this.engineModule(file, specifier) : this.projectModule(file, specifier);
            if (loading !== undefined) imports.set(specifier, loading);
        }
    }

    private projectPath(file: string): string {
        return slashed(relative(this.request.projectFolder, file));
    }

    private engineModule(importer: string, specifier: string): string | undefined {
        const entryPoint = specifier.slice(ENGINE_IMPORT_PREFIX.length);
        if (!this.request.engineEntryPoints.has(entryPoint)) {
            this.errors.push(`${this.projectPath(importer)}: ${engineImportError(specifier) ?? `${specifier} does not run in a browser`}`);
            return undefined;
        }
        const name = prebuiltEngineExport(entryPoint);
        this.engineNames.set(entryPoint, name);
        return name;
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
        return `$load(${JSON.stringify(resolved)})`;
    }

    private code(): string {
        const lines = [
            `import {${[...this.engineNames.values()].join(", ")}} from ${JSON.stringify(this.request.engineUrl)};`,
            Object.entries(this.request.constants).map(([name, value]) => constantLine(name, value)).join(" "),
            LOADER,
            "const $modules = {",
        ];
        const maps: ModuleMap[] = [];
        for (const {file, compiled, imports} of this.modules.values()) {
            lines.push(`${JSON.stringify(file)}: [function (exports, require, module) {`);
            maps.push({source: file, text: compiled.source, mappings: compiled.mappings, firstLine: lines.length});
            for (const line of compiled.code.split(LINE_BREAK)) lines.push(line);
            lines.push(`}, {${[...imports].map(([specifier, loading]) => `${JSON.stringify(specifier)}: () => ${loading}`).join(", ")}}],`);
        }
        lines.push("};", `$load(${JSON.stringify(slashed(this.request.entry))});`, SOURCE_MAP_PREFIX + base64Of(joinedSourceMap(maps)), "");
        return lines.join(LINE_BREAK);
    }
}

export class ModuleLinker {
    private readonly compiled = new Map<string, CompiledModule>();

    public constructor(private readonly fileSystem: ToolchainFileSystem) {
    }

    public link(request: LinkRequest): LinkResult {
        const result = new Link(request, this.fileSystem, file => this.compiledOf(file)).run();
        if (result.ok) this.forgetAllBut(new Set(result.inputs));
        return result;
    }

    private compiledOf(file: string): CompiledModule {
        const source = this.fileSystem.readText(file), known = this.compiled.get(file);
        if (known !== undefined && known.source === source) return known;
        const compiled = file.endsWith(JSON_SUFFIX) ? compiledJson(source) : compiledScript(file, source);
        this.compiled.set(file, compiled);
        return compiled;
    }

    private forgetAllBut(used: ReadonlySet<string>): void {
        for (const file of [...this.compiled.keys()]) if (!used.has(file)) this.compiled.delete(file);
    }
}
