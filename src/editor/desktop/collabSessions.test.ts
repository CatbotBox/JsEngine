import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {NetworkCloseReason, WebSocketClientTransport} from "../../engine/network";
import type {NetworkClientTransport, WebSocketConstructor} from "../../engine/network";
import {clientFrame, rawClient, upgradeText} from "../../hosts/server/webSocketTestClient";
import {WebSocketOpcode} from "../../hosts/server/webSocketFrames";
import {isCollabEditorsEvent, MAX_COLLAB_MESSAGE_BYTES, SESSION_EDITORS_EVENT} from "../project/collabProtocol";
import type {CollabEditorsEvent} from "../project/collabProtocol";
import {GUEST_EDITS_REFUSED} from "../project/collabRoom";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, PROJECT_EVENT_FILES_CHANGED, projectApiUrl, SHARE_TOKEN_QUERY_PARAMETER} from "../project/projectServerApi";
import type {PairResult} from "../project/projectServerApi";
import type {ProjectFileUses} from "../project/projectFileUses";
import {projectFileVersionOf} from "../project/projectFileVersions";
import {ServerEventStream} from "../project/serverEvents";
import type {StreamingResponse} from "../project/serverEvents";
import {projectSessionRoute, webSocketSessionUrl} from "../project/sessionRoutes";
import {STREAMED_MEMBER_QUERY_PARAMETER, StreamedFrameReader} from "../project/streamedFrames";
import {StreamedSessionTransport} from "../project/streamedSessionTransport";
import {SessionTestMember, waitUntil} from "./sessionTestMember";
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
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const FOREIGN_ORIGIN = "http://elsewhere.example";
const FRAME_LENGTH_OFFSET = 2;
const LONGEST_LENGTH_MASKED = 0xFF;
const HEADER_AND_MASK_BYTES = 14;
const UNREAD_CHUNK_BYTES = 65_536;
const UNREAD_CHUNKS = 2_000;
const CHUNKS_IN_FLIGHT = 500;
const QUIET_MS = 100;
const REPEATED_WRITE_MS = 500;
const LARGE_NAME_LENGTH = 70_000;
const SCENE = "scenes/main.scene.json";
const ONE_EDITOR = 1;
const TWO_EDITORS = 2;

let folder = "";
let server: ProjectServer;
let listener: ShareListener;
let share: ProjectShare;
let projectId = "";

type Way = "WebSocket" | "streamed";

const WAYS: readonly Way[] = ["WebSocket", "streamed"];

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

function inProcessFetch(target: ProjectServer) {
    return async (url: string, init?: HttpRequestInit) => await target.handle(new Request(new URL(url, LOCAL_ORIGIN), init as RequestInit)) as HttpResponseLike & StreamingResponse;
}

function base(): string {
    return `http://${LOOPBACK}:${listener.port}`;
}

async function pairedToken(code: string = share.pairingCode.code): Promise<string> {
    const response = await fetch(`${base()}/__project/pair`, {method: "POST", body: JSON.stringify({code})});
    return (await response.json() as PairResult).token;
}

