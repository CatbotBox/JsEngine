import {readdirSync, readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {BLUEPRINT_FILE_SUFFIX, blueprintFileText, isBlueprintFile, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {GENERATED_LINE_BREAK} from "../generate/generatedModule";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {FIXTURE_FUNCTIONS} from "./blueprintFixtureFunctions";
import {describeBlueprintProblem} from "./blueprintProblems";
import {compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

const FIXTURES_FOLDER = join(__dirname, "fixtures");
const EXPECTED_FOLDER = join(FIXTURES_FOLDER, "generated");
const FIXTURE_PROJECT_FOLDER = "src/toolchain/blueprints/fixtures";
const EXPECTED_EXTENSION = ".ts";
const INPUT_ACTIONS = ["jump", "moveUp", "left", "right", "fire"];
const ASSET_PATHS = ["prefabs/shot.prefab.json", "prefabs/bullet.prefab.json", "audio/hit.wav", "curves/ease.curve.json", "scenes/next.scene.json"];
const PREFAB_ROOT_COMPONENTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
    ["prefabs/shot.prefab.json", new Set(["LocalPosition"])],
    ["prefabs/bullet.prefab.json", new Set(["Ghost", "GhostOwner", "LocalPosition", "Velocity"])],
]);
const LF = "\n";

export const BLUEPRINT_FIXTURES_UPDATE_COMMAND = "bun run generate:blueprint-fixtures";

function fixtureFile(name: string): string {
    return join(FIXTURES_FOLDER, `${name}${BLUEPRINT_FILE_SUFFIX}`);
}

function expectedFile(name: string): string {
    return join(EXPECTED_FOLDER, `${name}${EXPECTED_EXTENSION}`);
}

export function withLineFeeds(text: string): string {
    return text.split(GENERATED_LINE_BREAK).join(LF);
}

export function blueprintFixtureNames(): string[] {
    return readdirSync(FIXTURES_FOLDER).filter(isBlueprintFile).map(file => file.slice(0, -BLUEPRINT_FILE_SUFFIX.length)).sort();
}

export function blueprintFixtureText(name: string): string {
    return withLineFeeds(readFileSync(fixtureFile(name), "utf8"));
}

export function blueprintFixtureCatalog(): BlueprintCatalog {
    const catalog = engineBlueprintCatalog(INPUT_ACTIONS, ASSET_PATHS);
    return {...catalog, functions: new Map(FIXTURE_FUNCTIONS.map(callable => [callable.key, callable])), prefabRootComponents: path => PREFAB_ROOT_COMPONENTS.get(path)};
}

export function compileBlueprintFixture(name: string): CompiledBlueprint {
    const path = `${FIXTURE_PROJECT_FOLDER}/${name}${BLUEPRINT_FILE_SUFFIX}`;
    return compileBlueprint(parseBlueprintFile(blueprintFixtureText(name), path), blueprintFixtureCatalog(), path);
}

export function expectedBlueprintFixtureSource(name: string): string {
    return withLineFeeds(readFileSync(expectedFile(name), "utf8"));
}

export function expectedBlueprintFixturePath(name: string): string {
    return `${FIXTURE_PROJECT_FOLDER}/generated/${name}${EXPECTED_EXTENSION}`;
}

export function writeBlueprintFixtures(): string[] {
    return blueprintFixtureNames().map(name => {
        writeFileSync(fixtureFile(name), blueprintFileText(parseBlueprintFile(blueprintFixtureText(name), fixtureFile(name))));
        const compiled = compileBlueprintFixture(name);
        if (compiled.problems.length > 0) throw new Error(compiled.problems.map(describeBlueprintProblem).join(LF));
        writeFileSync(expectedFile(name), withLineFeeds(compiled.source));
        return expectedBlueprintFixturePath(name);
    });
}
