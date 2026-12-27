import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {HTTP_FORBIDDEN, HTTP_NOT_FOUND} from "../project/projectServerApi";
import type {OpenProjectResult, ProjectApiError} from "../project/projectServerApi";
import {HOSTED_GAME_QUERY_PARAMETER, HOSTED_GAME_ROUTE} from "../project/hostedGameApi";
import {OWNER_KEY_HEADER} from "../project/sharingApi";
import {OwnerKey} from "./ownerKey";
import {createProjectServer, LOOPBACK_HOSTNAMES, OWNER_KEY_NEEDED} from "./projectServer";
import type {ProjectServer, ProjectServerOptions} from "./projectServer";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const ORIGIN = "http://localhost:8080";
const HTTP_OK = 200;
const SCRIPT_FILE = "scripts/game.ts";
const NO_HEADERS = {};
const SCRIPT_HEADERS: Readonly<Record<string, string>> = {"Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty", "Sec-Fetch-Site": "same-origin", Origin: ORIGIN};
const HOSTED_PORT = 7790;
const HOSTED_GAME = {port: HOSTED_PORT, maxMessageBytes: 1024};
const REFUSED = [HTTP_FORBIDDEN, {error: OWNER_KEY_NEEDED}];

type Headers = Readonly<Record<string, string>>;

let root = "";
let owned = "";
let other = "";
let server: ProjectServer;
let done: string[] = [];

function projectFolder(name: string): string {
    const folder = path.join(root, name);
    fs.mkdirSync(path.join(folder, "scripts"), {recursive: true});
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name}));
    fs.writeFileSync(path.join(folder, SCRIPT_FILE), "");
    return folder;
}

function serverWith(options: Partial<ProjectServerOptions> = {}): ProjectServer {
    const does = (what: string) => async (file: string): Promise<void> => void done.push(`${what} ${path.basename(file)}`);
    return createProjectServer({
        repoRoot: root, bun: {path: "bun"}, browse: true, allowedHostnames: LOOPBACK_HOSTNAMES, openExternally: does("opened"), showInFolder: does("showed"),
        pickFolder: async () => {
            done.push("asked for a folder");
            return other;
        },
        runToolchain: async (_repoRoot, _bunPath, args) => {
            done.push(args[0]);
            return {exitCode: 0, stdout: "", stderr: ""};
        },
        ...options,
    });
}

function asked(route: string, headers: Headers, body?: unknown, target: ProjectServer = server): Promise<Response> {
    const init = body === undefined ? {headers} : {method: "POST", headers, body: JSON.stringify(body)};
    return target.handle(new Request(`${ORIGIN}/__project/${route}`, init));
}

function withKey(target: ProjectServer = server): Headers {
    return {...SCRIPT_HEADERS, [OWNER_KEY_HEADER]: target.ownerKey.value};
}

async function answerOf(response: Response): Promise<readonly [number, unknown]> {
    return [response.status, await response.json() as unknown];
}

async function opened(folder: string, headers: Headers, target: ProjectServer = server): Promise<OpenProjectResult> {
    const [status, body] = await answerOf(await asked("open", headers, {path: folder}, target));
    if (status !== HTTP_OK) throw new Error((body as ProjectApiError).error);
    return body as OpenProjectResult;
}

beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-owner-guard-")));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({workspaces: []}));
    owned = projectFolder("owned");
    other = projectFolder("other");
    done = [];
    server = serverWith();
});

afterEach(() => {
    server.close();
    fs.rmSync(root, {recursive: true, force: true});
});

