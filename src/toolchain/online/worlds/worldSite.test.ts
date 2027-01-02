import {mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {lastingWorldPath, lastingWorldPlayPath} from "../../../engine/lastingWorlds";
import {capturedConsole} from "../../../engine/testing/consoleCapture";
import {afterEach, beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {failureOf, nextTask} from "../../../engine/testing/promises";
import type {LastingWorldHealth} from "../../../hosts/server";
import {gameServerScriptIn, matchServersOf} from "../../build/gameServerScripts";
import {problemsOf, statusLines} from "../../commands/online";
import {writeBuiltFile} from "../../testing/builtGame";
import {BROKE_DOWN, EXITED, FakeBrowser, FakeChildren, FakeMatchSocket, ManualClock} from "../matches/matchTestRig";
import {MatchSite} from "../matches/matchSite";
import {LastingWorldState, RESTART_PAUSES_MS, STEADY_AFTER_MS, WORLD_PROCESS_LIMITS} from "./lastingWorld";
import type {LastingWorldStatus} from "./lastingWorld";
import {askRunningSite, openWorldControl, WorldOrder} from "./worldControl";
import {WorldSite} from "./worldSite";

const GAME = "cave";
const PLAIN_GAME = "plain";
const SITE = "http://games.test";
const PORT = 4321;
const VISITOR = "203.0.113.5";
const NO_HEADERS = {};
const HEALTH: LastingWorldHealth = {ticksPerSecond: 60, tickMs: 1.5, longestFrameMs: 4, busyShare: 0.1, isOverloaded: false, players: 1, msSinceSavedOrNull: 500, waitingRecords: 0, saveFailureOrNull: null, saveProblemOrNull: null};

let parent: string, siteFolder: string, dataFolder: string;
let clients: (string | undefined)[];
let clock: ManualClock, children: FakeChildren, sockets: FakeMatchSocket[], site: WorldSite;

function build(game: string, serverText: string, server: object): void {
    const place = matchServersOf(siteFolder);
    mkdirSync(place.scriptsFolder, {recursive: true});
    writeBuiltFile(siteFolder, game, "jsengine.project.json", JSON.stringify({name: game, targets: {web: {}, server}}));
    writeFileSync(gameServerScriptIn(place, game), serverText);
}

function worldSite(data = dataFolder): WorldSite {
    return new WorldSite({siteFolder, dataFolder: data, headers: NO_HEADERS, clock, startChild: children.start, openSocket: (port, clientOrNone) => {
        clients.push(clientOrNone);
        const socket = new FakeMatchSocket(port);
        sockets.push(socket);
        return socket;
    }});
}

async function offer(): Promise<unknown> {
    return await site.answer(new Request(`${SITE}/${lastingWorldPath(GAME)}`), {peerAddress: undefined, upgrade: () => undefined})!.json();
}

function playing(origin = SITE): {readonly status: number | undefined, readonly browser: FakeBrowser} {
    const browser = new FakeBrowser();
    const answer = site.answer(new Request(`${SITE}/${lastingWorldPlayPath(GAME)}`, {headers: {Origin: origin, Host: "games.test", Upgrade: "websocket"}}), {peerAddress: VISITOR, upgrade: accept => {
        accept(browser);
        return undefined;
    }});
    return {status: answer?.status, browser};
}

async function started(): Promise<void> {
    await capturedConsole(async () => {
        site.start();
        children.started.at(-1)!.listen(PORT);
        await nextTask();
    });
}

beforeEach(() => {
    parent = mkdtempSync(join(tmpdir(), "jsengine-world-site-"));
    siteFolder = join(parent, "site");
    dataFolder = join(parent, "data");
    clock = new ManualClock();
    children = new FakeChildren();
    sockets = [];
    clients = [];
    build(GAME, "first", {lastingWorld: {maxPlayers: 2}});
    build(PLAIN_GAME, "plain", {});
    site = worldSite();
});

afterEach(() => {
    site.kill();
    rmSync(parent, {recursive: true, force: true});
});

describe("the lasting worlds of a site", () => {
    test("start with the site, only for games that have one, with a folder of their own", async () => {
        await started();
        expect(children.started.length).toBe(1);
        expect(children.started[0].requests[0]).toEqual({kind: "start", port: 0, directory: join(siteFolder, GAME), reach: "thisComputer", savedWorldFolderOrNone: join(dataFolder, "worlds", GAME)});
        expect(await offer()).toEqual({version: (await offer() as {version: string}).version, isOpen: true, isFull: false});
        expect(site.answer(new Request(`${SITE}/${lastingWorldPath(PLAIN_GAME)}`), {peerAddress: undefined, upgrade: () => undefined})!.status).toBe(404);
        clock.pass(10 * STEADY_AFTER_MS);
        expect(children.started.length).toBe(1);
    });

    test("let players of the site's own pages in up to the limit, and count those who leave", async () => {
        await started();
        expect(playing("http://elsewhere.test").status).toBe(403);
        const first = playing();
        playing();
        sockets[0].open();
        sockets[0].deliver(Uint8Array.of(8).buffer);
        expect([first.status, first.browser.received, clients[0]]).toEqual([undefined, [[8]], VISITOR]);
        expect(playing().status).toBe(503);
        expect((await offer() as {isFull: boolean}).isFull).toBe(true);
        sockets[0].closeWith(1000);
        expect(first.browser.closes).toBe(1);
        expect(playing().status).toBeUndefined();
    });

    test("start again after crashes with growing pauses, which begin anew once a world was steady", async () => {
        await started();
        const {errors} = await capturedConsole(async () => {
            for (const pauseMs of [...RESTART_PAUSES_MS, RESTART_PAUSES_MS.at(-1)!]) {
                const count = children.started.length;
                children.started.at(-1)!.end(BROKE_DOWN);
                expect((await offer() as {isOpen: boolean}).isOpen).toBe(false);
                clock.pass(pauseMs - 1);
                expect(children.started.length).toBe(count);
                clock.pass(1);
                expect(children.started.length).toBe(count + 1);
            }
            children.started.at(-1)!.listen(PORT);
            await nextTask();
            clock.pass(STEADY_AFTER_MS);
            children.started.at(-1)!.end(BROKE_DOWN);
            clock.pass(RESTART_PAUSES_MS[0]);
        });
        expect(children.started.length).toBe(RESTART_PAUSES_MS.length + 3);
        expect(errors[0]).toBe(`THE WORLD OF ${GAME} DOES NOT RUN: it ended with exit code 1. It starts again in 1 s.`);
    });

    test("a restart tells the players, waits, lets the world save, and starts the new files", async () => {
        await started();
        const {version} = await offer() as {version: string}, [world] = site.worldsFor(GAME);
        build(GAME, "second", {lastingWorld: {maxPlayers: 2}});
        expect(world.status.hasNewerFiles).toBe(true);
        await capturedConsole(async () => {
            const restarting = world.restart(20);
            expect(await failureOf(world.stop(0))).toBe(`the world of ${GAME} is already stopping or starting again`);
            expect(children.started[0].requests.slice(1)).toEqual([{kind: "announceRestart", seconds: 20}]);
            clock.pass(19_999);
            expect(children.started[0].requests.length).toBe(2);
            clock.pass(1);
            await nextTask();
            expect(children.started[0].requests[2]).toEqual({kind: "stop"});
            clock.pass(WORLD_PROCESS_LIMITS.stopGraceMs - 1);
            expect(children.started[0].kills).toBe(0);
            children.started[0].end(EXITED);
            await nextTask();
            children.started[1].listen(PORT);
            await restarting;
        });
        const next = await offer() as {version: string, isOpen: boolean};
        expect([next.isOpen, next.version === version, world.status.hasNewerFiles, world.status.crashes]).toEqual([true, false, false, 0]);
    });

    test("refuse a data folder that the next build would replace", () => {
        expect(() => worldSite(join(siteFolder, "data")).start()).toThrow("the next build or upload of");
        expect(() => worldSite(join(matchServersOf(siteFolder).scriptsFolder, "data")).start()).toThrow("choose another folder with --online-data");
        expect(children.started.length).toBe(0);
    });

    test("their games have no matches besides", async () => {
        const matches = new MatchSite({siteFolder, headers: NO_HEADERS, clock, keepTeamScore: () => undefined, startChild: children.start, hasLastingWorld: game => site.hasLastingWorld(game)});
        expect(matches.games()).toEqual([PLAIN_GAME]);
        matches.kill();
    });

    test("answer orders only with the key that lies in the data folder", async () => {
        await started();
        expect((await failureOf(askRunningSite(dataFolder, {order: WorldOrder.Status, gameOrNull: null, inSeconds: 0}))).includes("no site with a lasting world runs")).toBe(true);
        const close = openWorldControl(dataFolder, site);
        children.started[0].report({kind: "alive", residentBytes: 50_000_000, worldOrNone: HEALTH});
        const [status] = await askRunningSite(dataFolder, {order: WorldOrder.Status, gameOrNull: null, inSeconds: 0});
        expect([status.game, status.state, status.healthOrNull]).toEqual([GAME, LastingWorldState.Running, HEALTH]);
        expect(await failureOf(askRunningSite(dataFolder, {order: WorldOrder.Stop, gameOrNull: "other", inSeconds: 0}))).toBe(`there is no lasting world of "other"; there are ${GAME}`);
        const {port} = JSON.parse(await Bun.file(join(dataFolder, readdirSync(dataFolder).find(name => name.endsWith(".json"))!)).text()) as {port: number};
        expect((await fetch(`http://127.0.0.1:${port}/`, {method: "POST", body: "{}"})).status).toBe(403);
        close();
        expect(readdirSync(dataFolder)).toEqual([]);
    });
});

describe("the status of a lasting world", () => {
    const status: LastingWorldStatus = {game: GAME, state: LastingWorldState.Running, maxPlayers: 200, runningMs: 7_500_000, crashes: 0, lastProblemOrNull: null, hasNewerFiles: false, residentBytesOrNull: 104_857_600, healthOrNull: HEALTH, folder: "data"};

    test("is one line while all is well", () => {
        expect(statusLines(status)).toEqual([`${GAME}: running 2 h 5 min, 1 of 200 players, 60 ticks/s of 1.5 ms, longest 4.0 ms, saved 0.5 s ago, 100 MB`]);
        expect(problemsOf(status)).toEqual([]);
    });

    test("names what is wrong on lines of their own", () => {
        const troubled = {...status, healthOrNull: {...HEALTH, isOverloaded: true, waitingRecords: 9, saveFailureOrNull: "the disk is full"}};
        expect(statusLines(troubled).slice(1)).toEqual(["  IT IS OVERLOADED", "  IT IS NOT BEING SAVED: the disk is full (9 records wait)"]);
        expect(problemsOf({...status, state: LastingWorldState.WaitingAfterCrash, healthOrNull: null})).toEqual(["it is waitingAfterCrash"]);
    });
});
