import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {WebSocketClientTransport} from "../../engine/network";
import type {WebSocketConstructor} from "../../engine/network";
import {hasFeature} from "../../engine/platform";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {createProjectServer} from "../../editor/desktop";
import type {ProjectServer} from "../../editor/desktop";
import {SessionTestMember, waitUntil} from "../../editor/desktop/sessionTestMember";
import type {HttpRequestInit, HttpResponseLike} from "../../editor/project/httpFetch";
import type {StreamingResponse} from "../../editor/project/serverEvents";
import {projectSessionRoute, webSocketSessionUrl} from "../../editor/project/sessionRoutes";
import {StreamedSessionTransport} from "../../editor/project/streamedSessionTransport";
import {servingProjectSessions} from "./projectSessionServing";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_FORBIDDEN = 403;
const LARGEST_MESSAGE_BYTES = 65_536;
const MESSAGE_TOO_BIG_CODE = 1009;
const FOREIGN_ORIGIN = "http://elsewhere.example";
const SCENE = "scenes/main.scene.json";
const UPGRADE_HEADERS = {Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ=="};

let folder: string;
let projectServer: ProjectServer;
let served: Bun.Server;
let projectId: string;

function base(): string {
    return `http://${LOOPBACK}:${served.port}`;
}

if (hasFeature("bun")) describe("project sessions on bun's own server", () => {
    beforeEach(async () => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-session-serving-"));
        writeFileSync(join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Together"}));
        projectServer = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false, allowedHostnames: [LOOPBACK]});
        projectId = (await projectServer.openProject(folder)).id;
        served = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, ...servingProjectSessions(projectServer, async request => await projectServer.handle(request))});
    });

    afterEach(() => {
        void served.stop(true);
        projectServer.close();
        rmSync(folder, {recursive: true, force: true});
    });

    test("an editor over a WebSocket and one over the streamed session share a room, and each hears the other's edits", async () => {
        const local = async (url: string, init?: HttpRequestInit) => await fetch(new URL(url, base()), init as RequestInit) as HttpResponseLike & StreamingResponse;
        const ana = new SessionTestMember(new WebSocketClientTransport(WebSocket as unknown as WebSocketConstructor), webSocketSessionUrl(base(), projectId)!, "Ana");
        expect(await ana.sees("Ana")).toBe(true);
        const ben = new SessionTestMember(new StreamedSessionTransport(local), projectSessionRoute(projectId), "Ben");
        expect(await ben.sees("Ana,Ben")).toBe(true);
        ana.room.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 1, name: "Gate"}});
        ben.room.send({type: "op", opId: 1, path: SCENE, op: {kind: "rename", target: 2, name: "Lamp"}});
        for (const {news} of [ana, ben]) expect(await waitUntil(() => news.filter(({type}) => type === "op").length === 2)).toBe(true);
        ben.leave();
        expect(await ana.sees("Ana")).toBe(true);
        ana.leave();
    });

    test("without a project server, a socket takes messages up to 64 KiB", async () => {
        const plain = servingProjectSessions(undefined, async () => new Response("the site")), received: number[] = [];
        const site: Bun.Server = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, websocket: plain.websocket, fetch: (request, server) => plain.accept(request, server, () => ({opened: () => undefined, received: ({length}) => received.push(length), closed: () => undefined}))});
        const socket = new WebSocket(`ws://${LOOPBACK}:${site.port}`), closed = new Promise<CloseEvent>(done => socket.onclose = done);
        socket.onopen = () => [LARGEST_MESSAGE_BYTES, LARGEST_MESSAGE_BYTES + 1].forEach(length => socket.send(new Uint8Array(length)));
        expect([(await closed).code, received]).toEqual([MESSAGE_TOO_BIG_CODE, [LARGEST_MESSAGE_BYTES]]);
        void site.stop(true);
    });

    test("a page of another origin gets no socket", async () => {
        const response = await fetch(`${base()}${projectSessionRoute(projectId)}`, {headers: {...UPGRADE_HEADERS, Origin: FOREIGN_ORIGIN}});
        expect(response.status).toBe(HTTP_FORBIDDEN);
    });
});
