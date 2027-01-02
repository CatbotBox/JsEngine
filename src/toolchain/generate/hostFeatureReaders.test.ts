import {readdirSync, readFileSync} from "fs";
import {join, relative} from "path";
import * as ts from "typescript";
import {Resource} from "../../engine/core";
import {describe, expect, test} from "../../engine/testing/harness";
import {REPO_ROOT} from "../repoPaths";
import {HOST_FEATURE_MAINS} from "./hostFeatureMains";
import type {HostFeatureMain} from "./hostFeatureMains";

const ENGINE = join(REPO_ROOT, "src", "engine");
const SOURCE_FILE = /(?<!\.test)\.ts$/;
const INDEX_FILE = /[\\/]index\.ts$/;
const RESOURCE_READ = /^(?:get|tryGet|getOrCreate)$/;
const RESOURCES = /\bresources$/;
const RELATIVE_IMPORT = ".";
const WITH_PARENTS = true;

interface EngineCode {
    readonly name: string;
    readonly file: string;
    readonly isCallable: boolean;
    readonly usesFromFile: ReadonlySet<string>;
    readonly usesImported: ReadonlySet<string>;
    readonly reads: ReadonlySet<string>;
}

interface EngineSources {
    readonly code: readonly EngineCode[];
    readonly exported: ReadonlySet<string>;
}

function engineFiles(folder: string): string[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
        const path = join(folder, entry.name);
        return entry.isDirectory() ? engineFiles(path) : SOURCE_FILE.test(entry.name) ? [path] : [];
    });
}

function declarationsIn(statement: ts.Statement): (readonly [string, ts.Node, boolean])[] {
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name !== undefined) return [[statement.name.text, statement, true]];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations.flatMap(({name, initializer}) => ts.isIdentifier(name) && initializer !== undefined ? [[name.text, initializer, ts.isArrowFunction(initializer)] as const] : []);
}

function importedNames(source: ts.SourceFile): Set<string> {
    const names = new Set<string>();
    for (const statement of source.statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || !statement.moduleSpecifier.text.startsWith(RELATIVE_IMPORT)) continue;
        const bindings = statement.importClause?.namedBindings;
        if (bindings !== undefined && ts.isNamedImports(bindings)) for (const {name} of bindings.elements) names.add(name.text);
    }
    return names;
}

function codeOf(name: string, file: string, body: ts.Node, isCallable: boolean, declared: ReadonlySet<string>, imported: ReadonlySet<string>): EngineCode {
    const used = new Set<string>(), reads = new Set<string>();
    const visit = (node: ts.Node): void => {
        if (ts.isTypeNode(node)) return;
        const isMember = node.parent !== undefined && ts.isPropertyAccessExpression(node.parent) && node.parent.name === node;
        if (ts.isIdentifier(node) && !isMember && node.text !== name) used.add(node.text);
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && RESOURCE_READ.test(node.expression.name.text) && RESOURCES.test(node.expression.expression.getText())) {
            for (const argument of node.arguments) if (ts.isIdentifier(argument)) reads.add(argument.text);
        }
        ts.forEachChild(node, visit);
    };
    visit(body);
    return {name, file, isCallable, usesFromFile: new Set([...used].filter(each => declared.has(each))), usesImported: new Set([...used].filter(each => imported.has(each))), reads};
}

function readEngine(): EngineSources {
    const code: EngineCode[] = [], exported = new Set<string>();
    for (const path of engineFiles(ENGINE)) {
        const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, WITH_PARENTS), declarations = source.statements.flatMap(declarationsIn);
        const imported = importedNames(source), declared = new Set(declarations.map(([name]) => name)), file = relative(ENGINE, path).replace(/\\/g, "/");
        for (const [name, body, isCallable] of declarations) code.push(codeOf(name, file, body, isCallable, declared, imported));
        if (!INDEX_FILE.test(path)) continue;
        for (const statement of source.statements) {
            if (ts.isExportDeclaration(statement) && statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) for (const {name} of statement.exportClause.elements) exported.add(name.text);
        }
    }
    return {code, exported};
}

function uses(user: EngineCode, used: EngineCode): boolean {
    return user.file === used.file ? user.usesFromFile.has(used.name) : user.usesImported.has(used.name);
}

function readersOf(resource: string, code: readonly EngineCode[]): EngineCode[] {
    const readers = code.filter(({reads}) => reads.has(resource));
    for (const reader of readers) readers.push(...code.filter(each => !readers.includes(each) && uses(each, reader)));
    return readers;
}

function resourcesInstalledBy({broughtByCode = []}: HostFeatureMain): string[] {
    return broughtByCode.flatMap(code => typeof code === "function" && (code as {prototype?: unknown}).prototype instanceof Resource ? [code.name] : []);
}

function namesBringing({broughtByCode = [], systemLists = []}: HostFeatureMain): Set<string> {
    return new Set([...broughtByCode, ...systemLists.flat()].map(({name}) => name));
}

describe("engine code that reads what a host feature installs", () => {
    test("brings that feature into every game that names it", () => {
        const {code, exported} = readEngine(), watched: string[] = [], missing: string[] = [];
        for (const feature of HOST_FEATURE_MAINS) {
            const bringing = namesBringing(feature);
            for (const resource of resourcesInstalledBy(feature)) {
                watched.push(resource);
                for (const {name, file, isCallable} of readersOf(resource, code)) {
                    if (isCallable && exported.has(name) && !bringing.has(name)) missing.push(`${name} (src/engine/${file}) reaches ${resource}: list it, or the systems it belongs to, under "${feature.name}" in hostFeatureMains.ts`);
                }
            }
        }
        expect(watched.sort()).toEqual(["DevicePixelRatio", "HostFiles", "HostFolders", "LaunchParameters", "LocalGameServer", "SaveData"]);
        expect(missing).toEqual([]);
    });
});
