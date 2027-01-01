import {join} from "path";
import * as ts from "typescript";
import type {EnumMember} from "../../engine/scene/fieldSchema";
import {ENTRY_POINT_BARREL_FILE, entryPointSegments, PUBLIC_ENTRY_POINTS} from "../publicEntryPoints";
import {textOrNone} from "../files/toolchainFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {compilerHostOf} from "./compilerHost";
import {projectCompilerOptions} from "./projectSources";
import type {ProjectSources} from "./projectSources";

export interface EngineEnumAlias {
    readonly entryPoint: string;
    readonly members: readonly EnumMember[];
}

const ENGINE_ENTRY_POINT_PREFIX = "engine/";
const NO_TEXT = "";
const SOURCE_FOLDER = "src";

type EngineSources = Pick<ProjectSources, "repoRoot" | "fileSystem">;
type KnownAliases = Map<string, EngineEnumAlias | undefined>;

const aliasesByFileSystem = new WeakMap<ToolchainFileSystem, Map<string, KnownAliases>>();

function barrelOf(repoRoot: string, entryPoint: string): string {
    return join(repoRoot, SOURCE_FOLDER, ...entryPointSegments(entryPoint), ENTRY_POINT_BARREL_FILE);
}

function exportsName(fileSystem: ToolchainFileSystem, barrel: string, name: string): boolean {
    const sourceFile = ts.createSourceFile(barrel, textOrNone(fileSystem, barrel) ?? NO_TEXT, ts.ScriptTarget.Latest);
    return sourceFile.statements.some(statement => ts.isExportDeclaration(statement) && statement.exportClause !== undefined
        && ts.isNamedExports(statement.exportClause) && statement.exportClause.elements.some(element => element.name.text === name));
}

function stringLiteralMembers(type: ts.Type): EnumMember[] | undefined {
    const parts = type.isUnion() ? type.types : [type];
    if (!parts.every(part => part.isStringLiteral())) return undefined;
    return parts.map(part => ({name: (part as ts.StringLiteralType).value, value: (part as ts.StringLiteralType).value}));
}

function membersExportedBy(fileSystem: ToolchainFileSystem, barrel: string, name: string): EnumMember[] | undefined {
    const program = ts.createProgram({rootNames: [barrel], options: projectCompilerOptions(), host: compilerHostOf(fileSystem)});
    const checker = program.getTypeChecker();
    const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(barrel)!);
    const exported = moduleSymbol === undefined ? undefined : checker.getExportsOfModule(moduleSymbol).find(symbol => symbol.name === name);
    if (exported === undefined) return undefined;
    const symbol = (exported.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(exported) : exported;
    return (symbol.flags & ts.SymbolFlags.TypeAlias) === 0 ? undefined : stringLiteralMembers(checker.getDeclaredTypeOfSymbol(symbol));
}

function findEngineEnumAlias({repoRoot, fileSystem}: EngineSources, name: string): EngineEnumAlias | undefined {
    const entryPoint = PUBLIC_ENTRY_POINTS.find(candidate => candidate.startsWith(ENGINE_ENTRY_POINT_PREFIX) && exportsName(fileSystem, barrelOf(repoRoot, candidate), name));
    const members = entryPoint === undefined ? undefined : membersExportedBy(fileSystem, barrelOf(repoRoot, entryPoint), name);
    return entryPoint === undefined || members === undefined ? undefined : {entryPoint, members};
}

function aliasesKnownIn({repoRoot, fileSystem}: EngineSources): KnownAliases {
    const byRoot = aliasesByFileSystem.get(fileSystem) ?? new Map<string, KnownAliases>();
    aliasesByFileSystem.set(fileSystem, byRoot);
    const known = byRoot.get(repoRoot) ?? new Map<string, EngineEnumAlias | undefined>();
    byRoot.set(repoRoot, known);
    return known;
}

export function engineEnumAlias(sources: EngineSources, name: string): EngineEnumAlias | undefined {
    const known = aliasesKnownIn(sources);
    if (!known.has(name)) known.set(name, findEngineEnumAlias(sources, name));
    return known.get(name);
}
