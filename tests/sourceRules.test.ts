import {describe, expect, test} from "../src/engine/testing/harness";
import type * as Fs from "fs";
import type * as Path from "path";
import type * as TypeScript from "typescript";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;
const ts = require("typescript") as typeof TypeScript;

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "src");
const DEMO = path.join(ROOT, "demo");
const TYPESCRIPT_EXTENSION = ".ts";
const TEST_SUFFIX = ".test.ts";
const BUILD_OUTPUT_DIRECTORIES = new Set(["dist", "dist-prod", "node_modules"]);

const NODE_API_USE = /require\("(fs|path|os|zlib|worker_threads|util|readline|http|https|net|crypto|stream)"\)|from "(node:)?(fs|path|os|zlib|worker_threads|util|perf_hooks|timers|readline|http|https|net|crypto|stream)"|process\.(stdout|stdin|env)/;
const NODE_API_HOSTS = ["src/hosts/terminal/", "src/hosts/desktop/", "src/hosts/server/", "src/editor/desktop/", "src/toolchain/"];

const BUN_TEST_IMPORT = /from\s+["']bun:test["']|require\(\s*["']bun:test["']\s*\)/;
const HARNESS = path.join(SRC, "engine", "testing", "harness.ts");
const SUITE_ROOTS = [SRC, DEMO];

const SOURCE_IMPORT = /(?:from|import|require)\s*\(?\s*["'](\.{1,2}(?:\/[^"']*)?|@jsengine\/[^"']*)["']/g;
const RESOLVE_SUFFIXES = ["", ".ts", ".js", "/index.ts"];

const BACKENDS = ["backends/cells", "backends/pixels", "backends/gpu"];
const TERMINAL_INPUT = "hosts/terminalInput";
const DEMO_BACKENDS = ["demo backend cells", "demo backend pixels", "demo backend gpu"];
const EDITOR_PROTOCOL = "editor protocol";
const EDITOR_MODEL = "editor model";
const EDITOR_MODEL_IMPORTS = ["engine", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL];
const DEMO_GENERATED = "demo generated";
const DEMO_LAYER_PREFIX = /^demo\b/;
const EDITOR_APP = "editor app";
const EDITOR_APP_IMPORTS = ["engine", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, EDITOR_APP];
const EDITOR_APP_BACKENDS = ["editor app backend cells", "editor app backend pixels", "editor app backend gpu"];
const EDITOR_APP_GENERATED = "editor app generated";
const EDITOR_APP_RELATIVE_IMPORT_LAYERS = [...EDITOR_APP_IMPORTS.filter(layer => layer !== "engine"), ...EDITOR_APP_BACKENDS, EDITOR_APP_GENERATED];

const ALLOWED_LAYERS: Readonly<Record<string, readonly string[]>> = {
    "engine": ["engine"],
    "backends/cells": ["engine", "backends/cells"],
    "backends/pixels": ["engine", "backends/pixels"],
    "backends/gpu": ["engine", "backends/pixels", "backends/gpu"],
    [TERMINAL_INPUT]: ["engine", TERMINAL_INPUT],
    "hosts/terminal": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal"],
    "hosts/web": ["engine", ...BACKENDS, "hosts/web"],
    "hosts/desktop": ["engine", "hosts/desktop"],
    "hosts/server": ["engine", "hosts/server"],
    "editor project": ["engine", "editor project"],
    [EDITOR_PROTOCOL]: ["engine", "editor project", EDITOR_PROTOCOL],
    [EDITOR_MODEL]: EDITOR_MODEL_IMPORTS,
    "editor": ["engine", ...BACKENDS, "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, "editor"],
    "editor launch": ["engine", ...BACKENDS, "hosts/web", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, "editor", "editor launch"],
    "editor desktop": ["engine", ...BACKENDS, "editor project", "hosts/desktop", "hosts/server", "editor desktop"],
    [EDITOR_APP]: EDITOR_APP_IMPORTS,
    "editor app backend cells": ["engine", "backends/cells", EDITOR_APP, "editor app backend cells"],
    "editor app backend pixels": ["engine", "backends/pixels", EDITOR_APP, "editor app backend pixels"],
    "editor app backend gpu": ["engine", "backends/pixels", "backends/gpu", EDITOR_APP, "editor app backend gpu"],
    [EDITOR_APP_GENERATED]: ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "editor launch", EDITOR_APP, ...EDITOR_APP_BACKENDS, EDITOR_APP_GENERATED, "hosts/server"],
    "demo": ["engine", "demo"],
    "demo backend cells": ["engine", "backends/cells", "demo", "demo backend cells"],
    "demo backend pixels": ["engine", "backends/pixels", "demo", "demo backend pixels"],
    "demo backend gpu": ["engine", "backends/pixels", "backends/gpu", "demo", "demo backend gpu"],
    "demo launch": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "demo", ...DEMO_BACKENDS, "demo launch"],
    "demo generated": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "editor launch", "demo", ...DEMO_BACKENDS, "demo generated", "hosts/server"],
    "toolchain": ["engine", ...BACKENDS, TERMINAL_INPUT, "hosts/terminal", "hosts/web", "hosts/desktop", "editor project", EDITOR_PROTOCOL, EDITOR_MODEL, "editor", "editor desktop", "toolchain", "hosts/server"],
};