describe("a request without the owner's key", () => {
    test("gets one and the same refusal from every route that reaches beyond its project, whatever it names, and nothing happens", async () => {
        const {id} = await opened(owned, withKey());
        const missing = path.join(root, "missing");
        const attempts: readonly (readonly [string, unknown])[] = [
            ["browse", undefined], [`browse?path=${encodeURIComponent(other)}`, undefined], [`browse?path=${encodeURIComponent(missing)}`, undefined],
            ["open", {path: other}], ["open", {path: missing}], ["open", {path: owned}], ["open", {}], ["open", "no object"],
            ["create", {path: missing, name: "Made"}], ["create", {}], ["pick-folder", {}], ["sharing", undefined], ["sharing", {action: "start", projectId: id}],
            [HOSTED_GAME_ROUTE, HOSTED_GAME], [HOSTED_GAME_ROUTE, {}], [`${HOSTED_GAME_ROUTE}?${HOSTED_GAME_QUERY_PARAMETER}=unknown`, {}],
            [`${id}/open-external`, {path: SCRIPT_FILE}], [`${id}/open-external`, {path: "missing.ts"}], [`${id}/show-in-folder`, {path: ""}], ["unknown/open-external", {path: SCRIPT_FILE}],
        ];
        const keyless: readonly Headers[] = [NO_HEADERS, SCRIPT_HEADERS, {...SCRIPT_HEADERS, [OWNER_KEY_HEADER]: ""}, {...SCRIPT_HEADERS, [OWNER_KEY_HEADER]: new OwnerKey().value}];
        for (const headers of keyless) {
            for (const [route, body] of attempts) expect([route, body, await answerOf(await asked(route, headers, body))]).toEqual([route, body, REFUSED]);
        }
        expect([done, fs.existsSync(missing)]).toEqual([[], false]);
    });

    test("still reads, writes and lists the files of a project whose id it has, as the project's own code does", async () => {
        const {id} = await opened(owned, withKey());
        const file = `${ORIGIN}/__project/${id}/file/${SCRIPT_FILE}`;
        expect((await server.handle(new Request(file, {method: "PUT", headers: SCRIPT_HEADERS, body: "changed"}))).status).toBe(HTTP_OK);
        expect([await (await server.handle(new Request(file, {headers: SCRIPT_HEADERS}))).text(), (await asked(`${id}/files`, SCRIPT_HEADERS)).status]).toEqual(["changed", HTTP_OK]);
        expect((await asked("capabilities", SCRIPT_HEADERS)).status).toBe(HTTP_OK);
    });

    test("with it all of them do what they are for", async () => {
        const {id} = await opened(owned, withKey());
        for (const [route, body] of [["browse", undefined], ["pick-folder", {}], [`${id}/open-external`, {path: SCRIPT_FILE}], [`${id}/show-in-folder`, {path: SCRIPT_FILE}]] as const) {
            expect([route, (await asked(route, withKey(), body)).status]).toEqual([route, HTTP_OK]);
        }
        expect(done).toEqual(["asked for a folder", "opened game.ts", "showed game.ts"]);
    });
});

describe("the id of a project", () => {
    test("cannot be worked out from its folder, and is the same for a server that is started again with the same key", async () => {
        const first = await opened(owned, withKey()), restarted = serverWith({ownerKey: new OwnerKey(server.ownerKey.value)}), elsewhere = serverWith();
        try {
            expect((await asked(`${first.id}/files`, SCRIPT_HEADERS, undefined, restarted)).status).toBe(HTTP_NOT_FOUND);
            expect((await opened(owned, withKey(), restarted)).id).toBe(first.id);
            expect((await opened(owned, withKey(elsewhere), elsewhere)).id === first.id).toBe(false);
        } finally {
            restarted.close();
            elsewhere.close();
        }
    });
});

describe("the project named for an editor inside Play", () => {
    beforeEach(() => {
        fs.symlinkSync(owned, path.join(root, "linked"), "junction");
        server.close();
        server = serverWith({nestedProjectOrNone: "linked"});
    });

    test("opens without the key under every name that leads to it, and nothing else does", async () => {
        const {id} = await opened(owned, withKey());
        for (const name of ["owned", "linked", owned, `${owned}${path.sep}`, path.join(root, "other", "..", "owned")]) expect([name, (await opened(name, SCRIPT_HEADERS)).id]).toEqual([name, id]);
        for (const name of [other, root, path.join(owned, "scripts"), path.join(root, "missing"), "", undefined]) expect([name, await answerOf(await asked("open", SCRIPT_HEADERS, {path: name}))]).toEqual([name, REFUSED]);
    });

    test("is the folder the owner named, also when the link leads elsewhere later", async () => {
        fs.unlinkSync(path.join(root, "linked"));
        fs.symlinkSync(other, path.join(root, "linked"), "junction");
        expect(await answerOf(await asked("open", SCRIPT_HEADERS, {path: "linked"}))).toEqual(REFUSED);
        expect((await opened("owned", SCRIPT_HEADERS)).path).toBe(owned);
    });

    test("opens the way to no other route", async () => {
        for (const [route, body] of [["browse", undefined], [`browse?path=${encodeURIComponent(owned)}`, undefined], ["create", {path: owned, name: "Made"}], ["sharing", undefined]] as const) {
            expect([route, await answerOf(await asked(route, SCRIPT_HEADERS, body))]).toEqual([route, REFUSED]);
        }
    });
});
