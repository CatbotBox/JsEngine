import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {WebSocketClientTransport} from "../../engine/network";
import type {WebSocketConstructor} from "../../engine/network";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CollabRole} from "../project/collabProtocol";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {HttpProjectFileSystem} from "../project/httpProjectFileSystem";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, projectApiUrl, SHARE_TOKEN_QUERY_PARAMETER} from "../project/projectServerApi";
import type {PairResult} from "../project/projectServerApi";
import {ServerEventStream} from "../project/serverEvents";
import type {StreamingResponse} from "../project/serverEvents";
import {projectSessionRoute, webSocketSessionUrl} from "../project/sessionRoutes";
import {PROJECT_EVENT_SHARING_ENDED, SHARING_ENDED} from "../project/sharingApi";
import {StreamedSessionTransport} from "../project/streamedSessionTransport";
import {createProjectServer, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {ProjectShare} from "./projectShare";
import {CLOSE_GRACE_MS, listenForSharedEditors} from "./projectShareListener";
import {ProjectSharingControl, TakenPort} from "./projectSharingControl";
import type {RunningSharing} from "./projectSharingControl";
import {SessionTestMember, waitUntil} from "./sessionTestMember";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const LOOPBACK = "127.0.0.1";
const LOCAL_ORIGIN = "http://localhost";
const ANY_FREE_PORT = 0;
const NOTES = "notes.txt";
const FIRST_TEXT = "first";
const SHORT_GRACE_MS = 100;
const NEVER_ENDING = new Uint8Array([1]);

type Fetch = (url: string, init?: HttpRequestInit) => Promise<HttpResponseLike & StreamingResponse>;

interface Visitor {
    readonly fetch: Fetch;
    readonly token: string;
}

let folder = "";
let server: ProjectServer;
let control: ProjectSharingControl;
let running: RunningSharing;

const ownFetch: Fetch = async (url, init) => await server.handle(new Request(new URL(url, LOCAL_ORIGIN), init as RequestInit)) as HttpResponseLike & StreamingResponse;

async function visitor(role: CollabRole): Promise<Visitor> {
    const base = running.baseUrls[0], code = control.currentCodes()[role].code;
    const {token} = await (await fetch(`${base}/__project/pair`, {method: "POST", body: JSON.stringify({code})})).json() as PairResult;
    const authorized: Fetch = async (url, init) => await fetch(new URL(url, base), {...init, headers: {...init?.headers, [AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${token}`}} as RequestInit) as HttpResponseLike & StreamingResponse;
    return {fetch: authorized, token};
}

function overWebSocket(name: string, {token}: Visitor): SessionTestMember {
    const url = new URL(webSocketSessionUrl(running.baseUrls[0], running.projectId)!);
    url.searchParams.set(SHARE_TOKEN_QUERY_PARAMETER, token);
    return new SessionTestMember(new WebSocketClientTransport(WebSocket as unknown as WebSocketConstructor), url.href, name);
}

function streamed(name: string, through: Fetch): SessionTestMember {
    return new SessionTestMember(new StreamedSessionTransport(through), projectSessionRoute(running.projectId), name);
}

function eventsThrough(through: Fetch): ServerEventStream {
    return new ServerEventStream(projectApiUrl(`${running.projectId}/events`), {fetch: through});
}

function filesThrough(through: Fetch, events: ServerEventStream): HttpProjectFileSystem {
    return new HttpProjectFileSystem({projectId: running.projectId, rootLabel: "shared", fetch: through, events});
}

async function problemOf(work: Promise<unknown>): Promise<string | undefined> {
    return await work.then(() => undefined, (error: Error) => error.message);
}

beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-sharing-ends-"));
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Together"}));
    fs.writeFileSync(path.join(folder, NOTES), FIRST_TEXT);
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false});
    control = new ProjectSharingControl({server, terms: {host: LOOPBACK, port: ANY_FREE_PORT, builds: SharedBuilds.Refused}, respondToSite: async () => new Response("the page")});
    running = await control.start({projectFolder: folder, takenPort: TakenPort.Refuses});
});

afterEach(async () => {
    await control.stop();
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
});

describe("when the owner stops sharing", () => {
    test("everybody who joined hears why over both kinds of connection, and the owner's own editor stays in the session", async () => {
        const vic = await visitor(CollabRole.Editor), gus = await visitor(CollabRole.Guest);
        const owner = streamed("Olga", ownFetch), first = overWebSocket("Vic", vic);
        expect(await waitUntil(() => first.room.joined)).toBe(true);
        const second = streamed("Gus", gus.fetch);
        expect(await waitUntil(() => owner.room.members.length === 3 && first.room.joined && second.room.joined)).toBe(true);
        expect(control.state().runningOrNull?.visitors).toEqual([{name: "Vic", role: CollabRole.Editor, unsavedFiles: []}, {name: "Gus", role: CollabRole.Guest, unsavedFiles: []}]);
        await control.stop();
        expect(await waitUntil(() => first.refusals.length > 0 && second.refusals.length > 0)).toBe(true);
        expect([first.refusals, second.refusals, owner.refusals]).toEqual([[SHARING_ENDED], [SHARING_ENDED], []]);
        expect(await owner.sees("Olga")).toBe(true);
        owner.leave();
    });

    test("their editors hear it on the project's events too and can no longer read or save a file; the owner's still can", async () => {
        const vic = await visitor(CollabRole.Editor), theirEvents = eventsThrough(vic.fetch), ownEvents = eventsThrough(ownFetch);
        const theirFiles = filesThrough(vic.fetch, theirEvents), ownFiles = filesThrough(ownFetch, ownEvents), heard: string[] = [];
        let attempts = 0;
        theirEvents.on(PROJECT_EVENT_SHARING_ENDED, () => {
            heard.push("Vic");
            theirEvents.stopRetrying();
        });
        ownEvents.on(PROJECT_EVENT_SHARING_ENDED, () => heard.push("Olga"));
        theirEvents.onConnection(() => void attempts++);
        expect(await waitUntil(() => attempts > 0)).toBe(true);
        await theirFiles.write(NOTES, "from Vic");
        await control.stop();
        expect(await waitUntil(() => heard.length > 0)).toBe(true);
        expect([await problemOf(theirFiles.write(NOTES, "too late")) === undefined, await problemOf(theirFiles.readText(NOTES)) === undefined]).toEqual([false, false]);
        expect([heard, fs.readFileSync(path.join(folder, NOTES), "utf8"), attempts]).toEqual([["Vic"], "from Vic", 1]);
        await ownFiles.write(NOTES, "from Olga");
        expect(fs.readFileSync(path.join(folder, NOTES), "utf8")).toBe("from Olga");
        theirEvents.close();
        ownEvents.close();
    });

    test("somebody whose download never ends holds the stop up only for a moment", async () => {
        const share = new ProjectShare({server, projectId: running.projectId, builds: SharedBuilds.Refused});
        const endless = new ReadableStream<Uint8Array>({start: controller => controller.enqueue(NEVER_ENDING)});
        const slow = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: async () => new Response(endless), closeGraceMs: SHORT_GRACE_MS});
        const reader = (await fetch(`http://${LOOPBACK}:${slow.port}`)).body!.getReader();
        expect((await reader.read()).value).toEqual(NEVER_ENDING);
        const startedAtMs = performance.now();
        await slow.close();
        const tookMs = performance.now() - startedAtMs;
        expect(tookMs >= SHORT_GRACE_MS / 2 && tookMs < CLOSE_GRACE_MS).toBe(true);
        expect(await reader.read().then(({done}) => done, () => true)).toBe(true);
    });
});