const UNSCHEDULED = "unscheduled";

const WRONG_DIRECTION_ALLOWLIST_REMOVED_IN_STEP: Readonly<Record<string, number | typeof UNSCHEDULED>> = {};
const WRONG_DIRECTION_ALLOWLIST = Object.keys(WRONG_DIRECTION_ALLOWLIST_REMOVED_IN_STEP);
const DEMO_LAUNCH_ENTRY = "index.ts";
const DEMO_BACKEND_FOLDER = "backend";
const DEMO_GENERATED_FOLDER = "generated";
const GENERATED_INPUT_ACTIONS_FILE = "inputActions.ts";
const GENERATED_RESOURCES_FILE = "resources.ts";
const GENERATED_BACKEND_FILE = /\.(cells|pixels|gpu)\.ts$/;
const EDITOR_LAUNCH_FOLDER = "launch";
const EDITOR_PROJECT_FOLDER = "project";
const EDITOR_DESKTOP_FOLDER = "desktop";
const EDITOR_MODEL_FOLDER = "model";
const EDITOR_APP_FOLDER = "app";
const EDITOR_APP_ROOT = path.join(SRC, "editor", EDITOR_APP_FOLDER);
const EDITOR_PROTOCOL_FILES = ["editorProtocol.ts", "editorProtocolGuards.ts", "editorProtocol.test.ts"];
const EDITOR_SOURCES = "src/editor/";
const ENGINE_BLUEPRINT_SOURCES = "src/engine/blueprints/";
const BLUEPRINT_RUNTIME = /^src\/engine\/blueprints\/(index|blueprintRuntime|blueprintTrace\w*)\.ts$/;
const GENERATED_MAIN_PREFIX = "main.";
const GENERATED_EDITOR_MAIN_PREFIX = "main.editor-";
const SIDE_EFFECT_FREE_ROOTS = [path.join(SRC, "engine"), path.join(SRC, "backends")];
const TOOLCHAIN_ROOT = path.join(SRC, "toolchain");
const BUNDLER_CALL = "await Bun.build(";
const BUNDLER_CALLERS = ["src/toolchain/build/bundleMetafile.ts", "src/toolchain/build/windowBuild.ts", "src/toolchain/inPage/inPageProjectsBuild.ts", "src/toolchain/inPage/prebuiltEngine.ts", "src/toolchain/inPage/websiteEngine.ts"];
const TOP_LEVEL_STATEMENT_ALLOWLIST: readonly string[] = [];
const COLOR_SOURCE_ROOTS = [SRC, DEMO, ...["docs", "scripts", "bench", "tests"].map(folder => path.join(ROOT, folder))];
const PACKED_HEX_NUMBER = /\b0x[0-9a-f]{6}\b/i;
const COLOR_TYPE = /^(Text)?Color$/;
const COLOR_NAME = /(colou?r|rgb|tint)s?$/i;
const LINE_BREAK = /\r?\n/;
const GENERATED_FOLDER = "generated";
const GENERATED_HOSTED_PROJECTS = /^generated\/projects[./]/;
const SOURCE_SCAN_TIMEOUT_MS = 60_000;
const DECLARATION_STATEMENT_KINDS: ReadonlySet<TypeScript.SyntaxKind> = new Set([
    ts.SyntaxKind.ImportDeclaration,
    ts.SyntaxKind.ImportEqualsDeclaration,
    ts.SyntaxKind.ExportDeclaration,
    ts.SyntaxKind.FunctionDeclaration,
    ts.SyntaxKind.ClassDeclaration,
    ts.SyntaxKind.InterfaceDeclaration,
    ts.SyntaxKind.TypeAliasDeclaration,
    ts.SyntaxKind.EnumDeclaration,
    ts.SyntaxKind.ModuleDeclaration,
    ts.SyntaxKind.VariableStatement,
]);
const ENGINE_WORLD_SOURCE = "src/engine/core/world.ts";
const ENGINE_START_GAME_SOURCE = "src/engine/project/startGame.ts";
const SOURCE_PREFIX = "src/";
const PACKAGE_MANIFEST_FILE = "package.json";
const PACKAGE_SCOPE = "@jsengine/";
const PACKAGE_ROOT_EXPORT = ".";
const BARREL_FILE = "index.ts";

