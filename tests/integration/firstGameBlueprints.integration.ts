import {readFileSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import type {ProjectServer} from "../../src/editor/desktop";
import type {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import type {Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS} from "../../src/engine/input";
import {MemoryPlatform} from "../../src/engine/testing";
import {copyProjectSources, createBuildingProjectServer, ServedProjectSession, withServedProject} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {waitUntil} from "../support/waiting";

const EXAMPLE = join(resolve(__dirname, "..", ".."), "docs", "examples", "first-game-blueprints");
const LABEL = "first game with blueprints";
const MOVEMENT_BLUEPRINT = join("blueprints", "playerMovement.blueprint.json");
const SPEED = 20;
const FASTER = 60;
const SPEED_LINK = ["speed.value", "distance.a"];
const DISTANCE_NODE = "distance";
const PLAYER = "Player";
const COIN = "Coin";
const SCORE_TEXT = "Score text";
const AT_THE_PLAYER = [0, 0, 0];
const TICKS_PER_SECOND = 60;
const SPEED_TOLERANCE = 0.01;
const SETTLE_TICKS = 10;
const OPEN_TIMEOUT_MS = 120_000;
const RELOAD_TIMEOUT_MS = 120_000;
const PLAY_TIMEOUT_MS = 20_000;
const RELOADED_CODE = "info: Reloaded the game code";

interface EditedBlueprint {
    readonly nodes: {readonly id: string, values: Readonly<Record<string, unknown>>}[];
    links: readonly (readonly string[])[];
}

class PlayedExample {
    public constructor(private readonly session: ProjectWorldSession, private readonly folder: string, private readonly reloads: () => number) {
    }

    private async entityNamed(name: string): Promise<Entity> {
        return (await this.session.request({op: "listEntities"})).entities.find(entity => entity.name === name)!.entity;
    }

    public async field(name: string, typeName: string, key: string): Promise<unknown> {
        const {components} = await this.session.request({op: "getEntity", entity: await this.entityNamed(name)});
        return components.find(component => component.typeName === typeName)?.fields[key];
    }

    public async points(): Promise<unknown> {
        return (await this.session.request({op: "getResource", typeName: "Score"})).fields.points;
    }

    private async ticks(): Promise<number> {
        return (await this.session.request({op: "getTickStats"})).gameplayTicks;
    }

    public async ticksPass(): Promise<void> {
        const target = await this.ticks() + SETTLE_TICKS;
        await waitUntil(async () => await this.ticks() >= target, PLAY_TIMEOUT_MS);
    }

    public async play(): Promise<void> {
        await this.session.request({op: "setMode", mode: "play"});
        await this.ticksPass();
    }

    public async putCoinOnPlayer(): Promise<void> {
        await this.session.request({op: "setField", entity: await this.entityNamed(COIN), typeName: "LocalPosition", key: "xyz", value: AT_THE_PLAYER});
        await this.ticksPass();
    }

    public async unitsPerSecond(): Promise<number> {
        await this.session.request({op: "setMode", mode: "paused"});
        const xOf = async (): Promise<number> => (await this.field(PLAYER, "LocalPosition", "xyz") as readonly number[])[0];
        this.session.sendInput([{type: "keyDown", key: Key.Right, repeat: false, ...NO_MODIFIERS}]);
        await this.session.request({op: "step", count: 1});
        const from = await xOf();
        await this.session.request({op: "step", count: SETTLE_TICKS});
        const moved = await xOf() - from;
        this.session.sendInput([{type: "keyUp", key: Key.Right, ...NO_MODIFIERS}]);
        await this.session.request({op: "setMode", mode: "play"});
        await this.ticksPass();
        return moved / SETTLE_TICKS * TICKS_PER_SECOND;
    }

    public async speedUp(): Promise<boolean> {
        const path = join(this.folder, MOVEMENT_BLUEPRINT), before = this.reloads(), blueprint = JSON.parse(readFileSync(path, "utf8")) as EditedBlueprint;
        blueprint.links = blueprint.links.filter(link => link.join() !== SPEED_LINK.join());
        blueprint.nodes.find(({id}) => id === DISTANCE_NODE)!.values = {a: FASTER};
        writeFileSync(path, JSON.stringify(blueprint));
        const isReloaded = await waitUntil(() => this.reloads() > before, RELOAD_TIMEOUT_MS);
        await this.ticksPass();
        return isReloaded;
    }
}

async function playExample(server: ProjectServer, folder: string): Promise<void> {
    const {project} = new InspectorTestWorld(new MemoryPlatform());
    const served = new ServedProjectSession(server, folder, "pixels", project), {session, lines} = served;
    try {
        await session.open();
        await waitUntil(() => project.workspace !== undefined && project.workspace.entities.length > 0, OPEN_TIMEOUT_MS);
        const example = new PlayedExample(session, folder, () => lines.filter(line => line.startsWith(RELOADED_CODE)).length);
        await example.play();
        await example.putCoinOnPlayer();
        expect(await example.points() === 1 && await example.field(SCORE_TEXT, "UiText", "text") === "Score: 1", `the player picks up the coin (${await example.points()}, ${await example.field(SCORE_TEXT, "UiText", "text")})`);
        const before = await example.unitsPerSecond();
        expect(Math.abs(before - SPEED) < SPEED_TOLERANCE, `the player moves ${SPEED} units per second (${before})`);
        expect(await example.speedUp(), "the changed speed of the blueprint is loaded during Play");
        const after = await example.unitsPerSecond();
        expect(Math.abs(after - FASTER) < SPEED_TOLERANCE, `the player moves ${FASTER} units per second now (${after})`);
        expect(await example.points() === 1 && await example.field(SCORE_TEXT, "UiText", "text") === "Score: 1", `the score is still there (${await example.points()}, ${await example.field(SCORE_TEXT, "UiText", "text")})`);
        expect(served.problems().length === 0, `nothing went wrong on the way (${served.problems().join(" | ")})`);
    } finally {
        session.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: "firstGameBlueprints-", label: LABEL, fill: folder => copyProjectSources(EXAMPLE, folder)}, createBuildingProjectServer(), playExample);
    finishTest(LABEL);
}

void main();
