import {readFileSync} from "fs";
import {join} from "path";
import * as ts from "typescript";
import type {EnumMember} from "../../engine/scene/fieldSchema";
import {ENTRY_POINT_BARREL_FILE, entryPointSegments, PUBLIC_ENTRY_POINTS} from "../publicEntryPoints";
import {projectCompilerOptions} from "./projectSources";

export interface EngineEnumAlias {
    readonly entryPoint: string;
    readonly members: readonly EnumMember[];
}

const ENGINE_ENTRY_POINT_PREFIX = "engine/";
const SOURCE_FOLDER = "src";
const KEY_SEPARATOR = "\0";
const aliasesByKey = new Map<string, EngineEnumAlias | undefined>();

function barrelOf(repoRoot: string, entryPoint: string): string {
    return join(repoRoot, SOURCE_FOLDER, ...entryPointSegments(entryPoint), ENTRY_POINT_BARREL_FILE);
}

function exportsName(barrel: string, name: string): boolean {
    const sourceFile = ts.createSourceFile(barrel, readFileSync(barrel, "utf8"), ts.ScriptTarget.Latest);
    return sourceFile.statements.some(statement => ts.isExportDeclaration(statement) && statement.exportClause !== undefined
        && ts.isNamedExports(statement.exportClause) && statement.exportClause.elements.some(element => element.name.text === name));
}

function stringLiteralMembers(type: ts.Type): EnumMember[] | undefined {
    const parts = type.isUnion() ? type.types : [type];
    if (!parts.every(part => part.isStringLiteral())) return undefined;
    return parts.map(part => ({name: (part as ts.StringLiteralType).value, value: (part as ts.StringLiteralType).value}));
}

function membersExportedBy(barrel: string, name: string): EnumMember[] | undefined {
    const program = ts.createProgram({rootNames: [barrel], options: projectCompilerOptions()});
    const checker = program.getTypeChecker();
    const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(barrel)!);
    const exported = moduleSymbol === undefined ? undefined : checker.getExportsOfModule(moduleSymbol).find(symbol => symbol.name === name);
    if (exported === undefined) return undefined;
    const symbol = (exported.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(exported) : exported;
    return (symbol.flags & ts.SymbolFlags.TypeAlias) === 0 ? undefined : stringLiteralMembers(checker.getDeclaredTypeOfSymbol(symbol));
}

function findEngineEnumAlias(repoRoot: string, name: string): EngineEnumAlias | undefined {
    const entryPoint = PUBLIC_ENTRY_POINTS.find(candidate => candidate.startsWith(ENGINE_ENTRY_POINT_PREFIX) && exportsName(barrelOf(repoRoot, candidate), name));
    const members = entryPoint === undefined ? undefined : membersExportedBy(barrelOf(repoRoot, entryPoint), name);
    return entryPoint === undefined || members === undefined ? undefined : {entryPoint, members};
}

export function engineEnumAlias(repoRoot: string, name: string): EngineEnumAlias | undefined {
    const key = repoRoot + KEY_SEPARATOR + name;
    if (!aliasesByKey.has(key)) aliasesByKey.set(key, findEngineEnumAlias(repoRoot, name));
    return aliasesByKey.get(key);
}