interface PackageManifest {
    readonly name: string;
    readonly workspaces?: readonly string[];
    readonly exports?: Readonly<Record<string, string>>;
}

interface DemoImport {
    readonly importer: string;
    readonly specifier: string;
    readonly target: string | undefined;
}

function readPackageManifest(folder: string): PackageManifest {
    return JSON.parse(fs.readFileSync(path.join(folder, PACKAGE_MANIFEST_FILE), "utf8")) as PackageManifest;
}

function exportedBarrels(): ReadonlyMap<string, string> {
    return new Map((readPackageManifest(ROOT).workspaces ?? []).flatMap(workspace => {
        const folder = path.join(ROOT, workspace);
        const {name, exports} = readPackageManifest(folder);
        return Object.entries(exports ?? {}).map(([subpath, target]): [string, string] => [name + subpath.slice(PACKAGE_ROOT_EXPORT.length), path.join(folder, target)]);
    }));
}

const EXPORTED_BARRELS = exportedBarrels();

function memoized<Result>(compute: (key: string) => Result): (key: string) => Result {
    const results = new Map<string, Result>();
    return key => {
        if (!results.has(key)) results.set(key, compute(key));
        return results.get(key)!;
    };
}

const sourceText = memoized(file => fs.readFileSync(file, "utf8"));
const isFile = memoized(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
const typeScriptFilesUnder: (directory: string) => string[] = memoized(directory =>
    fs.readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) return BUILD_OUTPUT_DIRECTORIES.has(entry.name) ? [] : typeScriptFilesUnder(full);
        return entry.name.endsWith(TYPESCRIPT_EXTENSION) ? [full] : [];
    }));

function fromRoot(file: string): string {
    return path.relative(ROOT, file).replace(/\\/g, "/");
}

function linesMatching(files: readonly string[], pattern: RegExp): string[] {
    return files.flatMap(file => sourceText(file).split(/\r?\n/).flatMap((line, index) =>
        pattern.test(line) ? [`${fromRoot(file)}:${index + 1}: ${line.trim()}`] : []));
}

function editorAppLayerOf(pathInApp: readonly string[]): string {
    const file = pathInApp.at(-1)!;
    if (!pathInApp.slice(0, -1).includes(GENERATED_FOLDER) || file === GENERATED_INPUT_ACTIONS_FILE) return EDITOR_APP;
    if (GENERATED_HOSTED_PROJECTS.test(pathInApp.join("/"))) return EDITOR_APP_GENERATED;
    const generatedBackend = GENERATED_BACKEND_FILE.exec(file)?.[1];
    return generatedBackend === undefined ? EDITOR_APP_GENERATED : `${EDITOR_APP} backend ${generatedBackend}`;
}

