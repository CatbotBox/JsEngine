import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import type {ProjectServer} from "../../src/editor/desktop";
import type {EditorMode} from "../../src/editor/editorProtocol";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {reactToChangedFiles} from "../../src/editor/model/projectFileReactions";
import type {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import type {Entity} from "../../src/engine/core";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../src/engine/scene";
import {MemoryPlatform} from "../../src/engine/testing";
import {sceneText} from "../../src/engine/testing/sceneDocuments";
import {graphText} from "../../src/toolchain/testing/blueprintGraphs";
import {createBuildingProjectServer, messageOf, ServedProjectSession, withServedProject, writeProjectFiles} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

interface Reloaded {
    readonly files: Readonly<Record<string, string>>;
    readonly codeChanges: boolean;
}

const FIXTURE_PREFIX = "blueprintResources-";
const LABEL = "blueprint resources";
const BACKEND = "pixels";
const MANIFEST = "jsengine.project.json";
const SCORE_ASSET = "assets/score.asset.json";
const TALLY_SCRIPT = "scripts/tally.ts";
const MAIN_SCENE = "scenes/main.scene.json";
const OTHER_SCENE = "scenes/other.scene.json";
const COLLECTOR = "Collector";
const DISPLAY = "Display";
const METER = "Meter";
const ARRIVED = "Arrived";
const SCORE = "Score";
const TALLY = "Tally";
const COLLECTED_POINTS = 7;
const TALLIED = 2;
const START_POINTS = 3;
const SECOND_START_POINTS = 5;
const THIRD_START_POINTS = 6;
const START_LIVES = 4;
const LEAVE = true;
const NO_DISPLAY = "no display";
const OPEN_TIMEOUT_MS = 120_000;
const RELOAD_TIMEOUT_MS = 120_000;
const PLAY_TIMEOUT_MS = 20_000;
const SETTLE_TICKS = 20;
const RELOADED_CODE = "info: Reloaded the game code";

function scoreText(points: number, livesOrNone?: number): string {
    const lives = livesOrNone === undefined ? {} : {lives: livesOrNone}, livesType = livesOrNone === undefined ? {} : {lives: "number"};
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: SCORE, schema: {points: "number", ...livesType}, fields: {points, ...lives}});
}

function tallySource(version: number): string {
    return [
        `import {Resource, System} from "@jsengine/engine/core";`,
        `import {Score} from "../generated/resources";`,
        `export class Tally extends Resource {`,
        `    public count = 0;`,
        `    public seenPoints = 0;`,
        `    public version = 0;`,
        `}`,
        `export class TallySystem extends System {`,
        `    onUpdate(): void {`,
        `        const tally = this.world.resources.getOrCreate(Tally);`,
        `        tally.seenPoints = this.world.resources.get(Score).points;`,
        `        tally.version = ${version};`,
        `    }`,
        `}`,
        "",
    ].join("\n");
}

const COLLECTOR_GRAPH = graphText({
    name: COLLECTOR,
    variables: [{name: "collected", type: "boolean", default: false}, {name: "leaving", type: "boolean", default: false}],
    nodes: [
        ["tick", "event.tick"],
        ["steps", "flow.sequence"],
        ["collected", "variable.get", {variable: "collected"}],
        ["unlessCollected", "flow.branch"],
        ["score", "resource.add", {field: `${SCORE}.points`, value: COLLECTED_POINTS}],
        ["tally", "resource.add", {field: `${TALLY}.count`, value: TALLIED}],
        ["collect", "variable.set", {variable: "collected", value: true}],
        ["leaving", "variable.get", {variable: "leaving"}],
        ["whenLeaving", "flow.branch"],
        ["leave", "scene.load", {scene: OTHER_SCENE}],
        ["stay", "variable.set", {variable: "leaving", value: false}],
    ],
    links: [
        ["tick.then", "steps.in"], ["steps.then0", "unlessCollected.in"], ["collected.value", "unlessCollected.condition"], ["unlessCollected.false", "score.in"], ["score.then", "tally.in"], ["tally.then", "collect.in"],
        ["steps.then1", "whenLeaving.in"], ["leaving.value", "whenLeaving.condition"], ["whenLeaving.true", "leave.in"], ["leave.then", "stay.in"],
    ],
});

const DISPLAY_GRAPH = graphText({
    name: DISPLAY,
    after: ["CollectorSystem"],
    variables: [{name: "shown", type: "number", default: 0}, {name: "changes", type: "number", default: 0}],
    nodes: [
        ["changed", "resource.changed", {field: `${SCORE}.points`}],
        ["points", "resource.get", {field: `${SCORE}.points`}],
        ["show", "variable.set", {variable: "shown"}],
        ["count", "field.add", {field: `${DISPLAY}.changes`, value: 1}],
    ],
    links: [["changed.then", "show.in"], ["points.value", "show.value"], ["show.then", "count.in"]],
});

