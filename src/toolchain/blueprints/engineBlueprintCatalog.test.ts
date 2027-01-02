import {join, resolve} from "path";
import * as ts from "typescript";
import {describe, expect, test} from "../../engine/testing/harness";
import {ENGINE_SCHEMAS} from "../../engine/scene/engineComponentSchemas";
import {engineSchemaModuleExportOf} from "../generate/engineCatalog";
import type {SourceExport} from "../generate/engineCatalog";
import {classConstructsWithoutArguments} from "../generate/projectSources";
import {compareText} from "../textOrder";
import {ENTRY_POINT_BARREL_FILE, entryPointSegments} from "../publicEntryPoints";
import {programOf} from "../testing/projectFixture";
import {ENGINE_TYPES_NEEDING_CONSTRUCTOR_ARGUMENTS} from "./engineBlueprintCatalog";

const SOURCE_FOLDER = resolve(__dirname, "..", "..");
const TYPE_CHECKING_TEST_TIMEOUT_MS = 30_000;

function barrelOf(source: SourceExport): string {
    return join(SOURCE_FOLDER, ...entryPointSegments(source.entryPoint), ENTRY_POINT_BARREL_FILE);
}

function engineComponentExports(): SourceExport[] {
    return ENGINE_SCHEMAS.flatMap(entry => {
        const source = entry.kind === "componentSchema" ? engineSchemaModuleExportOf(entry.build().ctor) : undefined;
        return source === undefined ? [] : [source];
    });
}

function componentsNeedingConstructorArguments(): string[] {
    const sources = engineComponentExports();
    const program = programOf([...new Set(sources.map(barrelOf))]);
    const checker = program.getTypeChecker();
    const needing = sources.filter(source => {
        const barrel = program.getSourceFile(barrelOf(source));
        const moduleSymbol = barrel === undefined ? undefined : checker.getSymbolAtLocation(barrel);
        const exported = moduleSymbol === undefined ? undefined : checker.getExportsOfModule(moduleSymbol).find(candidate => candidate.name === source.name);
        if (exported === undefined) throw new Error(`${source.entryPoint} does not export ${source.name}`);
        const classSymbol = (exported.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(exported) : exported;
        return !classConstructsWithoutArguments(checker, classSymbol);
    });
    return needing.map(source => source.name).sort(compareText);
}

describe("engine blueprint catalog", () => {
    test("marks exactly the engine components whose constructors need arguments", () => {
        expect([...ENGINE_TYPES_NEEDING_CONSTRUCTOR_ARGUMENTS].sort(compareText)).toEqual(componentsNeedingConstructorArguments());
    }, TYPE_CHECKING_TEST_TIMEOUT_MS);
});