function layerOf(file: string): string | undefined {
    const [top, second, third, ...rest] = fromRoot(file).split("/"), [fourth] = rest;
    if (top === "src" && (second === "hosts" || second === "backends")) return `${second}/${third}`;
    if (top === "src" && second === "editor" && third === EDITOR_LAUNCH_FOLDER) return "editor launch";
    if (top === "src" && second === "editor" && third === EDITOR_PROJECT_FOLDER) return "editor project";
    if (top === "src" && second === "editor" && third === EDITOR_DESKTOP_FOLDER) return "editor desktop";
    if (top === "src" && second === "editor" && third === EDITOR_MODEL_FOLDER) return EDITOR_MODEL;
    if (top === "src" && second === "editor" && third === EDITOR_APP_FOLDER) return editorAppLayerOf(rest);
    if (top === "src" && second === "editor" && fourth === undefined && EDITOR_PROTOCOL_FILES.includes(third)) return EDITOR_PROTOCOL;
    if (top === "src") return second;
    if (top === "demo" && third === DEMO_BACKEND_FOLDER) return `demo backend ${fourth}`;
    const generatedBackend = top === "demo" && third === DEMO_GENERATED_FOLDER ? GENERATED_BACKEND_FILE.exec(fourth)?.[1] : undefined;
    if (generatedBackend !== undefined) return `demo backend ${generatedBackend}`;
    const isGameGeneratedFile = fourth === GENERATED_INPUT_ACTIONS_FILE || fourth === GENERATED_RESOURCES_FILE;
    if (top === "demo" && third === DEMO_GENERATED_FOLDER && isGameGeneratedFile) return "demo";
    if (top === "demo" && third === DEMO_GENERATED_FOLDER && fourth !== undefined) return "demo generated";
    if (top === "demo") return third === DEMO_LAUNCH_ENTRY ? "demo launch" : "demo";
    return undefined;
}

function resolvedImport(importer: string, specifier: string): string | undefined {
    if (specifier.startsWith(PACKAGE_SCOPE)) return EXPORTED_BARRELS.get(specifier);
    const base = path.resolve(path.dirname(importer), specifier);
    return RESOLVE_SUFFIXES.map(suffix => base + suffix).find(isFile);
}

function layerOfTarget(file: string): string {
    return layerOf(file) ?? fromRoot(file);
}

let wrongDirectionImportsFound: readonly string[] | undefined;

function wrongDirectionImports(): readonly string[] {
    wrongDirectionImportsFound ??= findWrongDirectionImports();
    return wrongDirectionImportsFound;
}

function findWrongDirectionImports(): string[] {
    const importers = [...typeScriptFilesUnder(SRC), ...typeScriptFilesUnder(DEMO)];
    const found = importers.flatMap(importer => {
        const allowed = ALLOWED_LAYERS[layerOf(importer)!];
        return [...sourceText(importer).matchAll(SOURCE_IMPORT)].flatMap(match => {
            const target = resolvedImport(importer, match[1]);
            if (target === undefined || allowed.includes(layerOfTarget(target))) return [];
            return [`${fromRoot(importer)} -> ${fromRoot(target)}`];
        });
    });
    return [...new Set(found)];
}

function specifiersOf(file: string): string[] {
    return [...sourceText(file).matchAll(SOURCE_IMPORT)].map(match => match[1]);
}

function importsOf(file: string): string[] {
    return specifiersOf(file).flatMap(specifier => {
        const target = resolvedImport(file, specifier);
        return target === undefined ? [] : [target];
    });
}

function importClosure(entries: readonly string[]): string[] {
    const reached = [...entries];
    const seen = new Set(reached);
    for (let i = 0; i < reached.length; i++) {
        for (const target of importsOf(reached[i])) {
            if (seen.has(target)) continue;
            seen.add(target);
            reached.push(target);
        }
    }
    return reached;
}

function statementsOtherThanDeclarations(file: string, source: TypeScript.SourceFile, statements: readonly TypeScript.Statement[]): string[] {
    return statements.flatMap(statement => {
        const namespaceBody = ts.isModuleDeclaration(statement) ? statement.body : undefined;
        if (namespaceBody !== undefined && ts.isModuleBlock(namespaceBody)) return statementsOtherThanDeclarations(file, source, namespaceBody.statements);
        if (DECLARATION_STATEMENT_KINDS.has(statement.kind)) return [];
        const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
        return [`${fromRoot(file)}:${line}: ${ts.SyntaxKind[statement.kind]}: ${statement.getText(source).split(LINE_BREAK)[0]}`];
    });
}

