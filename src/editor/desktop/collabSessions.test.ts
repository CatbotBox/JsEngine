import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {projectSessionRoute, streamedCollabChannel, webSocketCollabChannel, webSocketSessionUrl} from "../project/collabChannels";
import type {CollabChannel, CollabChannelOpener, CollabWebSocketConstructor} from "../project/collabChannels";
import {COLLAB_PROTOCOL_VERSION, isCollabEditorsEvent, SESSION_EDITORS_EVENT} from "../project/collabProtocol";
import type {CollabEditorsEvent, CollabServerMessage} from "../project/collabProtocol";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {projectApiUrl, SHARE_TOKEN_QUERY_PARAMETER} from "../project/projectServerApi";
import type {PairResult} from "../project/projectServerApi";
import {ServerEventStream} from "../project/serverEvents";
import type {StreamingResponse} from "../project/serverEvents";
import {createProjectServer, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {ProjectShare} from "./projectShare";
import {listenForSharedEditors} from "./projectShareListener";
import type {ShareListener} from "./projectShareListener";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const LOOPBACK = "127.0.0.1";
const LOCAL_ORIGIN = "http://localhost";
const ANY_FREE_PORT = 0;
const HTTP_NOT_FOUND = 404;
const WAIT_TIMEOUT_MS = 5_000;
const POLL_MS = 5;
const LARGE_NAME_LENGTH = 70_000;
const SCENE = "scenes/main.scene.json";
const ONE_EDITOR = 1;
const TWO_EDITORS = 2;

let folder = "";
let server: ProjectServer;
let listener: ShareListener;
let share: ProjectShare;
let projectId = "";

interface Joined {
    readonly channel: CollabChannel;
    readonly received: CollabServerMessage[];
    closedWith: string | undefined;
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WAIT_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await sleep(POLL_MS);
    }
    return true;
}

function joined(open: CollabChannelOpener, name: string): Joined {
    const received: CollabServerMessage[] = [];
    const state: Joined = {channel: undefined!, received, closedWith: undefined};
    const channel = open({received: message => received.push(message), closed: reason => state.closedWith = reason});
    channel.send({type: "join", version: COLLAB_PROTOCOL_VERSION, name});
    return Object.assign(state, {channel});
}

function memberNames(client: Joined): string {
    const members = [...client.received].reverse().find(message => message.type === "members");
    return members?.type === "members" ? members.members.map(member => member.name).join() : "";
}

function inProcessFetch(target: ProjectServer) {
    return async (url: string, init?: HttpRequestInit) => await target.handle(new Request(new URL(url, LOCAL_ORIGIN), init as RequestInit)) as HttpResponseLike & StreamingResponse;
}

function webSocketConstructor(): CollabWebSocketConstructor {
    return (globalThis as unknown as {WebSocket: CollabWebSocketConstructor}).WebSocket;
}

function base(): string {
    return `http://${LOOPBACK}:${listener.port}`;
}

async function pairedToken(): Promise<string> {
    const response = await fetch(`${base()}/__project/pair`, {method: "POST", body: JSON.stringify({code: share.pairingCode.code})});
    return (await response.json() as PairResult).token;
}

beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-collab-sessions-"));
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Together"}));
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false, allowedHostnames: ["localhost"]});
    projectId = (await server.openProject(folder)).id;
    share = new ProjectShare({server, projectId, builds: SharedBuilds.Refused, isLocalAddress: () => false});
    listener = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: async () => new Response("Not found", {status: HTTP_NOT_FOUND})});
});

afterEach(() => {
    listener.close();
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
});

