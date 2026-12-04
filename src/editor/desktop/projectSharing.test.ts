import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import type {NetworkInterfaceInfo} from "os";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, HTTP_UNAUTHORIZED} from "../project/projectServerApi";
import type {PairResult} from "../project/projectServerApi";
import {createProjectServer, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {ProjectShare} from "./projectShare";
import {distSiteResponder, listenForSharedEditors} from "./projectShareListener";
import type {ShareListener} from "./projectShareListener";
import {LaterPairingCodes, renewedCodeLine, shareBannerLines, shareBaseUrls} from "./projectSharing";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const SHARED_PORT = 8090;
const SCENE_TEXT = "{\"entities\": []}\n";
const EDITOR_PAGE_TEXT = "<!doctype html><title>editor</title>";
const EVENT_TIMEOUT_MS = 5_000;
const CODE = {code: "ABCDEFGHJKMN", expiresAtMs: 0};
const NO_RENEWALS = LaterPairingCodes.OnRestart;

let folder = "";
let dist = "";
let server: ProjectServer;
let listener: ShareListener;
let share: ProjectShare;
let projectId = "";

function interfaceOf(address: string, internal: boolean): NetworkInterfaceInfo {
    return {address, internal, family: "IPv4", netmask: "255.255.255.0", mac: "00:00:00:00:00:00", cidr: null};
}

function base(): string {
    return `http://${LOOPBACK}:${listener.port}`;
}

async function pairedToken(): Promise<string> {
    const response = await fetch(`${base()}/__project/pair`, {method: "POST", body: JSON.stringify({code: share.pairingCode.code})});
    return (await response.json() as PairResult).token;
}

async function firstEventText(response: Response): Promise<string> {
    const reader = response.body!.getReader();
    const deadline = setTimeout(() => void reader.cancel(), EVENT_TIMEOUT_MS);
    const {value} = await reader.read();
    clearTimeout(deadline);
    await reader.cancel();
    return new TextDecoder().decode(value);
}

beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-shared-listener-"));
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-shared-dist-"));
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Listened"}));
    fs.mkdirSync(path.join(folder, "scenes"));
    fs.writeFileSync(path.join(folder, "scenes", "main.scene.json"), SCENE_TEXT);
    fs.writeFileSync(path.join(dist, "editor.html"), EDITOR_PAGE_TEXT);
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false});
    projectId = (await server.openProject(folder)).id;
    share = new ProjectShare({server, projectId, builds: SharedBuilds.Refused, isLocalAddress: () => false});
    listener = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: distSiteResponder(dist)});
});

afterEach(() => {
    listener.close();
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
    fs.rmSync(dist, {recursive: true, force: true});
});

describe("the share listener", () => {
    test("serves the web editor's files to anyone and the project API only to paired clients", async () => {
        const page = await fetch(`${base()}/editor.html`);
        expect([page.status, await page.text()]).toEqual([HTTP_OK, EDITOR_PAGE_TEXT]);
        expect((await fetch(`${base()}/missing.js`)).status).toBe(HTTP_NOT_FOUND);
        expect((await fetch(`${base()}/__project/${projectId}/files`)).status).toBe(HTTP_UNAUTHORIZED);
    });

    test("a paired client reads and writes through real HTTP and hears file events on the stream", async () => {
        const token = await pairedToken();
        const headers = {[AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${token}`};
        const scene = await fetch(`${base()}/__project/${projectId}/file/scenes/main.scene.json`, {headers});
        expect([scene.status, await scene.text()]).toEqual([HTTP_OK, SCENE_TEXT]);
        const events = await fetch(`${base()}/__project/${projectId}/events?token=${encodeURIComponent(token)}`);
        expect(events.status).toBe(HTTP_OK);
        expect((await firstEventText(events)).startsWith(": connected\n\n")).toBe(true);
        const written = await fetch(`${base()}/__project/${projectId}/file/scenes/other.scene.json`, {method: "PUT", body: SCENE_TEXT, headers});
        expect(written.status).toBe(HTTP_OK);
        expect(fs.readFileSync(path.join(folder, "scenes", "other.scene.json"), "utf8")).toBe(SCENE_TEXT);
    });

    test("a port in use fails the listen with the reason", async () => {
        const taken = listener.port;
        let failure = "";
        await listenForSharedEditors({host: LOOPBACK, port: taken, share, respondToSite: distSiteResponder(dist)}).catch((error: Error) => failure = error.message);
        expect(failure.length > 0).toBe(true);
    });
});

describe("the share banner", () => {
    test("lists every outside IPv4 address when listening on all interfaces, and the given host otherwise", () => {
        const interfaces = {ethernet: [interfaceOf("192.168.1.20", false)], loopback: [interfaceOf("127.0.0.1", true)], wifi: [interfaceOf("10.0.0.7", false)]};
        expect(shareBaseUrls("0.0.0.0", SHARED_PORT, interfaces)).toEqual(["http://192.168.1.20:8090", "http://10.0.0.7:8090"]);
        expect(shareBaseUrls("0.0.0.0", SHARED_PORT, {})).toEqual(["http://localhost:8090"]);
        expect(shareBaseUrls("100.64.0.3", SHARED_PORT, interfaces)).toEqual(["http://100.64.0.3:8090"]);
        expect(shareBaseUrls("fd7a::3", SHARED_PORT, interfaces)).toEqual(["http://[fd7a::3]:8090"]);
    });

    test("names the URLs, the connect command, the code, the builds and warns that traffic is unencrypted", () => {
        const lines = shareBannerLines({projectName: "Game", baseUrls: ["http://192.168.1.20:8090"], pagePathOrNone: "editor.html", code: CODE, builds: SharedBuilds.Refused, laterCodes: LaterPairingCodes.Printed});
        expect(lines.slice(0, 4)).toEqual([
            "Sharing Game with editors on other machines:",
            "  web editor:    http://192.168.1.20:8090/editor.html",
            "  other editors: jsengine edit --target terminal|window --connect http://192.168.1.20:8090 --code ABCD-EFGH-JKMN",
            "  pairing code:  ABCD-EFGH-JKMN (one use, for 10 minutes; a new code prints here after each use)",
        ]);
        expect(lines.some(line => line.startsWith("WARNING: this traffic is not encrypted"))).toBe(true);
        expect(lines.some(line => line.includes("SSH tunnel or Tailscale") && line.includes("TLS-terminating proxy"))).toBe(true);
        const terminal = shareBannerLines({projectName: "Game", baseUrls: ["http://192.168.1.20:8090"], code: CODE, builds: SharedBuilds.Allowed, laterCodes: NO_RENEWALS});
        expect(terminal.some(line => line.includes("web editor"))).toBe(false);
        expect(terminal.some(line => line.includes("restart with --share for a new code"))).toBe(true);
        expect(terminal.some(line => line.includes("may build, generate and package"))).toBe(true);
    });

    test("a renewed code says why", () => {
        expect(renewedCodeLine(CODE, "used")).toBe("the last pairing code was used; new pairing code: ABCD-EFGH-JKMN (one use, for 10 minutes)");
    });
});
