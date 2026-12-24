import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Net from "net";
import type * as Os from "os";
import type * as Path from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CollabRole} from "../project/collabProtocol";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, HTTP_UNAUTHORIZED} from "../project/projectServerApi";
import type {PairResult} from "../project/projectServerApi";
import {createProjectServer, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {PAIRING_CODE_LIFETIME_MS} from "./projectShare";
import type {PairingCodeRenewal} from "./projectShare";
import {LaterPairingCodes, shareAndPrint} from "./projectSharing";
import {NOTHING_SHARED, ProjectSharingControl, TakenPort} from "./projectSharingControl";
import type {RunningSharing} from "./projectSharingControl";
import type {ShareTerms} from "./shareTerms";

const fs = require("fs") as typeof Fs;
const net = require("net") as typeof Net;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const STARTED_AT_MS = 1_000;
const RESTARTS = 5;
const SITE_TEXT = "the editor's page";
const GAME = "Game";
const OTHER_GAME = "Other Game";

let root = "";
let folder = "";
let otherFolder = "";
let nowMs = STARTED_AT_MS;
let server: ProjectServer;
let control: ProjectSharingControl;

function projectNamed(name: string): string {
    const created = path.join(root, name);
    fs.mkdirSync(created);
    fs.writeFileSync(path.join(created, PROJECT_MANIFEST_FILE), JSON.stringify({name}));
    return created;
}

function controlOn(port: number): ProjectSharingControl {
    const terms: ShareTerms = {host: LOOPBACK, port, builds: SharedBuilds.Refused};
    return new ProjectSharingControl({server, terms, respondToSite: async () => new Response(SITE_TEXT), nowMs: () => nowMs});
}

function shareFolder(projectFolder: string = folder, takenPort: TakenPort = TakenPort.Refuses): Promise<RunningSharing> {
    return control.start({projectFolder, takenPort});
}

async function connects(port: number): Promise<boolean> {
    return await new Promise(resolve => {
        const socket = net.connect(port, LOOPBACK, () => {
            socket.destroy();
            resolve(true);
        });
        socket.on("error", () => resolve(false));
    });
}

async function freePort(): Promise<number> {
    const {listener, port} = await listeningServer();
    await new Promise<void>(closed => listener.close(() => closed()));
    return port;
}

async function listeningServer(): Promise<{readonly listener: Net.Server; readonly port: number}> {
    const listener = net.createServer();
    await new Promise<void>(listening => listener.listen(ANY_FREE_PORT, LOOPBACK, () => listening()));
    return {listener, port: (listener.address() as Net.AddressInfo).port};
}

async function pair(running: RunningSharing, role: CollabRole): Promise<Response> {
    return await fetch(`${running.baseUrls[0]}/__project/pair`, {method: "POST", body: JSON.stringify({code: control.currentCodes()[role].code})});
}

async function filesStatus(running: RunningSharing, token: string): Promise<number> {
    const response = await fetch(`${running.baseUrls[0]}/__project/${running.projectId}/files`, {headers: {[AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${token}`}});
    await response.text();
    return response.status;
}

async function failureOf(work: () => Promise<unknown>): Promise<string> {
    try {
        await work();
        return "";
    } catch (error) {
        return (error as Error).message;
    }
}

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-sharing-control-"));
    folder = projectNamed(GAME);
    otherFolder = projectNamed(OTHER_GAME);
    nowMs = STARTED_AT_MS;
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false});
    control = controlOn(ANY_FREE_PORT);
});

afterEach(async () => {
    await control.stop();
    server.close();
    fs.rmSync(root, {recursive: true, force: true});
});

describe("starting and stopping the sharing of a project", () => {
    test("nothing listens before the start nor after the stop", async () => {
        const port = await freePort();
        control = controlOn(port);
        expect([control.runningOrNone, await connects(port)]).toEqual([undefined, false]);
        const running = await shareFolder();
        expect(await connects(port)).toBe(true);
        expect(control.runningOrNone).toEqual(running);
        expect({name: running.projectName, startedAtMs: running.startedAtMs, port: running.port, urls: running.baseUrls}).toEqual({name: GAME, startedAtMs: STARTED_AT_MS, port, urls: [`http://${LOOPBACK}:${port}`]});
        await control.stop();
        expect([control.runningOrNone, await connects(port)]).toEqual([undefined, false]);
    });

    test("whoever was in has no access after the stop, nor when the same project is shared again", async () => {
        control = controlOn(await freePort());
        const running = await shareFolder();
        const {token} = await (await pair(running, CollabRole.Editor)).json() as PairResult;
        expect(await filesStatus(running, token)).toBe(HTTP_OK);
        const formerCode = control.currentCodes().guest.code;
        await control.stop();
        expect(await failureOf(() => filesStatus(running, token))).not.toBe("");
        const again = await shareFolder();
        expect(again.baseUrls).toEqual(running.baseUrls);
        expect(await filesStatus(again, token)).toBe(HTTP_UNAUTHORIZED);
        const former = await fetch(`${again.baseUrls[0]}/__project/pair`, {method: "POST", body: JSON.stringify({code: formerCode})});
        expect(former.status).toBe(HTTP_FORBIDDEN);
    });

    test("one project can be shared on the same port again and again", async () => {
        control = controlOn(await freePort());
        for (let round = 0; round < RESTARTS; round++) {
            expect((await shareFolder()).port).toBe(control.terms.port);
            await control.stop();
        }
    });

    test("two starts at once open one share, and a stop waits for the start before it", async () => {
        const [first, second] = await Promise.all([shareFolder(), shareFolder()]);
        expect(second).toBe(first);
        await control.stop();
        const started = shareFolder(), stopped = control.stop();
        const {port} = await started;
        await stopped;
        expect([control.runningOrNone, await connects(port)]).toEqual([undefined, false]);
    });

    test("another project cannot be shared until the sharing of the first is stopped", async () => {
        const running = await shareFolder();
        expect(await failureOf(() => shareFolder(otherFolder))).toBe(`"${GAME}" is shared already, and only one project can be shared at a time; stop sharing it first`);
        expect(control.runningOrNone).toEqual(running);
        await control.stop();
        expect((await shareFolder(otherFolder)).projectName).toBe(OTHER_GAME);
    });

    test("a taken port fails the start, or gives way to a free one when that is asked for", async () => {
        const {listener, port} = await listeningServer();
        control = controlOn(port);
        try {
            expect(await failureOf(() => shareFolder())).not.toBe("");
            expect(control.runningOrNone).toBeUndefined();
            const running = await shareFolder(folder, TakenPort.UsesAnother);
            expect(running.port).not.toBe(port);
            expect(await (await fetch(running.baseUrls[0])).text()).toBe(SITE_TEXT);
        } finally {
            listener.close();
        }
    });

    test("a folder that is no project is not shared", async () => {
        expect(await failureOf(() => shareFolder(path.join(root, "missing")))).not.toBe("");
        expect(control.runningOrNone).toBeUndefined();
    });
});

describe("the codes of a shared project", () => {
    test("there are none while nothing is shared", async () => {
        expect(() => control.currentCodes()).toThrow(NOTHING_SHARED);
        expect(() => control.replaceCodes()).toThrow(NOTHING_SHARED);
    });

    test("expired codes are replaced when they are read, and both when the owner asks", async () => {
        const renewals: [PairingCodeRenewal, CollabRole][] = [];
        await control.start({projectFolder: folder, takenPort: TakenPort.Refuses, onPairingCode: (_issued, renewal, role) => renewals.push([renewal, role])});
        const first = control.currentCodes();
        expect(control.currentCodes()).toEqual(first);
        nowMs += PAIRING_CODE_LIFETIME_MS;
        const second = control.currentCodes();
        expect([second.editor.code === first.editor.code, second.guest.code === first.guest.code]).toEqual([false, false]);
        expect(second.editor.expiresAtMs).toBe(nowMs + PAIRING_CODE_LIFETIME_MS);
        control.replaceCodes();
        const third = control.currentCodes();
        expect([third.editor.code === second.editor.code, third.guest.code === second.guest.code]).toEqual([false, false]);
        expect(renewals).toEqual([["expired", CollabRole.Editor], ["expired", CollabRole.Guest], ["replaced", CollabRole.Editor], ["replaced", CollabRole.Guest]]);
    });

    test("replacing the codes keeps whoever is in", async () => {
        const running = await shareFolder();
        const {token} = await (await pair(running, CollabRole.Guest)).json() as PairResult;
        control.replaceCodes();
        expect(await filesStatus(running, token)).toBe(HTTP_OK);
    });

    test("--share prints the codes that the control holds, and each later one", async () => {
        const printed: string[] = [];
        await shareAndPrint(control, folder, {print: line => printed.push(line), laterCodes: LaterPairingCodes.Printed});
        const shownCode = (code: string): string => code.replace(/(.{4})(.{4})(.{4})/, "$1-$2-$3");
        const {editor, guest} = control.currentCodes();
        expect(printed[0]).toBe(`Sharing ${GAME} with editors on other machines:`);
        expect([printed.some(line => line.includes(shownCode(editor.code))), printed.some(line => line.includes(shownCode(guest.code)))]).toEqual([true, true]);
        await pair(control.runningOrNone!, CollabRole.Guest);
        expect(printed.slice(-2)).toEqual([`the last guest code was used; new guest code: ${shownCode(control.currentCodes().guest.code)} (one use, for 10 minutes)`, `paired a read-only guest at ${LOOPBACK}`]);
    });
});
