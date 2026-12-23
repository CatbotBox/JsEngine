import * as ts from "typescript";

const LINE_BREAK = /\r?\n/;
const INDENTATION = /^[ \t]*/;

type NamedMember = ts.ClassElement | ts.TypeElement | ts.EnumMember;

function parsedSource(file: string, text: string): ts.SourceFile {
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
}

function declaredNames(statement: ts.Statement): readonly string[] {
    if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.map(declaration => declaration.name.getText());
    const isNamed = ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement) || ts.isInterfaceDeclaration(statement)
        || ts.isEnumDeclaration(statement) || ts.isTypeAliasDeclaration(statement);
    return isNamed && statement.name !== undefined ? [statement.name.text] : [];
}

function membersOf(statement: ts.Statement): readonly NamedMember[] {
    return ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isEnumDeclaration(statement) ? [...statement.members] : [];
}

function memberName(member: NamedMember): string | undefined {
    return ts.isConstructorDeclaration(member) ? "constructor" : member.name?.getText();
}

export function withoutCommonIndentation(text: string): string {
    const lines = text.split(LINE_BREAK);
    const indentations = lines.filter(line => line.trim() !== "").map(line => INDENTATION.exec(line)![0].length);
    const common = Math.min(...indentations);
    return lines.map(line => line.trim() === "" ? "" : line.slice(common)).join("\n");
}

function textWithIndentation(source: ts.SourceFile, node: ts.Node): string {
    const start = node.getStart(source);
    const lineStart = source.getPositionOfLineAndCharacter(source.getLineAndCharacterOfPosition(start).line, 0);
    const beforeNode = source.text.slice(lineStart, start);
    return (beforeNode.trim() === "" ? beforeNode : "") + source.text.slice(start, node.end);
}

export function declarationText(file: string, text: string, name: string): string | undefined {
    const source = parsedSource(file, text);
    const [declared, member] = name.split(".");
    const statements = source.statements.filter(statement => declaredNames(statement).includes(declared));
    const nodes: readonly ts.Node[] = member === undefined ? statements : statements.flatMap(membersOf).filter(candidate => memberName(candidate) === member);
    if (nodes.length === 0) return undefined;
    return withoutCommonIndentation(nodes.map(node => textWithIndentation(source, node)).join("\n"));
}

function isChangeableField(member: ts.ClassElement): boolean {
    const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected | ts.ModifierFlags.Static | ts.ModifierFlags.Readonly;
    return ts.isPropertyDeclaration(member) && (ts.getCombinedModifierFlags(member) & hidden) === 0;
}

export function changeableFieldsOfClass(file: string, text: string, className: string): readonly string[] | undefined {
    const found = parsedSource(file, text).statements.filter(ts.isClassDeclaration).find(statement => statement.name?.text === className);
    return found?.members.filter(isChangeableField).flatMap(member => memberName(member) ?? []);
}
