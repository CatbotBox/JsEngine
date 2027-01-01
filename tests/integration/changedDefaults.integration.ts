import {readFileSync} from "fs";
import {join} from "path";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import type {ProjectServer} from "../../src/editor/desktop";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import type {Entity} from "../../src/engine/core";
import {parseSceneDocument} from "../../src/engine/scene";
import {MemoryPlatform} from "../../src/engine/testing";
import {sceneText} from "../../src/engine/testing/sceneDocuments";
import {graphText} from "../../src/toolchain/testing/blueprintGraphs";
import {createBuildingProjectServer, ServedProjectSession, withServedProject, writeProjectFiles} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

const FIXTURE_PREFIX = "changedDefaults-";
const LABEL = "changed defaults";
const BACKEND = "pixels";
const MANIFEST = "jsengine.project.json";
const SCRIPT = "scripts/runner.ts";
const BLUEPRINT = "blueprints/walker.blueprint.json";
const MAIN_SCENE = "scenes/main.scene.json";
const RUNNER = "Runner";
const WALKER = "Walker";
const SPEED = "speed";
const EXISTING = "existing";
const EMPTY = "empty";
const OLD_DEFAULT = 5;
const NEW_DEFAULT = 8;
const OPEN_TIMEOUT_MS = 120_000;
const RELOAD_TIMEOUT_MS = 120_000;
const RELOADED_CODE = "info: Reloaded the game code";

function codeWithDefault(speed: number): Readonly<Record<string, string>> {
    return {
        [SCRIPT]: [`import {Component} from "@jsengine/engine/core";`, `export class ${RUNNER} extends Component {`, `    public ${SPEED} = ${speed};`, "}", ""].join("\n"),
        [BLUEPRINT]: graphText({name: WALKER, variables: [{name: SPEED, type: "number", default: speed}], nodes: [["tick", "event.tick"]], links: []}),
    };
}

const FILES: Readonly<Record<string, string>> = {
    [MANIFEST]: JSON.stringify({name: "Changed defaults", startScene: MAIN_SCENE}),
    [MAIN_SCENE]: sceneText({name: EMPTY, components: {LocalPosition: {xyz: [0, 0, 0]}}}),
    ...codeWithDefault(OLD_DEFAULT),
};

function savedSpeed(folder: string, typeName: string): unknown {
    const {entities} = parseSceneDocument(readFileSync(join(folder, MAIN_SCENE), "utf8"));
    return entities.find(({name}) => name === EXISTING)?.components[typeName]?.[SPEED];
}

async function entityNamed(workspace: EditorWorkspace, name: string): Promise<Entity> {
    return (await workspace.request({op: "listEntities"})).entities.find(entity => entity.name === name)!.entity;
}

async function speedOf(workspace: EditorWorkspace, name: string, typeName: string): Promise<unknown> {
    const {components} = await workspace.request({op: "getEntity", entity: await entityNamed(workspace, name)});
    return components.find(component => component.typeName === typeName)?.fields[SPEED];
}

async function verifyReset(workspace: EditorWorkspace, typeName: string): Promise<void> {
    const existing = await entityNamed(workspace, EXISTING), kept = await speedOf(workspace, EXISTING, typeName);
    expect(kept === OLD_DEFAULT, `the ${typeName} that was in the scene keeps the old default after the reload (${kept})`);
    await workspace.addComponent([await entityNamed(workspace, EMPTY)], typeName);
    const added = await speedOf(workspace, EMPTY, typeName);
    expect(added === NEW_DEFAULT, `a ${typeName} added now has the new default (${added})`);
    await workspace.resetComponent([existing], typeName);
    const reset = await speedOf(workspace, EXISTING, typeName);
    expect(reset === NEW_DEFAULT, `Reset gives the existing ${typeName} the new default (${reset})`);
    await workspace.undoLast();
    const undone = await speedOf(workspace, EXISTING, typeName);
    expect(undone === OLD_DEFAULT, `undoing the Reset brings the old value back (${undone})`);
}

async function changeDefaults(server: ProjectServer, folder: string): Promise<void> {
    const {project} = new InspectorTestWorld(new MemoryPlatform());
    const served = new ServedProjectSession(server, folder, BACKEND, project), {session, lines} = served;
    const reloads = (): number => lines.filter(line => line.startsWith(RELOADED_CODE)).length;
    try {
        await session.open();
        await waitUntil(() => project.workspace !== undefined && project.workspace.entities.length > 0, OPEN_TIMEOUT_MS);
        const workspace = project.workspace!;
        await workspace.createEmpty(null);
        const [created] = workspace.selection;
        await workspace.rename(created, EXISTING);
        for (const typeName of [RUNNER, WALKER]) await workspace.addComponent([created], typeName);
        expect(await workspace.scenes.save(), "the scene is saved");
        const saved = [RUNNER, WALKER].map(typeName => savedSpeed(folder, typeName));
        expect(saved.every(speed => speed === OLD_DEFAULT), `the saved file holds the default of both components (${saved.join()})`);

        writeProjectFiles(folder, codeWithDefault(NEW_DEFAULT));
        const areNewDefaults = async (): Promise<boolean> => (await Promise.all([RUNNER, WALKER].map(typeName => workspace.request({op: "defaultComponentFields", typeName})))).every(({fields}) => fields[SPEED] === NEW_DEFAULT);
        expect(await waitUntil(async () => reloads() > 0 && await areNewDefaults(), RELOAD_TIMEOUT_MS), "the changed script and blueprint are loaded");
        for (const typeName of [RUNNER, WALKER]) await verifyReset(workspace, typeName);

        await workspace.request({op: "loadScene", sceneText: readFileSync(join(folder, MAIN_SCENE), "utf8"), path: MAIN_SCENE});
        const reopened = await Promise.all([RUNNER, WALKER].map(typeName => speedOf(workspace, EXISTING, typeName)));
        expect(reopened.every(speed => speed === OLD_DEFAULT), `the scene opened again from its file has the old values too (${reopened.join()})`);
        expect(served.problems().length === 0, `nothing went wrong on the way (${served.problems().join(" | ")})`);
    } finally {
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: FIXTURE_PREFIX, label: LABEL, fill: folder => writeProjectFiles(folder, FILES)}, createBuildingProjectServer(), changeDefaults);
    finishTest(LABEL);
}

void main();
