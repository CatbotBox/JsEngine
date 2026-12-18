import * as ts from "typescript";
import {engineSystemGroupOf} from "../generate/engineCatalog";
import type {ProjectSources} from "../generate/projectSources";

export const ENGINE_SYSTEM_CLASS = "System";
const SYSTEM_GROUP_METHOD = "systemGroup";
const ROOT_GROUP_RETURN = "undefined";

function returnedGroupOrUnknown(snapshot: ProjectSources, method: ts.MethodDeclaration): string | undefined {
    const statements = method.body?.statements ?? [];
    const [statement] = statements;
    if (statements.length !== 1 || !ts.isReturnStatement(statement) || statement.expression === undefined || !ts.isIdentifier(statement.expression)) return undefined;
    if (statement.expression.text === ROOT_GROUP_RETURN) return engineSystemGroupOf(ENGINE_SYSTEM_CLASS);
    const symbol = snapshot.checker.getSymbolAtLocation(statement.expression);
    if (symbol === undefined) return undefined;
    const group = snapshot.resolveAlias(symbol);
    return (group.flags & ts.SymbolFlags.Class) === 0 ? undefined : group.name;
}

function systemGroupMemberOf(declaration: ts.ClassDeclaration): ts.ClassElement | undefined {
    return declaration.members.find(member => member.name !== undefined && ts.isIdentifier(member.name) && member.name.text === SYSTEM_GROUP_METHOD);
}

export function systemGroupOrUnknown(snapshot: ProjectSources, chain: readonly ts.Symbol[]): string | undefined {
    for (const ancestor of chain) {
        if (snapshot.isEngineSymbol(ancestor)) return engineSystemGroupOf(ancestor.name);
        const declaration = ancestor.declarations?.find(ts.isClassDeclaration);
        if (declaration === undefined) return undefined;
        const member = systemGroupMemberOf(declaration);
        if (member !== undefined) return ts.isMethodDeclaration(member) ? returnedGroupOrUnknown(snapshot, member) : undefined;
    }
    return undefined;
}
