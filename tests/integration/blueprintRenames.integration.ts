import {join, resolve} from "path";
import {readFileSync, writeFileSync} from "fs";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import type {ProjectServer} from "../../src/editor/desktop";
import {blueprintEditorHostOf, BlueprintEditors} from "../../src/editor/model/blueprints";
import type {BlueprintEditor} from "../../src/editor/model/blueprints";
import {renameVariable} from "../../src/editor/model/blueprints/blueprintGraphActions";
import {TEST_TEXT_MEASURE} from "../../src/editor/model/blueprints/blueprintTestGraph";
import {authorSchemaEdit} from "../../src/editor/model/schemaAuthoring";
import {renameSchemaField} from "../../src/editor/model/schemaEdits";
import {SCHEMA_ROOT} from "../../src/editor/model/schemaStructs";
import {MemoryPlatform} from "../../src/engine/testing";
import {copyProjectSources, createBuildingProjectServer, ServedProjectSession, withServedProject} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

const ROOT = resolve(__dirname, "..", "..");
const SOURCE_PROJECT = join(ROOT, "docs", "examples", "first-game-blueprints");
const FIXTURE_PREFIX = "blueprintRenames-";
const LABEL = "blueprint renames";
const BACKEND = "pixels";
const SCORE_PATH = "assets/score.asset.json";
const COIN_PATH = "blueprints/coin.blueprint.json";
const QUIT_PATH = "blueprints/quit.blueprint.json";
const COIN_READER_NODES = [
    {id: "coin", type: "query.first", at: [0, 320], values: {with: ["Coin"], without: []}},
    {id: "coinValue", type: "entity.getField", at: [410, 320], values: {field: "Coin.value"}},
];
const COIN_READER_LINKS = [["coin.entity", "coinValue.entity"]];
const RELOADED_CODE = "info: Reloaded the game code";
const TIMEOUT_MS = 120_000;

interface GraphFile {
    readonly nodes: readonly object[];
    readonly links: readonly (readonly string[])[];
}

function fillProject(folder: string): void {
    copyProjectSources(SOURCE_PROJECT, folder);
    const path = join(folder, QUIT_PATH), graph = JSON.parse(readFileSync(path, "utf8")) as GraphFile;
    writeFileSync(path, JSON.stringify({...graph, nodes: [...graph.nodes, ...COIN_READER_NODES], links: [...graph.links, ...COIN_READER_LINKS]}));
}

async function renameInServedProject(server: ProjectServer, folder: string): Promise<void> {
    const {project} = new InspectorTestWorld(new MemoryPlatform());
    const served = new ServedProjectSession(server, folder, BACKEND, project), {session, lines} = served;
    let editors: BlueprintEditors | undefined;
    try {
        await session.open();
        await waitUntil(() => project.workspace !== undefined && project.workspace.entities.length > 0, TIMEOUT_MS);
        const workspace = project.workspace!, services = session.services!;
        const opened = editors = new BlueprintEditors(blueprintEditorHostOf(workspace, request => services.blueprintReport(request), () => TEST_TEXT_MEASURE));
        const coin = await opened.open(COIN_PATH), quit = await opened.open(QUIT_PATH);
        const reloads = (): number => lines.filter(line => line.startsWith(RELOADED_CODE)).length;
        const verifyBuilds = async (what: string, editor: BlueprintEditor, name: string, change: () => Promise<unknown>): Promise<void> => {
            const before = reloads();
            await change();
            const onDisk = readFileSync(join(folder, editor.path), "utf8");
            expect(!editor.dirty && editor.text?.includes(name) === true && onDisk.includes(name), `${what}: ${editor.path} is saved with ${name}`);
            expect(await waitUntil(() => reloads() > before, TIMEOUT_MS) && served.problems().length === 0, `${what}: the game code builds and is loaded without an error (${served.problems().join(" | ")})`);
        };
        await verifyBuilds("renaming a resource's field", coin, `"Score.total"`, () => authorSchemaEdit(workspace, SCORE_PATH, "Rename points", renameSchemaField(SCHEMA_ROOT, "points", "total"), opened));
        await verifyBuilds("undoing it", coin, `"Score.points"`, () => workspace.undoLast());
        await verifyBuilds("renaming a blueprint's variable", quit, `"Coin.worth"`, async () => {
            renameVariable(coin, "value", "worth");
            await coin.save();
        });
    } finally {
        editors?.dispose();
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: FIXTURE_PREFIX, label: LABEL, fill: fillProject}, createBuildingProjectServer(), renameInServedProject);
    finishTest(LABEL);
}

void main();
