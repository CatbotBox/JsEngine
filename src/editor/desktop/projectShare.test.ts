import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, HTTP_UNAUTHORIZED, SHARE_TOKEN_QUERY_PARAMETER} from "../project/projectServerApi";
import type {OpenProjectResult, PairResult, ProjectCapabilities} from "../project/projectServerApi";
import {COLLAB_PROTOCOL_VERSION, CollabRole, MAX_COLLAB_MESSAGE_BYTES} from "../project/collabProtocol";
import {GUEST_EDITS_REFUSED} from "../project/collabRoom";
import {EDITOR_SETTINGS_FILE} from "../project/editorSettings";
import {createProjectServer, GUEST_WRITES_REFUSED, SHARED_BUILDS_REFUSED, SHARED_OWNER_ROUTE, SHARED_PROJECT_ONLY, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {isLoopbackAddress, MAX_WRONG_CODES, normalizedPairingCode, PAIRING_CODE_ALPHABET, PAIRING_CODE_LIFETIME_MS, ProjectShare, shownPairingCode, UNPAIRED_CLIENT, WRONG_PAIRING_CODE} from "./projectShare";
import type {IssuedPairingCode, PairingCodeRenewal} from "./projectShare";
import {HTTP_PAYLOAD_TOO_LARGE} from "./requestBodies";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const LOCAL_ORIGIN = "http://localhost:8090";
const SHARED_ORIGIN = "http://192.168.1.20:8090";
const LOOPBACK_CLIENT = "127.0.0.1";
const MAPPED_LOOPBACK_CLIENT = "::ffff:127.0.0.1";
const REMOTE_CLIENT = "192.168.1.30";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_SERVICE_UNAVAILABLE = 503;
const UNAVAILABLE_REASON = "building project code needs the JsEngine source tree; start the editor from the repository";
const PAIRING_CODE_LENGTH = 12;
const SCENE_ROUTE = "file/scenes/main.scene.json";
const SCENE_TEXT = "{\"entities\": []}\n";
const EDITED_SCENE_TEXT = "{\"entities\": [\"remote\"]}\n";
const WRONG_CODE = "WRNG-CODE-2222";
const ONE_MS = 1;

interface RenewedCode {
    readonly issued: IssuedPairingCode;
    readonly renewal: PairingCodeRenewal;
    readonly role: CollabRole;
}

let folder = "";
let other = "";
let server: ProjectServer;
let share: ProjectShare;
let shared: OpenProjectResult;
let nowMs = 0;
let renewed: RenewedCode[] = [];
let paired: string[] = [];

function shareOf(builds: SharedBuilds): ProjectShare {
    return new ProjectShare({
        server,
        projectId: shared.id,
        builds,
        nowMs: () => nowMs,
        onPairingCode: (issued, renewal, role) => renewed.push({issued, renewal, role}),
        onPaired: (address, role) => paired.push(role === CollabRole.Guest ? `guest ${address}` : address),
    });
}

function remote(route: string, init: RequestInit = {}, clientAddress = REMOTE_CLIENT, origin = SHARED_ORIGIN): Promise<Response> {
    return share.handle(new Request(`${origin}/__project/${route}`, init), clientAddress);
}

function local(route: string, init: RequestInit = {}): Promise<Response> {
    return remote(route, init, LOOPBACK_CLIENT, LOCAL_ORIGIN);
}

function authorized(token: string, init: RequestInit = {}): RequestInit {
    return {...init, headers: {...init.headers as Record<string, string>, [AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${token}`}};
}

function pairRequest(code: string): RequestInit {
    return {method: "POST", body: JSON.stringify({code}), headers: {"Content-Type": "application/json"}};
}

async function pairedToken(code = share.pairingCode.code): Promise<string> {
    const response = await remote("pair", pairRequest(code));
    expect(response.status).toBe(HTTP_OK);
    return (await response.json() as PairResult).token;
}

async function errorOf(response: Response): Promise<string> {
    return (await response.json() as {error: string}).error;
}

beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-shared-"));
    other = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-unshared-"));
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Shared"}));
    fs.mkdirSync(path.join(folder, "scenes"));
    fs.writeFileSync(path.join(folder, "scenes", "main.scene.json"), SCENE_TEXT);
    nowMs = 0;
    renewed = [];
    paired = [];
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: true, allowedHostnames: ["localhost"]});
    shared = await server.openProject(folder);
    share = shareOf(SharedBuilds.Refused);
});

afterEach(() => {
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
    fs.rmSync(other, {recursive: true, force: true});
});

describe("a shared project server", () => {
    test("loopback clients on a loopback host need no token and keep every route", async () => {
        const capabilities = await (await local("capabilities")).json() as ProjectCapabilities;
        expect([capabilities.browse, capabilities.sharedProjectOnly]).toEqual([true, undefined]);
        expect((await local(`${shared.id}/${SCENE_ROUTE}`)).status).toBe(HTTP_OK);
        expect((await local("open", {method: "POST", body: JSON.stringify({path: other})})).status).toBe(HTTP_OK);
        expect((await local("browse")).status).toBe(HTTP_OK);
        expect((await remote("capabilities", {}, MAPPED_LOOPBACK_CLIENT, LOCAL_ORIGIN)).status).toBe(HTTP_OK);
    });

    test("a loopback client that names another host counts as remote", async () => {
        expect((await remote("capabilities", {}, LOOPBACK_CLIENT)).status).toBe(HTTP_UNAUTHORIZED);
    });

    test("every project route and the event stream answer 401 to an unpaired remote client", async () => {
        for (const route of ["capabilities", "shared", `${shared.id}/files`, `${shared.id}/${SCENE_ROUTE}`, `${shared.id}/events`, `${shared.id}/worker.js?v=1`, "open", "browse"]) {
            const response = await remote(route);
            expect([route, response.status]).toEqual([route, HTTP_UNAUTHORIZED]);
            expect(response.headers.get("WWW-Authenticate")).toBe(BEARER_SCHEME);
        }
        expect(await errorOf(await remote("capabilities"))).toBe(UNPAIRED_CLIENT);
        expect((await remote("capabilities", authorized("made-up"))).status).toBe(HTTP_UNAUTHORIZED);
        expect((await remote(`capabilities?${SHARE_TOKEN_QUERY_PARAMETER}=made-up`)).status).toBe(HTTP_UNAUTHORIZED);
    });

    test("pairing trades the owner's code for a token, once; the token works as a header or a query parameter", async () => {
        const first = share.pairingCode;
        expect(first.code.length).toBe(PAIRING_CODE_LENGTH);
        expect([...first.code].every(character => PAIRING_CODE_ALPHABET.includes(character))).toBe(true);
        const token = await pairedToken(shownPairingCode(first.code).toLowerCase());
        expect(paired).toEqual([REMOTE_CLIENT]);
        expect(renewed.map(entry => entry.renewal)).toEqual(["used"]);
        expect(share.pairingCode.code === first.code).toBe(false);

        const reused = await remote("pair", pairRequest(first.code));
        expect(reused.status).toBe(HTTP_FORBIDDEN);
        expect(await errorOf(reused)).toBe(WRONG_PAIRING_CODE);

        expect((await remote(`${shared.id}/files`, authorized(token))).status).toBe(HTTP_OK);
        expect((await remote(`${shared.id}/${SCENE_ROUTE}?${SHARE_TOKEN_QUERY_PARAMETER}=${encodeURIComponent(token)}`)).status).toBe(HTTP_OK);
        const events = await remote(`${shared.id}/events?${SHARE_TOKEN_QUERY_PARAMETER}=${encodeURIComponent(token)}`);
        expect(events.status).toBe(HTTP_OK);
        await events.body?.cancel();
        expect(await pairedToken() === token).toBe(false);
    });

    test("a paired remote client edits and saves a scene of the shared project", async () => {
        const token = await pairedToken();
        const saved = await remote(`${shared.id}/${SCENE_ROUTE}`, authorized(token, {method: "PUT", body: EDITED_SCENE_TEXT}));
        expect(saved.status).toBe(HTTP_OK);
        expect(fs.readFileSync(path.join(folder, "scenes", "main.scene.json"), "utf8")).toBe(EDITED_SCENE_TEXT);
    });

    test("pairing takes POST and a JSON code", async () => {
        expect((await remote("pair")).status).toBe(HTTP_METHOD_NOT_ALLOWED);
        expect((await remote("pair", {method: "POST", body: "not json"})).status).toBe(HTTP_BAD_REQUEST);
        expect((await remote("pair", {method: "POST", body: JSON.stringify({code: 7})})).status).toBe(HTTP_BAD_REQUEST);
    });

    test("a code expires after its lifetime and the owner's console gets a new one", async () => {
        const first = share.pairingCode.code;
        nowMs += PAIRING_CODE_LIFETIME_MS + ONE_MS;
        expect((await remote("pair", pairRequest(first))).status).toBe(HTTP_FORBIDDEN);
        expect(renewed.map(entry => [entry.renewal, entry.role])).toEqual([["expired", CollabRole.Editor], ["expired", CollabRole.Guest]]);
        expect(typeof await pairedToken(renewed[0].issued.code)).toBe("string");
    });

    test(`${MAX_WRONG_CODES} wrong codes in a row retire the current ones`, async () => {
        const right = share.pairingCode.code;
        const guest = share.guestPairingCode.code;
        for (let attempt = 0; attempt < MAX_WRONG_CODES; attempt++) expect((await remote("pair", pairRequest(WRONG_CODE))).status).toBe(HTTP_FORBIDDEN);
        expect(renewed.map(entry => [entry.renewal, entry.role])).toEqual([["guessed", CollabRole.Editor], ["guessed", CollabRole.Guest]]);
        expect((await remote("pair", pairRequest(right))).status).toBe(HTTP_FORBIDDEN);
        expect((await remote("pair", pairRequest(guest))).status).toBe(HTTP_FORBIDDEN);
    });

    test("a paired client is confined to the shared project, and building, generating and packaging are refused", async () => {
        const token = await pairedToken();
        const otherProject = await server.openProject(other);
        const refused: readonly (readonly [string, RequestInit])[] = [
            ["open", {method: "POST", body: JSON.stringify({path: other})}],
            ["create", {method: "POST", body: JSON.stringify({path: other, name: "Taken"})}],
            ["browse", {}],
            ["pick-folder", {method: "POST", body: "{}"}],
            [`${otherProject.id}/files`, {}],
            [`${otherProject.id}/${SCENE_ROUTE}`, {method: "PUT", body: "x"}],
            [`${shared.id}/build`, {method: "POST", body: "{}"}],
            [`${shared.id}/generate`, {method: "POST", body: "{}"}],
            [`${shared.id}/package`, {method: "POST", body: "{}"}],
            [`${shared.id}/target-report`, {method: "POST", body: JSON.stringify({target: "web"})}],
            [`${shared.id}/open-external`, {method: "POST", body: JSON.stringify({path: "scenes/main.scene.json"})}],
            [`${shared.id}/show-in-folder`, {method: "POST", body: JSON.stringify({path: ""})}],
        ];
        for (const [route, init] of refused) expect([route, (await remote(route, authorized(token, init))).status]).toEqual([route, HTTP_FORBIDDEN]);
        expect(await errorOf(await remote("open", authorized(token, {method: "POST", body: "{}"})))).toBe(SHARED_PROJECT_ONLY);
        expect(await errorOf(await remote(`${shared.id}/build`, authorized(token, {method: "POST", body: "{}"})))).toBe(SHARED_BUILDS_REFUSED);
        expect(await errorOf(await remote(`${shared.id}/open-external`, authorized(token, {method: "POST", body: "{}"})))).toBe(SHARED_OWNER_ROUTE);
        expect(fs.existsSync(path.join(other, PROJECT_MANIFEST_FILE))).toBe(false);
        expect((await remote(`${shared.id}/latest-build`, authorized(token))).status).toBe(HTTP_NOT_FOUND);
        expect((await remote(`${shared.id}/editor-settings`, authorized(token))).status).toBe(HTTP_OK);
    });

    test("a paired client learns the shared project and capabilities that say what it may do", async () => {
        const token = await pairedToken();
        const capabilities = await (await remote("capabilities", authorized(token))).json() as ProjectCapabilities;
        expect(capabilities).toEqual({build: false, buildUnavailableReason: SHARED_BUILDS_REFUSED, pickFolder: false, browse: false, showInFolder: false, sharedProjectOnly: true});
        const project = await (await remote("shared", authorized(token))).json() as OpenProjectResult;
        expect([project.id, project.path, project.validation.ok]).toEqual([shared.id, path.basename(fs.realpathSync(folder)), true]);
    });

    test("with builds allowed a paired client reaches the build routes", async () => {
        share = shareOf(SharedBuilds.Allowed);
        const token = await pairedToken();
        const build = await remote(`${shared.id}/build`, authorized(token, {method: "POST", body: "{}"}));
        expect(build.status).toBe(HTTP_OK);
        expect("errors" in (await build.json() as object)).toBe(true);
        const capabilities = await (await remote("capabilities", authorized(token))).json() as ProjectCapabilities;
        expect([capabilities.build, capabilities.buildUnavailableReason, capabilities.sharedProjectOnly]).toEqual([false, server.capabilities().buildUnavailableReason, true]);
    });

    test("a paired token from a page of another origin is still refused", async () => {
        const token = await pairedToken();
        const crossSite = await remote(`${shared.id}/files`, authorized(token, {headers: {Origin: "http://evil.example"}}));
        expect(crossSite.status).toBe(HTTP_FORBIDDEN);
    });

    test("the guest code is its own one-use code; pairing with it leaves the editor code valid", async () => {
        const editorCode = share.pairingCode.code;
        const guestCode = share.guestPairingCode.code;
        expect(guestCode === editorCode).toBe(false);
        await pairedToken(guestCode);
        expect([paired, renewed.map(entry => [entry.renewal, entry.role]), share.pairingCode.code === editorCode]).toEqual([[`guest ${REMOTE_CLIENT}`], [["used", CollabRole.Guest]], true]);
        expect((await remote("pair", pairRequest(guestCode))).status).toBe(HTTP_FORBIDDEN);
        expect(typeof await pairedToken(editorCode)).toBe("string");
    });

    test("a guest token reads the project, its settings, events and blueprint reports, and every write route answers 403", async () => {
        share = shareOf(SharedBuilds.Allowed);
        const token = await pairedToken(share.guestPairingCode.code);
        const reads: readonly string[] = [`${shared.id}/files`, `${shared.id}/${SCENE_ROUTE}`, `${shared.id}/editor-settings`, "shared"];
        for (const route of reads) expect([route, (await remote(route, authorized(token))).status]).toEqual([route, HTTP_OK]);
        const events = await remote(`${shared.id}/events`, authorized(token));
        expect(events.status).toBe(HTTP_OK);
        await events.body?.cancel();
        const writes: readonly (readonly [string, RequestInit])[] = [
            [`${shared.id}/${SCENE_ROUTE}`, {method: "PUT", body: EDITED_SCENE_TEXT}],
            [`${shared.id}/${SCENE_ROUTE}`, {method: "DELETE"}],
            [`${shared.id}/file/scenes/new.scene.json`, {method: "PUT", body: SCENE_TEXT}],
            [`${shared.id}/rename`, {method: "POST", body: JSON.stringify({from: "scenes/main.scene.json", to: "scenes/moved.scene.json"})}],
            [`${shared.id}/mkdir`, {method: "POST", body: JSON.stringify({path: "made"})}],
            [`${shared.id}/editor-settings`, {method: "PATCH", body: JSON.stringify({gameTarget: {target: "web", backend: "cells"}})}],
            [`${shared.id}/build`, {method: "POST", body: "{}"}],
            [`${shared.id}/generate`, {method: "POST", body: "{}"}],
            [`${shared.id}/package`, {method: "POST", body: "{}"}],
            [`${shared.id}/target-report`, {method: "POST", body: JSON.stringify({target: "web"})}],
        ];
        for (const [route, init] of writes) {
            const response = await remote(route, authorized(token, init));
            expect([route, init.method, response.status, await errorOf(response)]).toEqual([route, init.method, HTTP_FORBIDDEN, GUEST_WRITES_REFUSED]);
        }
        const blueprintReport = await remote(`${shared.id}/blueprint-report`, authorized(token, {method: "POST", body: JSON.stringify({path: "blueprints/mover.blueprint.json", text: "{}"})}));
        expect([blueprintReport.status, await errorOf(blueprintReport)]).toEqual([HTTP_SERVICE_UNAVAILABLE, UNAVAILABLE_REASON]);
        expect(fs.readFileSync(path.join(folder, "scenes", "main.scene.json"), "utf8")).toBe(SCENE_TEXT);
        expect([fs.existsSync(path.join(folder, "made")), fs.existsSync(path.join(folder, "scenes", "new.scene.json")), fs.existsSync(path.join(folder, EDITOR_SETTINGS_FILE))]).toEqual([false, false, false]);
        const capabilities = await (await remote("capabilities", authorized(token))).json() as ProjectCapabilities;
        expect(capabilities).toEqual({build: false, buildUnavailableReason: GUEST_WRITES_REFUSED, pickFolder: false, browse: false, showInFolder: false, sharedProjectOnly: true, readOnlyGuest: true});
    });

    test("a guest joins the room as a guest, and the room refuses an operation it posts over the streamed session", async () => {
        const token = await pairedToken(share.guestPairingCode.code);
        const join = share.sessionJoin(new Request(`${SHARED_ORIGIN}/__project/${shared.id}/session`, authorized(token)), REMOTE_CLIENT);
        expect(join instanceof Response ? join.status : join.options).toEqual({role: CollabRole.Guest});
        const stream = await remote(`${shared.id}/session`, authorized(token));
        const reader = stream.body!.getReader();
        const decoder = new TextDecoder();
        let received = "";
        const readUntil = async (text: string): Promise<void> => {
            while (!received.includes(text)) {
                const {done, value} = await reader.read();
                if (done) return;
                received += decoder.decode(value, {stream: true});
            }
        };
        await readUntil("\"key\"");
        const key = /"key":"([0-9a-f]+)"/.exec(received)?.[1] ?? "";
        const post = (message: object) => remote(`${shared.id}/session?member=${key}`, authorized(token, {method: "POST", body: JSON.stringify(message)}));
        expect((await post({type: "join", version: COLLAB_PROTOCOL_VERSION, name: "Gus"})).status).toBe(HTTP_OK);
        await readUntil("\"welcome\"");
        expect((await post({type: "op", opId: 1, path: "scenes/main.scene.json", op: {kind: "rename", target: 1, name: "Hacked"}})).status).toBe(HTTP_OK);
        await readUntil(GUEST_EDITS_REFUSED);
        expect(received.includes(GUEST_EDITS_REFUSED)).toBe(true);
        await reader.cancel();
    });

    test("a message posted over the streamed session holds at most the largest collaboration message", async () => {
        const token = await pairedToken();
        const stream = await remote(`${shared.id}/session`, authorized(token));
        const reader = stream.body!.getReader();
        const decoder = new TextDecoder();
        let received = "";
        while (!received.includes("\"key\"")) received += decoder.decode((await reader.read()).value, {stream: true});
        const key = /"key":"([0-9a-f]+)"/.exec(received)?.[1] ?? "";
        const tooLong = await remote(`${shared.id}/session?member=${key}`, authorized(token, {method: "POST", body: new Uint8Array(MAX_COLLAB_MESSAGE_BYTES + 1)}));
        expect(tooLong.status).toBe(HTTP_PAYLOAD_TOO_LARGE);
        await reader.cancel();
    });

    test("the owner's server shares nothing without a share in front of it", async () => {
        expect((await server.handle(new Request(`${LOCAL_ORIGIN}/__project/shared`))).status).toBe(HTTP_NOT_FOUND);
    });
});

describe("pairing codes and client addresses", () => {
    test("typed codes ignore case, spaces and dashes; shown codes come in groups", () => {
        expect(normalizedPairingCode(" ab2c-d3ef 4ghj ")).toBe("AB2CD3EF4GHJ");
        expect(shownPairingCode("AB2CD3EF4GHJ")).toBe("AB2C-D3EF-4GHJ");
    });

    test("loopback addresses are IPv4 127/8, ::1 and their IPv4-mapped forms", () => {
        expect(["127.0.0.1", "127.0.0.2", "::1", MAPPED_LOOPBACK_CLIENT].map(isLoopbackAddress)).toEqual([true, true, true, true]);
        expect(["192.168.1.30", "10.0.0.1", "::ffff:192.168.1.30", "fe80::1", ""].map(isLoopbackAddress)).toEqual([false, false, false, false, false]);
    });
});
