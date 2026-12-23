import {join, resolve} from "path";
import * as ts from "typescript";
import {describe, expect, test} from "../../engine/testing/harness";
import {ENTRY_POINT_BARREL_FILE, entryPointSegments} from "../publicEntryPoints";
import {programOf} from "../testing/projectFixture";
import {ENGINE_CATALOG, ENGINE_SYSTEM_CLASSES, ENGINE_SYSTEM_LISTS, engineSystemGroupOf} from "./engineCatalog";
import {compareText} from "./projectSources";

const SOURCE_FOLDER = resolve(__dirname, "..", "..");
const ENGINE_SYSTEM_BASE_CLASS = "System";
const TYPE_CHECKING_TEST_TIMEOUT_MS = 30_000;

interface SystemClassesByAbstractness {
    readonly concrete: readonly string[];
    readonly abstract: readonly string[];
}

function extendsEngineSystem(checker: ts.TypeChecker, symbol: ts.Symbol): boolean {
    for (let current: ts.Symbol | undefined = symbol; current !== undefined;) {
        const declared = checker.getDeclaredTypeOfSymbol(current);
        const base = declared.isClassOrInterface() ? checker.getBaseTypes(declared)[0]?.symbol : undefined;
        if (base?.name === ENGINE_SYSTEM_BASE_CLASS) return true;
        current = base;
    }
    return false;
}

function systemClassesExportedBy(entryPoints: readonly string[]): SystemClassesByAbstractness {
    const files = entryPoints.map(entryPoint => join(SOURCE_FOLDER, ...entryPointSegments(entryPoint), ENTRY_POINT_BARREL_FILE));
    const program = programOf(files);
    const checker = program.getTypeChecker();
    const concrete = new Set<string>();
    const abstract = new Set<string>();
    for (const file of files) {
        const sourceFile = program.getSourceFile(file);
        const moduleSymbol = sourceFile === undefined ? undefined : checker.getSymbolAtLocation(sourceFile);
        for (const exported of moduleSymbol === undefined ? [] : checker.getExportsOfModule(moduleSymbol)) {
            const symbol = (exported.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(exported) : exported;
            const declaration = symbol.declarations?.find(ts.isClassDeclaration);
            if (declaration === undefined || !extendsEngineSystem(checker, symbol)) continue;
            const isAbstract = (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Abstract) !== 0;
            (isAbstract ? abstract : concrete).add(exported.name);
        }
    }
    return {concrete: [...concrete].sort(compareText), abstract: [...abstract].sort(compareText)};
}

describe("engine catalog", () => {
    test("every name that brings a system list is an engine component or resource the project's code can name", () => {
        const types = new Set(ENGINE_CATALOG.filter(schema => (schema.role === "component" || schema.role === "resource") && schema.namedByCode).map(schema => schema.name));
        const bringing = ENGINE_SYSTEM_LISTS.flatMap(list => [...list.broughtBy, ...(list.broughtByData ?? []).map(rule => rule.typeName)]);
        expect(bringing.filter(name => !types.has(name))).toEqual([]);
    });

    test("holds exactly the non-abstract System subclasses its barrels export, leaving out the abstract bases", () => {
        const entryPoints = [...new Set([...ENGINE_SYSTEM_CLASSES.values()].map(source => source.entryPoint))];
        const exported = systemClassesExportedBy(entryPoints);
        expect([...ENGINE_SYSTEM_CLASSES.keys()].sort(compareText)).toEqual(exported.concrete);
        expect(exported.abstract).toEqual(["PresentationSystemGroup", "RerunSystem", "SystemGroup"]);
    }, TYPE_CHECKING_TEST_TIMEOUT_MS);

    test("names the group each engine system runs in, with the root group for systems that name none", () => {
        expect(["MotionSystem", "InputSystem", "RerunSystem", "NoSuchSystem"].map(engineSystemGroupOf)).toEqual(["BeforeTranslationSystemGroup", "RootSystemGroup", "RootSystemGroup", undefined]);
        expect([...ENGINE_SYSTEM_CLASSES.keys()].filter(name => engineSystemGroupOf(name) === undefined)).toEqual([]);
    });
});