describe("collaboration sessions on the project server", () => {
    test("editors without a socket join the room over a streamed session route", async () => {
        const open = streamedCollabChannel(inProcessFetch(server), projectId);
        const ana = joined(open, "Ana");
        const ben = joined(open, "Ben");
        expect(await waitUntil(() => memberNames(ana) === "Ana,Ben")).toBe(true);
        ana.channel.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: "Gate"}});
        expect(await waitUntil(() => ben.received.some(message => message.type === "op" && message.opId === 1))).toBe(true);
        ben.channel.close();
        expect(await waitUntil(() => memberNames(ana) === "Ana")).toBe(true);
        ana.channel.close();
    });

    test("a paired editor joins over a real WebSocket with its token, and large messages arrive whole", async () => {
        const url = webSocketSessionUrl(base(), projectId)!;
        const token = await pairedToken();
        const authorized = new URL(url);
        authorized.searchParams.set(SHARE_TOKEN_QUERY_PARAMETER, token);
        const ana = joined(webSocketCollabChannel(authorized.href, webSocketConstructor()), "Ana");
        const ben = joined(webSocketCollabChannel(authorized.href, webSocketConstructor()), "Ben");
        expect(await waitUntil(() => memberNames(ana) === "Ana,Ben")).toBe(true);
        const longName = "x".repeat(LARGE_NAME_LENGTH);
        ana.channel.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: longName}});
        expect(await waitUntil(() => ben.received.some(message => message.type === "op" && message.op.kind === "rename" && message.op.name === longName))).toBe(true);
        ana.channel.close();
        expect(await waitUntil(() => memberNames(ben) === "Ben")).toBe(true);
        ben.channel.close();
    });

    test("an unpaired editor's WebSocket is refused, and one for another project too", async () => {
        const refused = joined(webSocketCollabChannel(webSocketSessionUrl(base(), projectId)!, webSocketConstructor()), "Mallory");
        expect(await waitUntil(() => refused.closedWith !== undefined)).toBe(true);
        expect(refused.received.some(message => message.type === "welcome")).toBe(false);
        const other = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-collab-other-"));
        try {
            const otherId = (await server.openProject(other)).id;
            const token = await pairedToken();
            const elsewhere = new URL(webSocketSessionUrl(base(), otherId)!);
            elsewhere.searchParams.set(SHARE_TOKEN_QUERY_PARAMETER, token);
            const wandering = joined(webSocketCollabChannel(elsewhere.href, webSocketConstructor()), "Wanderer");
            expect(await waitUntil(() => wandering.closedWith !== undefined)).toBe(true);
            expect(wandering.received.length).toBe(0);
        } finally {
            fs.rmSync(other, {recursive: true, force: true});
        }
    });

    test("the session route is recognised and refuses unknown projects", () => {
        expect(server.isSessionPath(new URL(projectSessionRoute(projectId), LOCAL_ORIGIN))).toBe(true);
        expect(server.isSessionPath(new URL(`/__project/${projectId}/events`, LOCAL_ORIGIN))).toBe(false);
        const unknown = server.sessionJoin(new Request(new URL(projectSessionRoute("nope"), LOCAL_ORIGIN)));
        expect(unknown instanceof Response ? unknown.status : 0).toBe(HTTP_NOT_FOUND);
    });

    test("the project's event stream announces how many editors have it open and whether it is shared", async () => {
        const fetchInProcess = inProcessFetch(server);
        const first = new ServerEventStream(projectApiUrl(`${projectId}/events`), {fetch: fetchInProcess});
        const second = new ServerEventStream(projectApiUrl(`${projectId}/events`), {fetch: fetchInProcess});
        let latest: CollabEditorsEvent | undefined;
        try {
            first.onLatest(SESSION_EDITORS_EVENT, data => latest = isCollabEditorsEvent(data) ? data : latest);
            expect(await waitUntil(() => latest !== undefined)).toBe(true);
            expect(latest).toEqual({count: ONE_EDITOR, shared: false});
            second.onLatest(SESSION_EDITORS_EVENT, () => undefined);
            expect(await waitUntil(() => latest?.count === TWO_EDITORS)).toBe(true);
            second.close();
            expect(await waitUntil(() => latest?.count === ONE_EDITOR)).toBe(true);
            server.shareProject(projectId);
            expect(await waitUntil(() => latest?.shared === true)).toBe(true);
            const late: unknown[] = [];
            first.onLatest(SESSION_EDITORS_EVENT, data => late.push(data));
            expect(late).toEqual([{count: ONE_EDITOR, shared: true}]);
        } finally {
            first.close();
            second.close();
        }
    });
});
