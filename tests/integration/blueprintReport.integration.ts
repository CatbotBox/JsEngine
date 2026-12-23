import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {blueprintFileText, parseBlueprintFile} from "../../src/engine/blueprints/blueprintFile";
import type {BlueprintReportResponse} from "../../src/editor/project/blueprintReportApi";
import {WarmToolchain} from "../../src/toolchain/serve/warmToolchain";
import {GENERATED_FOLDER} from "../../src/toolchain/projectLayout";
import {expect, finishTest} from "../support/integrationReport";

const ROOT = resolve(__dirname, "..", "..");
const FIXTURE_PROJECT = join(ROOT, "tests", "support", "blueprintProject");
const FIXTURE_PARENT = join(ROOT, "dist");
const FIXTURE_PREFIX = "blueprintReport-fixture-";
const MOVER_PATH = "blueprints/mover.blueprint.json";
const SHOT_PATH = "blueprints/shot.blueprint.json";
const UNSAVED_PATH = "blueprints/unsaved.blueprint.json";
const ADDED_VARIABLE = "heading";
const SCORER_PATH = "blueprints/scorer.blueprint.json";
const FIXTURE_GRAPHS = ["bumper", "mover", "panel", "scorer", "shot", "spawner"];

function hasEntry(report: BlueprintReportResponse, title: string): boolean {
    return report.palette?.some(entry => entry.title === title) ?? false;
}

function checkFixture(folder: string): void {
    const toolchain = new WarmToolchain();
    const report = (path: string, text: string): BlueprintReportResponse => toolchain.blueprintReport({op: "blueprint-report", project: folder, path, text});
    const moverText = readFileSync(join(folder, MOVER_PATH), "utf8");
    const cold = report(MOVER_PATH, moverText);
    expect(JSON.stringify(report(MOVER_PATH, moverText)) === JSON.stringify(cold), "a second report, from the cached catalog, answers the same report");
    for (const name of FIXTURE_GRAPHS) {
        const path = `blueprints/${name}.blueprint.json`, reported = report(path, readFileSync(join(folder, path), "utf8"));
        expect(reported.problems.length === 0 && reported.nodeMap.length > 0, `${path} reports no problems and a node map (${JSON.stringify(reported.problems)})`);
    }
    expect(hasEntry(cold, "Action Step moveUp") && hasEntry(cold, "Action Pressed fire"), "the palette offers the project's input actions");
    expect(hasEntry(cold, "Get Resource Field BlueprintConfig.travelUnitsPerTick"), "the palette offers the config resource's fields");
    expect(hasEntry(cold, "Has Component Shot") && hasEntry(cold, "Get Variable travelled"), "the palette offers the other graphs' components and the graph's own variables");
    expect(hasEntry(cold, "For Each With Shot") && hasEntry(cold, "Count With Shot") && hasEntry(cold, "First With Shot"), "the palette offers queries over the other graphs' components");
    expect(hasEntry(cold, "Call doubled") && hasEntry(cold, "Raise Scorer.scored") && !hasEntry(cold, "Call addPoints"), "the palette offers the project's functions and other graphs' events, and keeps graph functions to their graph");
    const scorer = report(SCORER_PATH, readFileSync(join(folder, SCORER_PATH), "utf8"));
    expect(hasEntry(scorer, "Call addPoints") && hasEntry(scorer, "Raise Scorer.counted"), "the palette offers a graph its own functions and events");
    expect(!existsSync(join(folder, GENERATED_FOLDER)), "reports write no generated files");

    const unsaved = report(UNSAVED_PATH, moverText.replace("\"Mover\"", "\"Drifter\""));
    expect(unsaved.problems.length === 0 && hasEntry(unsaved, "Get Field Drifter.moving"), "a graph that is not saved yet reports under its own unsaved component name");

    const shot = parseBlueprintFile(readFileSync(join(folder, SHOT_PATH), "utf8"), SHOT_PATH);
    const variable = {name: ADDED_VARIABLE, type: "number", default: 0} as const;
    writeFileSync(join(folder, SHOT_PATH), blueprintFileText({...shot, variables: [...shot.variables, variable]}));
    const changed = report(MOVER_PATH, moverText);
    expect(hasEntry(changed, `Get Entity Field Shot.${ADDED_VARIABLE}`) && !hasEntry(cold, `Get Entity Field Shot.${ADDED_VARIABLE}`), "a graph saved on disk refreshes the cached catalog");
}

function main(): void {
    mkdirSync(FIXTURE_PARENT, {recursive: true});
    const folder = mkdtempSync(join(FIXTURE_PARENT, FIXTURE_PREFIX));
    try {
        cpSync(FIXTURE_PROJECT, folder, {recursive: true, filter: source => source !== join(FIXTURE_PROJECT, GENERATED_FOLDER)});
        checkFixture(folder);
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
    finishTest("blueprint report integration test");
}

main();
