import * as ts from "typescript";
import type {EngineExport, EnginePart, EngineParts} from "./engineParts";

interface ReadPart {
    readonly node: ts.Node;
    readonly code: string;
    readonly variables: readonly ts.Symbol[];
    readonly fillsOrNone: ts.Symbol | undefined;
}

const BUNDLE_FILE = "/engine.js";
const COMPILER_OPTIONS: ts.CompilerOptions = {allowJs: true, noLib: true, noResolve: true, target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext, types: []};
const SET_PARENTS = true;
const FILLED_NAMESPACE_ARGUMENTS = 2;
const NO_VARIABLES: readonly ts.Symbol[] = [];

function unreadable(node: ts.Node): Error {
    return new Error(`the prebuilt engine has a statement that cannot be taken apart: ${node.getText()}`);
}

class EngineBundleReading {
    private readonly file: ts.SourceFile;
    private readonly checker: ts.TypeChecker;
    private readonly parts: ReadPart[] = [];
    private readonly partByVariable = new Map<ts.Symbol, number>();
    private exported: ts.NamedExports | undefined;

    public constructor(bundle: string) {
        const file = this.file = ts.createSourceFile(BUNDLE_FILE, bundle, ts.ScriptTarget.Latest, SET_PARENTS, ts.ScriptKind.JS);
        const host: ts.CompilerHost = {
            getSourceFile: name => name === BUNDLE_FILE ? file : undefined,
            getDefaultLibFileName: () => "",
            writeFile: () => undefined,
            getCurrentDirectory: () => "/",
            getCanonicalFileName: name => name,
            useCaseSensitiveFileNames: () => true,
            getNewLine: () => "\n",
            fileExists: name => name === BUNDLE_FILE,
            readFile: () => undefined,
        };
        this.checker = ts.createProgram({rootNames: [BUNDLE_FILE], options: COMPILER_OPTIONS, host}).getTypeChecker();
    }

    public engineParts(entryPointByExport: ReadonlyMap<string, string>): EngineParts {
        for (const statement of this.file.statements) this.read(statement);
        this.parts.forEach(({variables}, index) => variables.forEach(variable => this.partByVariable.set(variable, index)));
        const fillers = new Map<number, number[]>(), alwaysRun: number[] = [];
        this.parts.forEach(({variables, fillsOrNone}, index) => {
            if (variables.length > 0) return;
            const filled = fillsOrNone === undefined ? undefined : this.partByVariable.get(fillsOrNone);
            if (filled === undefined) alwaysRun.push(index);
            else fillers.set(filled, [...fillers.get(filled) ?? [], index]);
        });
        const parts = this.parts.map(({node, code}, index): EnginePart => ({code, needs: [...new Set([...this.partsNamedIn(node), ...fillers.get(index) ?? []])].filter(part => part !== index)}));
        const exportsByEntryPoint = Object.fromEntries((this.exported?.elements ?? []).map(({name, propertyName}) => [entryPointByExport.get(name.text)!, this.exportsOf(propertyName ?? name, fillers)]));
        return {parts, alwaysRun, exportsByEntryPoint};
    }

    private read(statement: ts.Statement): void {
        if (ts.isVariableStatement(statement)) {
            const [keyword] = /^\w+/.exec(statement.declarationList.getText())!;
            for (const declaration of statement.declarationList.declarations) {
                this.parts.push({node: declaration, code: `${keyword} ${declaration.getText()};`, variables: this.variablesIn(declaration.name), fillsOrNone: undefined});
            }
        } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
            this.parts.push({node: statement, code: statement.getText(), variables: [this.variableAt(statement.name!)], fillsOrNone: undefined});
        } else if (ts.isExportDeclaration(statement) && statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) {
            this.exported = statement.exportClause;
        } else if (ts.isExpressionStatement(statement)) {
            this.parts.push({node: statement, code: `${statement.expression.getText()};`, variables: NO_VARIABLES, fillsOrNone: this.variableFilledBy(statement.expression)});
        } else throw unreadable(statement);
    }

    private variableAt(name: ts.Identifier): ts.Symbol {
        const symbol = this.checker.getSymbolAtLocation(name);
        if (symbol === undefined) throw unreadable(name.parent);
        return symbol;
    }

    private variablesIn(name: ts.BindingName): ts.Symbol[] {
        if (ts.isIdentifier(name)) return [this.variableAt(name)];
        return name.elements.flatMap(element => ts.isBindingElement(element) ? this.variablesIn(element.name) : []);
    }

    private variableFilledBy(expression: ts.Expression): ts.Symbol | undefined {
        if (!ts.isCallExpression(expression)) return undefined;
        const [first, second] = expression.arguments;
        if (first === undefined) return undefined;
        if (ts.isBinaryExpression(first) && first.operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken && ts.isIdentifier(first.left)) return this.variableAt(first.left);
        const fillsNamespace = expression.arguments.length === FILLED_NAMESPACE_ARGUMENTS && ts.isIdentifier(first) && ts.isObjectLiteralExpression(second);
        return fillsNamespace ? this.variableAt(first) : undefined;
    }

    private partsNamedIn(root: ts.Node): ReadonlySet<number> {
        const named = new Set<number>();
        const visit = (node: ts.Node): void => {
            if (ts.isIdentifier(node)) {
                const symbol = ts.isShorthandPropertyAssignment(node.parent) ? this.checker.getShorthandAssignmentValueSymbol(node.parent) : this.checker.getSymbolAtLocation(node);
                const part = symbol === undefined ? undefined : this.partByVariable.get(symbol);
                if (part !== undefined) named.add(part);
            }
            ts.forEachChild(node, visit);
        };
        visit(root);
        return named;
    }

    private exportsOf(namespace: ts.ModuleExportName, fillers: ReadonlyMap<number, readonly number[]>): Record<string, EngineExport> {
        const symbol = this.checker.getExportSpecifierLocalTargetSymbol(namespace.parent as ts.ExportSpecifier);
        const part = symbol === undefined ? undefined : this.partByVariable.get(symbol);
        const filled = (part === undefined ? [] : fillers.get(part) ?? []).flatMap(filler => {
            const call = (this.parts[filler].node as ts.ExpressionStatement).expression as ts.CallExpression;
            return [...(call.arguments[1] as ts.ObjectLiteralExpression).properties];
        });
        return Object.fromEntries(filled.map(property => {
            if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name) || !ts.isArrowFunction(property.initializer) || !ts.isIdentifier(property.initializer.body)) throw unreadable(property);
            const variable = property.initializer.body;
            return [property.name.text, {part: this.partByVariable.get(this.variableAt(variable))!, variable: variable.text}];
        }));
    }
}

export function enginePartsIn(bundle: string, entryPointByExport: ReadonlyMap<string, string>): EngineParts {
    return new EngineBundleReading(bundle).engineParts(entryPointByExport);
}