function bearer(token: string): Record<string, string> {
    return {[AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${token}`};
}

function socketPath(token: string, id: string = projectId): string {
    return `${projectSessionRoute(id)}?${SHARE_TOKEN_QUERY_PARAMETER}=${token}`;
}

function member(way: Way, name: string, token: string, id: string = projectId): SessionTestMember {
    if (way === "WebSocket") {
        const url = new URL(webSocketSessionUrl(base(), id)!);
        url.searchParams.set(SHARE_TOKEN_QUERY_PARAMETER, token);
        return new SessionTestMember(new WebSocketClientTransport(WebSocket as unknown as WebSocketConstructor), url.href, name);
    }
    const authorized = async (url: string, init?: HttpRequestInit) => await fetch(new URL(url, base()), {...init, headers: {...init?.headers, ...bearer(token)}} as RequestInit) as HttpResponseLike & StreamingResponse;
    return new SessionTestMember(new StreamedSessionTransport(authorized), projectSessionRoute(id), name);
}

async function memberKey(response: Response): Promise<string> {
    const {value} = await response.body!.getReader().read();
    return new TextDecoder().decode(new StreamedFrameReader(MAX_COLLAB_MESSAGE_BYTES).push(value!)[0]);
}

beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-collab-sessions-"));
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Together"}));
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false, allowedHostnames: ["localhost"]});
    projectId = (await server.openProject(folder)).id;
    share = new ProjectShare({server, projectId, builds: SharedBuilds.Refused});
    listener = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: async () => new Response("Not found", {status: HTTP_NOT_FOUND})});
});

afterEach(() => {
    listener.close();
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
});

describe("collaboration sessions on the project server", () => {
    test("an editor of the owner's own server joins over the streamed session, without a socket or a token", async () => {
        const transport: NetworkClientTransport = new StreamedSessionTransport(inProcessFetch(server));
        const ana = new SessionTestMember(transport, projectSessionRoute(projectId), "Ana"), ben = new SessionTestMember(transport, projectSessionRoute(projectId), "Ben");
        expect(await ana.sees("Ana,Ben")).toBe(true);
        ana.room.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: "Gate"}});
        expect(await waitUntil(() => ben.news.some(news => news.type === "op" && news.opId === 1))).toBe(true);
        ben.leave();
        expect(await ana.sees("Ana")).toBe(true);
        ana.leave();
    });

    test("the search for the uses of a file says who has unsaved edits in the files it found", async () => {
        const ART = "art/hero.png", TUNING = "data/tuning.asset.json";
        for (const [name, text] of Object.entries({[ART]: "", [SCENE]: `{"picture": "${ART}"}`, [TUNING]: `{"skin": "${ART}"}`})) {
            fs.mkdirSync(path.dirname(path.join(folder, name)), {recursive: true});
            fs.writeFileSync(path.join(folder, name), text);
        }
        const ana = new SessionTestMember(new StreamedSessionTransport(inProcessFetch(server)), projectSessionRoute(projectId), "Ana");
        expect(await ana.sees("Ana")).toBe(true);
        ana.room.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: "Gate"}});
        ana.room.setPresence({activeScene: SCENE, selection: [], unsavedFiles: [TUNING, "data/free.asset.json"]});
        expect(await waitUntil(() => ana.room.members[0].presence.unsavedFiles.length > 0)).toBe(true);
        const answer = await inProcessFetch(server)(projectApiUrl(`${projectId}/file-uses`), {method: "POST", body: JSON.stringify({paths: [ART]})});
        const editorOrNone = {id: ana.room.members[0].id, name: "Ana"};
        expect((JSON.parse(await answer.text()) as ProjectFileUses).unsavedEdits).toEqual([{path: TUNING, editorOrNone}, {path: SCENE, editorOrNone}]);
        ana.leave();
    });

    test("a scene file put back to an earlier version outside the editor is not taken for an old copy", async () => {
        const absolute = path.join(folder, SCENE), first = await projectFileVersionOf("first"), second = await projectFileVersionOf("second");
        fs.mkdirSync(path.dirname(absolute), {recursive: true});
        const events = new ServerEventStream(projectApiUrl(`${projectId}/events`), {fetch: inProcessFetch(server)});
        const ana = new SessionTestMember(new StreamedSessionTransport(inProcessFetch(server)), projectSessionRoute(projectId), "Ana");
        expect(await ana.sees("Ana")).toBe(true);
        const answers = () => ana.news.flatMap(news => news.type === "replay" || news.type === "replayStale" ? [`${news.type} ${news.version}`] : []);
        const open = (version: string) => ana.room.send({type: "opened", path: SCENE, version, afterSeq: 0});
        for (const version of [first, second, first]) open(version);
        expect(await waitUntil(() => answers().length === 3)).toBe(true);
        expect(answers()).toEqual([`replay ${first}`, `replay ${second}`, `replayStale ${first}`]);
        events.on(PROJECT_EVENT_FILES_CHANGED, () => open(first));
        const writing = setInterval(() => fs.writeFileSync(absolute, "first"), REPEATED_WRITE_MS);
        try {
            expect(await waitUntil(() => answers().length > 3)).toBe(true);
            expect(answers()[3]).toBe(`replay ${first}`);
        } finally {
            clearInterval(writing);
            events.close();
            ana.leave();
        }
    });

    test("paired editors and guests join over a WebSocket and over the streamed session; large messages arrive whole", async () => {
        const token = await pairedToken(), guestToken = await pairedToken(share.guestPairingCode.code);
        const longName = "x".repeat(LARGE_NAME_LENGTH);
        for (const way of WAYS) {
            const ana = member(way, "Ana", token);
            expect(await ana.sees("Ana")).toBe(true);
            const gus = member(way, "Gus", guestToken);
            expect(await ana.sees("Ana,Gus")).toBe(true);
            expect(ana.room.members.map(({role}) => role)).toEqual(["editor", "guest"]);
            ana.room.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: longName}});
            expect(await waitUntil(() => gus.news.some(news => news.type === "op" && news.op.kind === "rename" && news.op.name === longName))).toBe(true);
            gus.leave();
            expect(await ana.sees("Ana")).toBe(true);
            ana.leave();
        }
    });

    test("a guest's edit ends its session over either way, and reaches nobody", async () => {
        const token = await pairedToken(), guestToken = await pairedToken(share.guestPairingCode.code);
        for (const way of WAYS) {
            const ana = member(way, "Ana", token);
            expect([way, await ana.sees("Ana")]).toEqual([way, true]);
            const gus = member(way, "Gus", guestToken);
            expect([way, await gus.sees("Ana,Gus"), await ana.sees("Ana,Gus")]).toEqual([way, true, true]);
            gus.room.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: "Hacked"}});
            expect([way, await ana.sees("Ana"), await waitUntil(() => gus.ended), gus.refusals, ana.news]).toEqual([way, true, true, [GUEST_EDITS_REFUSED], []]);
            ana.leave();
        }
    });

    test("without a token, or with one for another project, nobody joins over either way", async () => {
        const other = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-collab-other-"));
        try {
            const otherId = (await server.openProject(other)).id;
            const token = await pairedToken();
            for (const way of WAYS) {
                for (const refused of [member(way, "Mallory", "guessed"), member(way, "Wanderer", token, otherId)]) {
                    expect(await waitUntil(() => refused.ended)).toBe(true);
                    expect([way, refused.room.joined, refused.closes]).toEqual([way, false, [NetworkCloseReason.Refused]]);
                }
            }
        } finally {
            fs.rmSync(other, {recursive: true, force: true});
        }
    });

    test("a page of another origin gets into no session, even with a token", async () => {
        const token = await pairedToken();
        const statusOfUpgrade = async (headers: Record<string, string>, route: string = socketPath(token)): Promise<string> => {
            const client = rawClient(listener.port, upgradeText({Host: new URL(base()).host, ...headers}, route));
            await waitUntil(() => client.text().includes("\r\n"));
            client.socket.destroy();
            return client.text().split(" ")[1];
        };
        expect([
            await statusOfUpgrade({Origin: base()}),
            await statusOfUpgrade({Origin: FOREIGN_ORIGIN}),
            await statusOfUpgrade({"Sec-Fetch-Site": "cross-site"}),
            await statusOfUpgrade({Origin: base()}, projectSessionRoute(projectId)),
        ]).toEqual(["101", `${HTTP_FORBIDDEN}`, `${HTTP_FORBIDDEN}`, `${HTTP_UNAUTHORIZED}`]);
        for (const [name, value] of [["origin", FOREIGN_ORIGIN], ["sec-fetch-site", "cross-site"]]) {
            const request = new Request(new URL(projectSessionRoute(projectId), base()), {headers: {...bearer(token), [name]: value}});
            expect((await share.handle(request, LOOPBACK)).status).toBe(HTTP_FORBIDDEN);
        }
    });

    test("a member's key works only in its own project and while it is connected", async () => {
        const other = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-collab-other-"));
        try {
            const otherId = (await server.openProject(other)).id;
            const gone = new AbortController();
            const session = (id: string, init: RequestInit, key?: string) => server.handle(new Request(new URL(`${projectSessionRoute(id)}${key === undefined ? "" : `?${STREAMED_MEMBER_QUERY_PARAMETER}=${key}`}`, LOCAL_ORIGIN), init));
            const key = await memberKey(await session(projectId, {signal: gone.signal}));
            const post = async (id: string, posted: string) => (await session(id, {method: "POST", body: new Uint8Array([1])}, posted)).status;
            expect([await post(otherId, key), await post(projectId, `${key}0`), await post(projectId, key)]).toEqual([HTTP_NOT_FOUND, HTTP_NOT_FOUND, HTTP_OK]);
            gone.abort();
            expect(await post(projectId, key)).toBe(HTTP_NOT_FOUND);
        } finally {
            fs.rmSync(other, {recursive: true, force: true});
        }
    });

    test("a message above 16 MiB is refused over either way, and nobody has to send all of it to find out", async () => {
        const token = await pairedToken();
        const announced = clientFrame(WebSocketOpcode.Binary, new Uint8Array(1)).slice(0, FRAME_LENGTH_OFFSET);
        const frame = new Uint8Array(HEADER_AND_MASK_BYTES);
        frame.set(announced);
        frame[1] = LONGEST_LENGTH_MASKED;
        new DataView(frame.buffer).setBigUint64(FRAME_LENGTH_OFFSET, BigInt(MAX_COLLAB_MESSAGE_BYTES + 1));
        const client = rawClient(listener.port, Buffer.concat([Buffer.from(upgradeText({Host: new URL(base()).host}, socketPath(token)), "latin1"), frame]));
        expect(await waitUntil(() => client.ended())).toBe(true);
        client.socket.destroy();
        expect(client.text().startsWith("HTTP/1.1 101")).toBe(true);
        const key = await memberKey(await fetch(new URL(projectSessionRoute(projectId), base()), {headers: bearer(token)}));
        const posted = await fetch(new URL(`${projectSessionRoute(projectId)}?${STREAMED_MEMBER_QUERY_PARAMETER}=${key}`, base()), {method: "POST", headers: bearer(token), body: new Uint8Array(MAX_COLLAB_MESSAGE_BYTES + 1)});
        expect(posted.status).toBe(HTTP_PAYLOAD_TOO_LARGE);
    });

    test("the share listener reads no further ahead than its client does", async () => {
        let pulled = 0;
        const endless = new ReadableStream<Uint8Array>({pull: controller => {
            if (++pulled > UNREAD_CHUNKS) controller.close();
            else controller.enqueue(new Uint8Array(UNREAD_CHUNK_BYTES));
        }});
        const slow = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: async () => new Response(endless)});
        const client = rawClient(slow.port, "GET / HTTP/1.1\r\nHost: localhost\r\n\r\n");
        client.socket.pause();
        let before = -1;
        while (pulled !== before || pulled === 0) {
            before = pulled;
            await sleep(QUIET_MS);
        }
        expect(pulled < CHUNKS_IN_FLIGHT).toBe(true);
        client.socket.resume();
        expect(await waitUntil(() => pulled > UNREAD_CHUNKS)).toBe(true);
        client.socket.destroy();
        slow.close();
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