const METER_GRAPH = graphText({
    name: METER,
    variables: [{name: "level", type: "number", default: 0}],
    nodes: [["tick", "event.tick"], ["points", "resource.get", {field: `${SCORE}.points`}], ["measure", "variable.set", {variable: "level"}]],
    links: [["tick.then", "measure.in"], ["points.value", "measure.value"]],
});

const FILES: Readonly<Record<string, string>> = {
    [MANIFEST]: JSON.stringify({name: "Resources", startScene: MAIN_SCENE, resources: [{type: SCORE, path: SCORE_ASSET}]}),
    [SCORE_ASSET]: scoreText(START_POINTS),
    [TALLY_SCRIPT]: tallySource(0),
    "blueprints/collector.blueprint.json": COLLECTOR_GRAPH,
    "blueprints/display.blueprint.json": DISPLAY_GRAPH,
    "blueprints/meter.blueprint.json": METER_GRAPH,
    [MAIN_SCENE]: sceneText({id: 1, name: COLLECTOR, components: {Collector: {}}}, {id: 2, name: DISPLAY, components: {Display: {}}}, {id: 3, name: METER, components: {Meter: {}}}),
    [OTHER_SCENE]: sceneText({name: ARRIVED, components: {LocalPosition: {xyz: [0, 0, 0]}}}),
};

function displayText(shown: unknown, changes: unknown): string {
    return `${shown} after ${changes}`;
}

class ResourcePlay {
    private codeVersion = 0;

    public constructor(private readonly session: ProjectWorldSession, private readonly folder: string, private readonly reloads: () => number, private readonly reloadedAssets: () => number) {
    }

    public async fields(typeName: string): Promise<Readonly<Record<string, unknown>>> {
        return (await this.session.request({op: "getResource", typeName})).fields;
    }

    public async points(): Promise<unknown> {
        return (await this.fields(SCORE)).points;
    }

    public async setMode(mode: EditorMode): Promise<void> {
        await this.session.request({op: "setMode", mode});
        if (mode === "play") await this.ticksPass();
    }

    public async ticksPass(): Promise<void> {
        const ticks = async (): Promise<number> => (await this.session.request({op: "getTickStats"})).gameplayTicks;
        const target = await ticks() + SETTLE_TICKS;
        await waitUntil(async () => await ticks() >= target, PLAY_TIMEOUT_MS);
    }

    public withChangedCode(files: Readonly<Record<string, string>> = {}): Reloaded {
        return {files: {...files, [TALLY_SCRIPT]: tallySource(++this.codeVersion)}, codeChanges: true};
    }

    public async reload({files, codeChanges}: Reloaded): Promise<boolean> {
        const count = codeChanges ? this.reloads : this.reloadedAssets, before = count();
        writeProjectFiles(this.folder, files);
        const isReloaded = await waitUntil(() => count() > before, RELOAD_TIMEOUT_MS);
        await this.ticksPass();
        return isReloaded;
    }

    public async entityNamed(name: string): Promise<Entity | undefined> {
        return (await this.session.request({op: "listEntities"})).entities.find(entity => entity.name === name)?.entity;
    }

    public async display(): Promise<string> {
        const entity = await this.entityNamed(DISPLAY);
        if (entity === undefined) return NO_DISPLAY;
        const shown = (await this.session.request({op: "getEntity", entity})).components.find(component => component.typeName === DISPLAY)?.fields;
        return displayText(shown?.shown, shown?.changes);
    }

    public async unstatedOrdersOf(blueprint: string): Promise<string> {
        const {unordered} = await this.session.request({op: "getSystem", name: `${blueprint}System`});
        return unordered.map(({name, shared}) => `${name}: ${shared.map(use => `${use.typeName} ${use.isResource === true ? "resource" : "component"} ${use.writes} ${use.otherWrites}`).join()}`).join("; ");
    }

    public async leaveScene(): Promise<boolean> {
        const entity = await this.entityNamed(COLLECTOR);
        if (entity === undefined) return false;
        await this.session.request({op: "setField", entity, typeName: COLLECTOR, key: "leaving", value: LEAVE});
        return await waitUntil(async () => await this.entityNamed(ARRIVED) !== undefined && await this.entityNamed(COLLECTOR) === undefined, PLAY_TIMEOUT_MS);
    }
}

