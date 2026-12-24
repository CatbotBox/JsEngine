import {describe, expect, test} from "../../engine/testing/harness";
import type {ProjectWorker} from "../../editor/model/projectWorker";
import {projectApiUrl} from "../../editor/project/projectServerApi";
import {IN_PROCESS_ORIGIN, projectBundleWorkers, projectIdOfWorkerUrl, projectServerFetch, TERMINAL_HAS_NO_CANVAS, terminalProjectWorldHost} from "./terminalEditorHost";
import type {InProcessProjectServer} from "./terminalEditorHost";

const PROJECT_ID = "demo 2d";
const BUNDLE_PATH = "C:/projects/2d/.jsengine/build/editor.web-cells.worker.js";
const WORKER_URL = projectApiUrl(`${encodeURIComponent(PROJECT_ID)}/worker.js?v=3`);
const POSTED_BODY = JSON.stringify({path: "demo/2d"});
const HTTP_OK = 200;
const CANVAS_EXTENT_PX = 8;
const OWNER_KEY = "terminal-owner-key";

class FakeServer implements InProcessProjectServer {
    public readonly requests: Request[] = [];
    public readonly bodies: string[] = [];
    public readonly ownerKey = {value: OWNER_KEY};

    public constructor(private readonly bundles: ReadonlyMap<string, string> = new Map([[PROJECT_ID, BUNDLE_PATH]])) {
    }

    public async handle(request: Request): Promise<Response> {
        this.requests.push(request);
        this.bodies.push(await request.text());
        return new Response(`answered ${new URL(request.url).pathname}`, {status: HTTP_OK});
    }

    public bundlePathOf(id: string): string | undefined {
        return this.bundles.get(id);
    }
}

function spawnedPaths(): {readonly paths: string[], readonly spawn: (path: string) => ProjectWorker} {
    const paths: string[] = [];
    return {paths, spawn: path => {
        paths.push(path);
        return {} as ProjectWorker;
    }};
}

describe("the terminal editor's fetch", () => {
    test("hands each project API request to the in-process server with its method, headers and body, and returns its response", async () => {
        const server = new FakeServer();
        const response = await projectServerFetch(server)(projectApiUrl("open"), {method: "POST", body: POSTED_BODY, headers: {"Content-Type": "application/json"}});
        const [request] = server.requests;
        expect(request.url).toBe(`${IN_PROCESS_ORIGIN}${projectApiUrl("open")}`);
        expect(request.method).toBe("POST");
        expect(request.headers.get("content-type")).toBe("application/json");
        expect(server.bodies).toEqual([POSTED_BODY]);
        expect(response.ok).toBe(true);
        expect(await response.text()).toBe(`answered ${projectApiUrl("open")}`);
    });

    test("passes the abort signal on, so a server event stream can be closed", async () => {
        const server = new FakeServer();
        const abort = new AbortController();
        await projectServerFetch(server)(projectApiUrl("id/events"), {signal: abort.signal});
        abort.abort();
        expect(server.requests[0].signal.aborted).toBe(true);
    });
});

describe("the terminal editor's project workers", () => {
    test("the project id is the first route segment after the API prefix, decoded", () => {
        expect(projectIdOfWorkerUrl(WORKER_URL)).toBe(PROJECT_ID);
        expect(projectIdOfWorkerUrl(`${IN_PROCESS_ORIGIN}${WORKER_URL}`)).toBe(PROJECT_ID);
        expect(projectIdOfWorkerUrl("/other/worker.js")).toBe(undefined);
        expect(projectIdOfWorkerUrl(projectApiUrl(""))).toBe(undefined);
    });

    test("a worker URL from the server spawns the bundle the server built for that project", () => {
        const {paths, spawn} = spawnedPaths();
        projectBundleWorkers(new FakeServer(), spawn)(WORKER_URL);
        expect(paths).toEqual([BUNDLE_PATH]);
    });

    test("a URL for a project the server has not built, or no project URL, spawns nothing and says so", () => {
        const {paths, spawn} = spawnedPaths();
        const workers = projectBundleWorkers(new FakeServer(new Map()), spawn);
        expect(() => workers(WORKER_URL)).toThrow(`the project server has built no editor worker for ${WORKER_URL}`);
        expect(() => workers("/elsewhere.js")).toThrow("the project server has built no editor worker for /elsewhere.js");
        expect(paths).toEqual([]);
    });

    test("the terminal host routes fetches and workers to the server, refuses canvases and may share as the owner", async () => {
        const server = new FakeServer();
        const {paths, spawn} = spawnedPaths();
        const host = terminalProjectWorldHost(server, spawn);
        await host.fetch(projectApiUrl("capabilities"));
        host.spawnWorker(WORKER_URL);
        expect(server.requests.map(request => new URL(request.url).pathname)).toEqual([projectApiUrl("capabilities")]);
        expect(paths).toEqual([BUNDLE_PATH]);
        expect(() => host.createCanvas(CANVAS_EXTENT_PX, CANVAS_EXTENT_PX)).toThrow(TERMINAL_HAS_NO_CANVAS);
        expect(host.sharingRights).toEqual({kind: "owner", ownerKey: OWNER_KEY});
    });
});
