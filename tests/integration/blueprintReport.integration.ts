import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {blueprintFileText, parseBlueprintFile} from "../../src/engine/blueprints/blueprintFile";
import type {BlueprintReportResponse} from "../../src/editor/project/blueprintReportApi";
import {WarmToolchain} from "../../src/toolchain/serve/warmToolchain";
import {GENERATED_FOLDER} from "../../src/toolchain/projectLayout";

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
const MS_DECIMALS = 1;
const NO_NODES = 0;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function hasEntry(report: BlueprintReportResponse, title: string): boolean {
    return report.palette?.some(entry => entry.title === title) ?? false;
}

function timed<T>(label: string, work: () => T): T {
    const started = performance.now();
    const result = work();
    log(`time ${label}: ${(performance.now() - started).toFixed(MS_DECIMALS)} ms`);
    return result;
}

function graphPath(name: string): string {
    return `blueprints/${name}.blueprint.json`;
}

function checkFixture(folder: string): void {
    const toolchain = new WarmToolchain();
    const report = (path: string, text: string): BlueprintReportResponse => toolchain.blueprintReport({op: "blueprint-report", project: folder, path, text});
    const moverText = readFileSync(join(folder, MOVER_PATH), "utf8");
    const cold = timed("first report, building the catalog", () => report(MOVER_PATH, moverText));
    const warm = timed("second report, from the cached catalog", () => report(MOVER_PATH, moverText));
    expect(JSON.stringify(cold) === JSON.stringify(warm), "a second report of the same text answers the same report");
    const keyed = timed("report naming the palette's key", () => toolchain.blueprintReport({op: "blueprint-report", project: folder, path: MOVER_PATH, text: moverText, paletteKey: cold.paletteKey}));
    expect(keyed.palette === undefined && keyed.paletteKey === cold.paletteKey && JSON.stringify(keyed.nodes) === JSON.stringify(cold.nodes), "a report naming the palette's key leaves the palette out");
    log(`size full report: ${JSON.stringify(cold).length} bytes, report without the palette: ${JSON.stringify(keyed).length} bytes`);
    expect(cold.palette?.every(entry => entry.pins.length > 0) ?? false, "every palette entry has its pins");
    for (const name of FIXTURE_GRAPHS) {
        const path = graphPath(name);
        const text = readFileSync(join(folder, path), "utf8");
        const reported = timed(`report of ${path}`, () => report(path, text));
        const document = parseBlueprintFile(text, path);
        const nodeCount = document.nodes.length + document.functions.reduce((count, each) => count + each.nodes.length, NO_NODES);
        expect(reported.problems.length === 0 && reported.nodes.length === nodeCount && reported.nodeMap.length > 0, `${path} reports no problems, each of its ${nodeCount} nodes and a node map (${JSON.stringify(reported.problems)})`);
        expect(reported.generatedFile === `${GENERATED_FOLDER}/blueprints/${name}.ts`, `${path} reports its generated file`);
    }
    expect(hasEntry(cold, "Action Step moveUp") && hasEntry(cold, "Action Pressed fire"), "the palette offers the project's input actions");
    expect(hasEntry(cold, "Get Resource Field BlueprintConfig.travelUnitsPerTick"), "the palette offers the config resource's fields");
    expect(hasEntry(cold, "Has Component Shot") && hasEntry(cold, "Get Variable travelled"), "the palette offers the other graphs' components and the graph's own variables");
    expect(hasEntry(cold, "For Each With Shot") && hasEntry(cold, "Count With Shot") && hasEntry(cold, "First With Shot"), "the palette offers queries over the other graphs' components");
    expect(cold.nodes.every(node => node.pins.length > 0), "every mover node has its pins");
    expect(hasEntry(cold, "Call doubled") && hasEntry(cold, "Raise Scorer.scored") && !hasEntry(cold, "Call addPoints"), "the palette offers the project's functions and other graphs' events, and keeps graph functions to their graph");
    const scorer = report(SCORER_PATH, readFileSync(join(folder, SCORER_PATH), "utf8"));
    expect(hasEntry(scorer, "Call addPoints") && hasEntry(scorer, "Raise Scorer.counted"), "the palette offers a graph its own functions and events");
    expect(!existsSync(join(folder, GENERATED_FOLDER)), "reports write no generated files");

    const unsaved = report(UNSAVED_PATH, moverText.replace("\"Mover\"", "\"Drifter\""));
    expect(unsaved.problems.length === 0 && hasEntry(unsaved, "Get Field Drifter.moving"), "a graph that is not saved yet reports under its own unsaved component name");

    const shot = parseBlueprintFile(readFileSync(join(folder, SHOT_PATH), "utf8"), SHOT_PATH);
    const variable = {name: ADDED_VARIABLE, type: "number", default: 0} as const;
    writeFileSync(join(folder, SHOT_PATH), blueprintFileText({...shot, variables: [...shot.variables, variable]}));
    const changed = timed("report after another graph changed on disk", () => report(MOVER_PATH, moverText));
    expect(hasEntry(changed, `Get Entity Field Shot.${ADDED_VARIABLE}`) && !hasEntry(cold, `Get Entity Field Shot.${ADDED_VARIABLE}`), "a graph saved on disk refreshes the cached catalog");

    const broken = report(MOVER_PATH, "{");
    expect(broken.problems.length === 1 && broken.palette?.length === 0, "text that does not parse reports one problem");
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
    if (failures > 0) {
        console.error(`${failures} blueprint report failures`);
        process.exit(1);
    }
    log("blueprint report integration test OK");
    process.exit(0);
}

main();