async function verifyPlayReloadAndStop(play: ResourcePlay): Promise<void> {
    const collected = START_POINTS + COLLECTED_POINTS;
    expect(await play.points() === START_POINTS, `while editing, the score is what its file says (${await play.points()})`);
    await play.setMode("play");
    const tally = await play.fields(TALLY);
    expect(await play.points() === collected && tally.count === TALLIED, `a blueprint adds to a resource of an asset file, and to one a script declares and creates (${await play.points()}, ${tally.count})`);
    expect(tally.seenPoints === collected, `a script reads what the blueprint wrote (${tally.seenPoints})`);
    expect(await play.display() === displayText(collected, 1), `Resource Changed ran once, with the value the other blueprint wrote in that tick (${await play.display()})`);
    const [meter, display] = [await play.unstatedOrdersOf(METER), await play.unstatedOrdersOf(DISPLAY)];
    expect(meter === `${COLLECTOR}System: ${SCORE} resource false true` && display === "", `the editor warns about the blueprint that reads the score in no stated order, not about the one that states it (${meter}; ${display})`);
    expect(await play.reload(play.withChangedCode()), "changed code is loaded during Play");
    expect(await play.display() === displayText(collected, 2), `it runs once more in the new code's first tick (${await play.display()})`);
    const reloaded = await play.fields(TALLY);
    expect(await play.points() === collected && reloaded.count === TALLIED && reloaded.version === 1, `both values are still there in the new code (${await play.points()}, ${JSON.stringify(reloaded)})`);
    await play.setMode("edit");
    expect(await play.points() === START_POINTS, `Stop gives the start value again (${await play.points()})`);
    expect(await messageOf(play.fields(TALLY)) !== "", "Stop removes the resource that the game created");
    expect(await play.display() === displayText(0, 0), `and the display is as the scene has it (${await play.display()})`);
    await play.setMode("play");
    expect(await play.display() === displayText(collected, 1), `in a second Play, Resource Changed runs again (${await play.display()})`);
    expect(await play.points() === collected && (await play.fields(TALLY)).count === TALLIED, `a second Play starts from the start values (${await play.points()})`);
}

async function verifyChangedStartValues(play: ResourcePlay): Promise<void> {
    expect(await play.reload(play.withChangedCode({[SCORE_ASSET]: scoreText(SECOND_START_POINTS)})), "a new start value and changed code are loaded together during Play");
    await play.setMode("edit");
    expect(await play.points() === SECOND_START_POINTS, `Stop gives the start value the file has now, not the one from before Play (${await play.points()})`);
    await play.setMode("play");
    expect(await play.reload({files: {[SCORE_ASSET]: scoreText(THIRD_START_POINTS)}, codeChanges: false}), "a new start value alone is loaded during Play");
    expect(await play.points() === THIRD_START_POINTS, `it replaces the running value (${await play.points()})`);
    expect(await play.display() === displayText(THIRD_START_POINTS, 2), `and Resource Changed shows it (${await play.display()})`);
    expect(await play.reload({files: {[SCORE_ASSET]: scoreText(THIRD_START_POINTS, START_LIVES)}, codeChanges: true}), "a new field is loaded during Play");
    await play.setMode("edit");
    const {points, lives} = await play.fields(SCORE);
    expect(points === THIRD_START_POINTS && lives === START_LIVES, `Stop gives the start values of the old field and the new one (${points}, ${lives})`);
}

async function verifySceneChange(play: ResourcePlay): Promise<void> {
    await play.setMode("play");
    const before = await play.points();
    expect(before === THIRD_START_POINTS + COLLECTED_POINTS, `the blueprint collected before the scene changes (${before})`);
    expect(await play.leaveScene(), "the blueprint loads the other scene, and the first one goes");
    expect(await play.points() === before, `the score is the same in the other scene (${await play.points()})`);
    await play.setMode("edit");
    expect(await play.points() === THIRD_START_POINTS && await play.entityNamed(COLLECTOR) !== undefined, `Stop brings back the first scene and the start value (${await play.points()})`);
}

async function playResources(server: ProjectServer, folder: string): Promise<void> {
    const {project} = new InspectorTestWorld(new MemoryPlatform());
    const served = new ServedProjectSession(server, folder, BACKEND, project), {session, lines} = served;
    const followed = new Set<EditorWorkspace["session"]["files"]>();
    let reloadedAssets = 0;
    const followFiles = (): void => {
        const workspace = project.workspace;
        if (workspace === undefined || followed.has(workspace.session.files)) return;
        followed.add(workspace.session.files);
        workspace.session.files.onChange(change => {
            reactToChangedFiles(workspace, change);
            if (change.paths.includes(SCORE_ASSET)) reloadedAssets++;
        });
    };
    const reloads = (): number => {
        followFiles();
        return lines.filter(line => line.startsWith(RELOADED_CODE)).length;
    };
    try {
        await session.open();
        await waitUntil(() => project.workspace !== undefined && project.workspace.entities.length > 0, OPEN_TIMEOUT_MS);
        followFiles();
        const play = new ResourcePlay(session, folder, reloads, () => reloadedAssets);
        await verifyPlayReloadAndStop(play);
        await verifyChangedStartValues(play);
        await verifySceneChange(play);
        expect(served.problems().length === 0, `nothing went wrong on the way (${served.problems().join(" | ")})`);
    } finally {
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: FIXTURE_PREFIX, label: LABEL, fill: folder => writeProjectFiles(folder, FILES)}, createBuildingProjectServer(), playResources);
    finishTest(LABEL);
}

void main();