function topLevelStatementsOtherThanDeclarations(file: string): string[] {
    const source = ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true);
    return statementsOtherThanDeclarations(file, source, source.statements);
}

function isColorName(name: TypeScript.Node, source: TypeScript.SourceFile): boolean {
    return COLOR_NAME.test(name.getText(source));
}

function isColorOf(value: TypeScript.Node, source: TypeScript.SourceFile): boolean {
    const parent = value.parent;
    if (ts.isAsExpression(parent) && COLOR_TYPE.test(parent.type.getText(source))) return true;
    if (ts.isParenthesizedExpression(parent) || ts.isConditionalExpression(parent) || ts.isArrayLiteralExpression(parent) || ts.isAsExpression(parent)) return isColorOf(parent, source);
    if (ts.isCallExpression(parent)) return ts.isPropertyAccessExpression(parent.expression) && COLOR_TYPE.test(parent.expression.expression.getText(source));
    if (ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isParameter(parent)) return isColorName(parent.name, source);
    return ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && isColorName(parent.left, source);
}

function colorsWrittenAsNumbers(file: string, text: string): string[] {
    if (!PACKED_HEX_NUMBER.test(text)) return [];
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), found: string[] = [];
    const visit = (node: TypeScript.Node): void => {
        if (ts.isNumericLiteral(node) && PACKED_HEX_NUMBER.test(node.getText(source)) && isColorOf(node, source)) {
            found.push(`${fromRoot(file)}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: ${node.getText(source)}`);
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
}

function generatedGameMains(demo: string): string[] {
    const folder = path.join(DEMO, demo, DEMO_GENERATED_FOLDER);
    if (!fs.existsSync(folder)) return [];
    return fs.readdirSync(folder)
        .filter(name => name.startsWith(GENERATED_MAIN_PREFIX) && name.endsWith(TYPESCRIPT_EXTENSION) && !name.startsWith(GENERATED_EDITOR_MAIN_PREFIX))
        .map(name => path.join(folder, name));
}

function demoImports(): DemoImport[] {
    return typeScriptFilesUnder(DEMO).flatMap(importer => specifiersOf(importer).map(specifier => ({importer, specifier, target: resolvedImport(importer, specifier)})));
}

function isPackageImport(demoImport: DemoImport): boolean {
    return demoImport.specifier.startsWith(PACKAGE_SCOPE);
}

function describeDemoImport({importer, specifier}: DemoImport): string {
    return `${fromRoot(importer)} -> ${specifier}`;
}

function isSourceBarrel(file: string): boolean {
    return fs.existsSync(file) && path.basename(file) === BARREL_FILE && fromRoot(file).startsWith(SOURCE_PREFIX);
}

function gameEntries(): string[] {
    const demoNames = fs.readdirSync(DEMO, {withFileTypes: true}).filter(entry => entry.isDirectory()).map(entry => entry.name);
    const handWrittenEntries = demoNames.map(name => path.join(DEMO, name, DEMO_LAUNCH_ENTRY)).filter(file => fs.existsSync(file));
    return [...demoNames.flatMap(generatedGameMains), ...handWrittenEntries];
}

function editorAppRelativeImportsOutsideTheEditor(): string[] {
    return typeScriptFilesUnder(EDITOR_APP_ROOT).flatMap(importer => specifiersOf(importer).flatMap(specifier => {
        const target = specifier.startsWith(PACKAGE_SCOPE) ? undefined : resolvedImport(importer, specifier);
        return target === undefined || EDITOR_APP_RELATIVE_IMPORT_LAYERS.includes(layerOfTarget(target)) ? [] : [`${fromRoot(importer)} -> ${specifier}`];
    }));
}

describe("source rules", () => {
    test("only src/hosts/terminal, src/hosts/desktop, src/hosts/server, src/editor/desktop and src/toolchain touch node APIs among the non-test files under src/", () => {
        const sourceFiles = typeScriptFilesUnder(SRC).filter(file => !file.endsWith(TEST_SUFFIX));
        const isNodeHost = (file: string) => NODE_API_HOSTS.some(host => fromRoot(file).startsWith(host));
        expect(linesMatching(sourceFiles.filter(file => !isNodeHost(file)), NODE_API_USE)).toEqual([]);
        expect(linesMatching(sourceFiles.filter(isNodeHost), NODE_API_USE).length).toBeGreaterThan(0);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("suites import the test harness, never bun:test", () => {
        const suiteFiles = SUITE_ROOTS.flatMap(typeScriptFilesUnder).filter(file => file !== HARNESS);
        expect(linesMatching(suiteFiles, BUN_TEST_IMPORT)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("imports point engine <- backends <- hosts, backends never import each other, demo game code imports only the engine", () => {
        const found = wrongDirectionImports();
        expect(found.filter(entry => !WRONG_DIRECTION_ALLOWLIST.includes(entry))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("the cells and pixels backends are separate layers, gpu builds on pixels only, demo backend folders follow them, and every source folder has one", () => {
        expect(ALLOWED_LAYERS["backends/cells"].includes("backends/pixels")).toBe(false);
        expect(ALLOWED_LAYERS["backends/pixels"].includes("backends/cells")).toBe(false);
        expect(ALLOWED_LAYERS["backends/cells"].includes("backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["backends/pixels"].includes("backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["backends/gpu"].includes("backends/cells")).toBe(false);
        expect(ALLOWED_LAYERS["demo backend cells"].some(layer => layer === "backends/pixels" || layer === "backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["demo backend pixels"].some(layer => layer === "backends/cells" || layer === "backends/gpu")).toBe(false);
        expect(ALLOWED_LAYERS["demo backend gpu"].includes("backends/cells")).toBe(false);
        expect(DEMO_BACKENDS.some(layer => ALLOWED_LAYERS["demo"].includes(layer))).toBe(false);
        const layers = new Set([...typeScriptFilesUnder(SRC), ...typeScriptFilesUnder(DEMO)].map(file => layerOf(file)!));
        expect([...layers].filter(layer => ALLOWED_LAYERS[layer] === undefined)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("terminal input imports only the engine, so a host for another kind of terminal could use it", () => {
        expect(ALLOWED_LAYERS[TERMINAL_INPUT]).toEqual(["engine", TERMINAL_INPUT]);
        expect(ALLOWED_LAYERS["hosts/terminal"].includes(TERMINAL_INPUT)).toBe(true);
        expect(NODE_API_HOSTS.some(host => `src/${TERMINAL_INPUT}/`.startsWith(host))).toBe(false);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/editor/model imports only the engine, src/editor/project, the editor protocol and itself, so desktop, launch, world, hosts and backends stay out of it", () => {
        expect(ALLOWED_LAYERS[EDITOR_MODEL]).toEqual(EDITOR_MODEL_IMPORTS);
        expect(typeScriptFilesUnder(SRC).some(file => layerOf(file) === EDITOR_MODEL)).toBe(true);
        expect(typeScriptFilesUnder(SRC).some(file => layerOf(file) === EDITOR_PROTOCOL)).toBe(true);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/editor/app imports only the engine, src/editor/model, src/editor/project, the editor protocol and itself, and its generated files import what a demo's generated files import", () => {
        expect(ALLOWED_LAYERS[EDITOR_APP]).toEqual(EDITOR_APP_IMPORTS);
        expect(typeScriptFilesUnder(SRC).some(file => layerOf(file) === EDITOR_APP)).toBe(true);
        const asEditorAppLayer = (layer: string) => layer.replace(DEMO_LAYER_PREFIX, EDITOR_APP);
        for (const demoLayer of [...DEMO_BACKENDS, DEMO_GENERATED]) {
            expect(ALLOWED_LAYERS[asEditorAppLayer(demoLayer)]).toEqual(ALLOWED_LAYERS[demoLayer].map(asEditorAppLayer));
        }
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/editor/app reaches the engine only through the packages a project imports, and the rest of src/ only in src/editor/model, src/editor/project and the editor protocol", () => {
        expect(editorAppRelativeImportsOutsideTheEditor()).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("no game entry reaches src/editor through its relative and package imports", () => {
        const entries = gameEntries();
        expect(entries.filter(file => !fs.existsSync(file)).map(fromRoot)).toEqual([]);
        expect(entries.some(file => fromRoot(file).endsWith(`/${DEMO_LAUNCH_ENTRY}`))).toBe(true);
        expect(entries.some(file => path.basename(file).startsWith(GENERATED_MAIN_PREFIX))).toBe(true);
        const reached = importClosure(entries).map(fromRoot);
        expect(reached.includes(ENGINE_WORLD_SOURCE)).toBe(true);
        expect(reached.includes(ENGINE_START_GAME_SOURCE)).toBe(true);
        expect(reached.filter(file => file.startsWith(EDITOR_SOURCES))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("no game entry reaches src/engine/blueprints other than the runtime its generated systems call: the node helpers and, in editor builds, the trace", () => {
        const reached = importClosure(gameEntries()).map(fromRoot);
        expect(reached.includes(ENGINE_WORLD_SOURCE)).toBe(true);
        expect(reached.filter(file => file.startsWith(ENGINE_BLUEPRINT_SOURCES) && !BLUEPRINT_RUNTIME.test(file))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("demo files, generated ones included, import src/ only through the engine packages' exports", () => {
        const imports = demoImports();
        const packageImports = imports.filter(isPackageImport);
        expect(packageImports.length).toBeGreaterThan(0);
        expect(packageImports.filter(({target}) => target === undefined).map(describeDemoImport)).toEqual([]);
        const relativeIntoSource = imports.filter(demoImport => !isPackageImport(demoImport) && demoImport.target !== undefined && fromRoot(demoImport.target).startsWith(SOURCE_PREFIX));
        expect(relativeIntoSource.map(describeDemoImport)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("every exports target is an index.ts barrel under src/, so the layer rules see a package import as an import of that barrel", () => {
        expect(EXPORTED_BARRELS.size).toBeGreaterThan(0);
        expect([...EXPORTED_BARRELS].filter(([, barrel]) => !isSourceBarrel(barrel)).map(([specifier]) => specifier)).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("src/engine and src/backends run no code when imported: their top-level statements are declarations and exports only", () => {
        const sourceFiles = SIDE_EFFECT_FREE_ROOTS.flatMap(typeScriptFilesUnder).filter(file => !file.endsWith(TEST_SUFFIX));
        const found = sourceFiles.flatMap(topLevelStatementsOtherThanDeclarations);
        expect(found.filter(entry => !TOP_LEVEL_STATEMENT_ALLOWLIST.some(allowed => entry.startsWith(allowed)))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("colours are written \"#rrggbb\", which editors show with a colour picker, not 0xRRGGBB", () => {
        const written = ["Color.packedRgb(0x112233);", "TextColor.packedRgb(lit ? 0x112233 : 0x445566);", "const shotRgb = 0x112233;", "paint({tint: 0x112233});", "sprite.tint = 0x112233;", "const sky = 0x112233 as Color;"];
        expect(written.map(text => colorsWrittenAsNumbers("sample.ts", text).length)).toEqual([1, 2, 1, 1, 1, 1]);
        const others = ["const RGB_MASK = 0xFFFFFF;", "Color.packedRgb(word & 0xFFFFFF);", "const texel = 0xFF << 24 | 0x112233;", "const LAST_CODE_POINT = 0x10FFFF;"];
        expect(others.flatMap(text => colorsWrittenAsNumbers("sample.ts", text))).toEqual([]);
        expect(COLOR_SOURCE_ROOTS.flatMap(typeScriptFilesUnder).flatMap(file => colorsWrittenAsNumbers(file, sourceText(file)))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("project code is bundled only through bundleProjectCode, so that no build runs it", () => {
        const bundling = typeScriptFilesUnder(TOOLCHAIN_ROOT).filter(file => !file.endsWith(TEST_SUFFIX) && sourceText(file).includes(BUNDLER_CALL)).map(fromRoot).sort();
        expect(bundling).toEqual(BUNDLER_CALLERS);
    }, SOURCE_SCAN_TIMEOUT_MS);

    test("every allowlist entry is still a wrong-direction import, so the list only shrinks", () => {
        const found = new Set(wrongDirectionImports());
        expect(WRONG_DIRECTION_ALLOWLIST.filter(entry => !found.has(entry))).toEqual([]);
    }, SOURCE_SCAN_TIMEOUT_MS);
});
