import {join} from "path";
import * as ts from "typescript";
import type {BlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {DEFAULT_EXPORT_NAME, isInside, SOURCE_EXTENSION_PATTERN} from "../generate/projectSources";
import type {CacheableFileExtraction, ProjectSources} from "../generate/projectSources";
import {GENERATED_FOLDER} from "../projectLayout";
import type {BlueprintCatalogFunction, BlueprintCatalogParameter, BlueprintImport} from "./blueprintCatalog";
import {CALL_RESULT_PIN, CALL_RESERVED_PINS} from "./blueprintInteropNames";
import {isEngineColor, pinTypeOf} from "./projectFunctionTypes";

interface CallableExport {
    readonly name: string;
    readonly takesWorld: boolean;
    readonly parameters: readonly BlueprintCatalogParameter[];
    readonly result: BlueprintValueType | undefined;
}

const KEY_SEPARATOR = "#";
const WORLD_CLASS = "World";
const FIRST_PARAMETER = 0;
const NO_CALLABLES: readonly CallableExport[] = [];

export function projectFunctionKey(file: string, name: string): string {
    return `${file}${KEY_SEPARATOR}${name}`;
}

function isConstArrowFunction(declaration: ts.Declaration): boolean {
    if (!ts.isVariableDeclaration(declaration) || declaration.initializer === undefined || !ts.isArrowFunction(declaration.initializer)) return false;
    return (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0;
}

function callableDeclarationIn(symbol: ts.Symbol, sourceFile: ts.SourceFile): ts.Declaration | undefined {
    const declarations = symbol.declarations ?? [];
    return declarations.find(declaration => declaration.getSourceFile() === sourceFile && (ts.isFunctionDeclaration(declaration) || isConstArrowFunction(declaration)));
}

function takesWorld(sources: ProjectSources, parameter: ts.Symbol | undefined): boolean {
    const declaration = parameter?.valueDeclaration;
    if (parameter === undefined || declaration === undefined || !ts.isParameter(declaration) || declaration.questionToken !== undefined) return false;
    const symbol = sources.checker.getTypeOfSymbolAtLocation(parameter, declaration).symbol;
    return symbol !== undefined && sources.isEngineClass(symbol, WORLD_CLASS);
}

function parameterOf(sources: ProjectSources, parameter: ts.Symbol): BlueprintCatalogParameter | undefined {
    const declaration = parameter.valueDeclaration;
    if (declaration === undefined || !ts.isParameter(declaration) || declaration.dotDotDotToken !== undefined || !ts.isIdentifier(declaration.name)) return undefined;
    const checker = sources.checker;
    const optional = checker.isOptionalParameter(declaration);
    const declared = checker.getTypeOfSymbolAtLocation(parameter, declaration);
    const given = optional ? checker.getNonNullableType(declared) : declared;
    const type = pinTypeOf(sources, given, "parameter");
    return type === undefined ? undefined : {name: parameter.name, type, optional, ...(isEngineColor(sources, given) ? {takesColor: true} : {})};
}

function callableOf(sources: ProjectSources, name: string, symbol: ts.Symbol): CallableExport | undefined {
    const checker = sources.checker;
    const signatures = checker.getSignaturesOfType(checker.getTypeOfSymbol(symbol), ts.SignatureKind.Call);
    const [signature] = signatures;
    if (signatures.length !== 1 || (signature.typeParameters?.length ?? 0) > 0) return undefined;
    const declared = signature.getParameters();
    const world = takesWorld(sources, declared[FIRST_PARAMETER]);
    const parameters = (world ? declared.slice(FIRST_PARAMETER + 1) : declared).map(parameter => parameterOf(sources, parameter));
    const returned = checker.getReturnTypeOfSignature(signature);
    const result = (returned.flags & ts.TypeFlags.Void) !== 0 ? undefined : pinTypeOf(sources, returned, "result");
    if (parameters.some(parameter => parameter === undefined) || ((returned.flags & ts.TypeFlags.Void) === 0 && result === undefined)) return undefined;
    const known = parameters as BlueprintCatalogParameter[];
    const taken = result === undefined ? CALL_RESERVED_PINS : [...CALL_RESERVED_PINS, CALL_RESULT_PIN];
    if (known.some(parameter => taken.includes(parameter.name))) return undefined;
    return {name, takesWorld: world, parameters: known, result};
}

const callablesIn: CacheableFileExtraction<readonly CallableExport[]> = (sources, file) => {
    const sourceFile = sources.program.getSourceFile(file);
    const moduleSymbol = sourceFile && sources.checker.getSymbolAtLocation(sourceFile);
    if (sourceFile === undefined || moduleSymbol === undefined) return NO_CALLABLES;
    return sources.checker.getExportsOfModule(moduleSymbol).flatMap(exported => {
        if (exported.name === DEFAULT_EXPORT_NAME) return [];
        const symbol = sources.resolveAlias(exported);
        if (callableDeclarationIn(symbol, sourceFile) === undefined) return [];
        return callableOf(sources, exported.name, symbol) ?? [];
    });
};

export function projectFunctions(sources: ProjectSources, importingFile: string): BlueprintCatalogFunction[] {
    const generatedFolder = join(sources.folder, GENERATED_FOLDER);
    return sources.files.filter(file => !isInside(generatedFolder, file)).flatMap(file => {
        const projectFile = sources.relativeFile(file).replace(SOURCE_EXTENSION_PATTERN, "");
        const module = sources.importSpecifier(importingFile, file.replace(SOURCE_EXTENSION_PATTERN, ""));
        return sources.extractFromFile(file, callablesIn).map((callable): BlueprintCatalogFunction => {
            const source: BlueprintImport = {module, name: callable.name};
            return {key: projectFunctionKey(projectFile, callable.name), file: projectFile, source, ...callable};
        });
    });
}
