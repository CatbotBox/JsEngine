import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Https from "https";
import type * as Net from "net";
import type * as Os from "os";
import type * as Path from "path";
import type {NetworkInterfaceInfo} from "os";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CollabRole} from "../project/collabProtocol";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, HTTP_UNAUTHORIZED} from "../project/projectServerApi";
import type {PairResult} from "../project/projectServerApi";
import {certificateFingerprint} from "./certificateFingerprints";
import {createProjectServer, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import {MAX_PAIRING_BODY_BYTES, ProjectShare} from "./projectShare";
import {distSiteResponder, HTTPS_SCHEME, listenForSharedEditors} from "./projectShareListener";
import type {ShareListener} from "./projectShareListener";
import {LaterPairingCodes, pairedLine, renewedCodeLine, shareBannerLines} from "./projectSharing";
import {HTTP_PAYLOAD_TOO_LARGE, HTTP_REQUEST_TIMEOUT} from "./requestBodies";
import {shareBaseUrls} from "./shareAddresses";
import {shareTlsCredentialsOf} from "./shareTerms";

const fs = require("fs") as typeof Fs;
const https = require("https") as typeof Https;
const net = require("net") as typeof Net;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const TLS_FIXTURES = path.join(__dirname, "..", "..", "..", "tests", "support", "tls");
const TLS_FILES = {certificatePath: path.join(TLS_FIXTURES, "shareTest.cert.pem"), privateKeyPath: path.join(TLS_FIXTURES, "shareTest.key.pem")};
const TLS_FINGERPRINT = "EE:61:B5:B5:C4:15:1A:C6:74:7E:48:64:82:85:85:6B:A0:89:DB:98:A1:1C:12:C2:3C:7C:11:A6:C0:44:A5:70";
const UTF8 = "utf8";

interface FetchedText {
    readonly status: number;
    readonly text: string;
}

function httpsText(url: string, ca: string, headers: Readonly<Record<string, string>> = {}): Promise<FetchedText> {
    return new Promise((resolve, reject) => {
        const request = https.get(url, {ca, headers}, response => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("end", () => resolve({status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString(UTF8)}));
        });
        request.on("error", reject);
    });
}

interface HeldRequest {
    readonly statuses: readonly string[];
    readonly closed: boolean;
}

function heldRequest(port: number, route: string, bodyStart: string, heldUntilMs: number): Promise<HeldRequest> {
    return new Promise((resolve, reject) => {
        let received = "";
        const socket = net.connect(port, LOOPBACK, () => {
            socket.write(`POST /__project/${route} HTTP/1.1\r\nHost: ${LOOPBACK}\r\nContent-Length: ${ANNOUNCED_BODY_BYTES}\r\n\r\n${bodyStart}`);
        });
        const finish = (closed: boolean): void => {
            clearTimeout(patience);
            socket.destroy();
            resolve({statuses: received.match(STATUS_LINES) ?? [], closed});
        };
        const patience = setTimeout(() => finish(false), heldUntilMs);
        socket.on("data", chunk => received += chunk.toString(UTF8));
        socket.on("close", () => finish(true));
        socket.on("error", reject);
    });
}

const ANNOUNCED_BODY_BYTES = 64 * 1024 * 1024;
const STATUS_LINES = /^HTTP\/1\.1 \d+/gm;
const SHORT_TIME_LIMIT_MS = 100;
const HELD_REQUEST_PATIENCE_MS = 3_000;
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const SHARED_PORT = 8090;
const SCENE_TEXT = "{\"entities\": []}\n";
const EDITOR_SITE = "app";
const EDITOR_PAGE = `${EDITOR_SITE}/?backend=gpu`;
const EDITOR_PAGE_TEXT = "<!doctype html><title>editor</title>";
const EVENT_TIMEOUT_MS = 5_000;
const CODE = {code: "ABCDEFGHJKMN", expiresAtMs: 0};
const GUEST_CODE = {code: "PQRSTUVWXYZ2", expiresAtMs: 0};
const NO_RENEWALS = LaterPairingCodes.InNetworkPanel;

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
    fs.mkdirSync(path.join(dist, EDITOR_SITE));
    fs.writeFileSync(path.join(dist, EDITOR_SITE, "index.html"), EDITOR_PAGE_TEXT);
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: false});
    projectId = (await server.openProject(folder)).id;
    share = new ProjectShare({server, projectId, builds: SharedBuilds.Refused});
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
        const page = await fetch(`${base()}/${EDITOR_PAGE}`);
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

    test("an unpaired request is refused before its body arrives, and cut off when the rest doesn't come", async () => {
        const impatient = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: distSiteResponder(dist), unreadBodyTimeLimitMs: SHORT_TIME_LIMIT_MS});
        try {
            expect(await heldRequest(impatient.port, `${projectId}/files`, "{", HELD_REQUEST_PATIENCE_MS)).toEqual({statuses: [`HTTP/1.1 ${HTTP_UNAUTHORIZED}`], closed: true});
        } finally {
            impatient.close();
        }
    });

    test("a pairing request holds a short body and must send it in time", async () => {
        const tooLong = JSON.stringify({code: "x".repeat(MAX_PAIRING_BODY_BYTES)});
        expect((await fetch(`${base()}/__project/pair`, {method: "POST", body: tooLong})).status).toBe(HTTP_PAYLOAD_TOO_LARGE);
        const hurried = new ProjectShare({server, projectId, builds: SharedBuilds.Refused, pairingBodyTimeLimitMs: SHORT_TIME_LIMIT_MS});
        const impatient = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share: hurried, respondToSite: distSiteResponder(dist), unreadBodyTimeLimitMs: SHORT_TIME_LIMIT_MS});
        try {
            expect(await heldRequest(impatient.port, "pair", "{", HELD_REQUEST_PATIENCE_MS)).toEqual({statuses: [`HTTP/1.1 ${HTTP_REQUEST_TIMEOUT}`], closed: true});
        } finally {
            impatient.close();
        }
    });

    test("a port in use fails the listen with the reason", async () => {
        const taken = listener.port;
        let failure = "";
        await listenForSharedEditors({host: LOOPBACK, port: taken, share, respondToSite: distSiteResponder(dist)}).catch((error: Error) => failure = error.message);
        expect(failure.length > 0).toBe(true);
    });

    test("with a certificate and key the listener answers over HTTPS only to clients that trust that certificate", async () => {
        const tls = await shareTlsCredentialsOf(TLS_FILES);
        const secure = await listenForSharedEditors({host: LOOPBACK, port: ANY_FREE_PORT, share, respondToSite: distSiteResponder(dist), tlsOrNone: tls});
        try {
            const origin = `${HTTPS_SCHEME}://${LOOPBACK}:${secure.port}`;
            expect(secure.scheme).toBe(HTTPS_SCHEME);
            expect(await httpsText(`${origin}/${EDITOR_PAGE}`, tls.certificate)).toEqual({status: HTTP_OK, text: EDITOR_PAGE_TEXT});
            expect((await httpsText(`${origin}/__project/${projectId}/files`, tls.certificate)).status).toBe(HTTP_UNAUTHORIZED);
            const untrusted = await fetch(`${origin}/${EDITOR_PAGE}`).then(() => "answered", () => "refused");
            expect(untrusted).toBe("refused");
            expect(certificateFingerprint(tls.certificate)).toBe(TLS_FINGERPRINT);
        } finally {
            secure.close();
        }
    });

    test("a missing TLS file is named in the failure", async () => {
        const missing = path.join(TLS_FIXTURES, "missing.pem");
        let failure = "";
        await shareTlsCredentialsOf({...TLS_FILES, privateKeyPath: missing}).catch((error: Error) => failure = error.message);
        expect(failure.startsWith(`could not read the TLS private key ${missing}`)).toBe(true);
    });
});

describe("the share banner", () => {
    test("lists every outside IPv4 address when listening on all interfaces, and the given host otherwise", () => {
        const interfaces = {ethernet: [interfaceOf("192.168.1.20", false)], loopback: [interfaceOf("127.0.0.1", true)], wifi: [interfaceOf("10.0.0.7", false)]};
        expect(shareBaseUrls("0.0.0.0", SHARED_PORT, interfaces)).toEqual(["http://192.168.1.20:8090", "http://10.0.0.7:8090"]);
        expect(shareBaseUrls("0.0.0.0", SHARED_PORT, {})).toEqual(["http://localhost:8090"]);
        expect(shareBaseUrls("100.64.0.3", SHARED_PORT, interfaces)).toEqual(["http://100.64.0.3:8090"]);
        expect(shareBaseUrls("fd7a::3", SHARED_PORT, interfaces)).toEqual(["http://[fd7a::3]:8090"]);
        expect(shareBaseUrls("0.0.0.0", SHARED_PORT, interfaces, HTTPS_SCHEME)).toEqual(["https://192.168.1.20:8090", "https://10.0.0.7:8090"]);
    });

    test("names the URLs, the connect command, both codes, the builds and warns that traffic is unencrypted", () => {
        const lines = shareBannerLines({projectName: "Game", baseUrls: ["http://192.168.1.20:8090"], pagePathOrNone: EDITOR_PAGE, code: CODE, guestCode: GUEST_CODE, builds: SharedBuilds.Refused, laterCodes: LaterPairingCodes.Printed});
        expect(lines.slice(0, 5)).toEqual([
            "Sharing Game with editors on other machines:",
            `  web editor:    http://192.168.1.20:8090/${EDITOR_PAGE}`,
            "  other editors: jsengine edit --target window --backend gpu --connect http://192.168.1.20:8090 --code ABCD-EFGH-JKMN",
            "  pairing code:  ABCD-EFGH-JKMN (one use, for 10 minutes; a new code prints here after each use)",
            "  guest code:    PQRS-TUVW-XYZ2 (read-only: a guest follows the session, chats and plays locally but changes nothing; one use, for 10 minutes; a new code prints here after each use)",
        ]);
        expect(lines.some(line => line.startsWith("WARNING: this traffic is not encrypted"))).toBe(true);
        expect(lines.some(line => line.includes("SSH tunnel or Tailscale") && line.includes("TLS-terminating proxy"))).toBe(true);
        expect(lines.some(line => line.includes("--tls-cert <pem> --tls-key <pem>") && line.includes("mkcert"))).toBe(true);
        const terminal = shareBannerLines({projectName: "Game", baseUrls: ["http://192.168.1.20:8090"], code: CODE, guestCode: GUEST_CODE, builds: SharedBuilds.Allowed, laterCodes: NO_RENEWALS});
        expect(terminal.some(line => line.includes("web editor"))).toBe(false);
        expect(terminal.some(line => line.includes("the Network panel shows the next one"))).toBe(true);
        expect(terminal.some(line => line.includes("may build, generate and package"))).toBe(true);
    });

    test("offers the editors that can show the sharing editor's build, and every editor once they may build", () => {
        const offered = (pagePathOrNone: string | undefined, builds: SharedBuilds): string | undefined =>
            shareBannerLines({projectName: "Game", baseUrls: ["http://192.168.1.20:8090"], pagePathOrNone, code: CODE, guestCode: GUEST_CODE, builds, laterCodes: NO_RENEWALS})
                .find(line => line.includes("other editors"))?.split(" --connect")[0];
        expect([offered("app/?backend=cells", SharedBuilds.Refused), offered("app/?backend=pixels", SharedBuilds.Refused), offered("app/?backend=gpu", SharedBuilds.Allowed), offered(undefined, SharedBuilds.Refused)]).toEqual([
            "  other editors: jsengine edit --target terminal|window --backend cells",
            "  other editors: jsengine edit --target window --backend pixels",
            "  other editors: jsengine edit --target terminal|window",
            "  other editors: jsengine edit --target terminal",
        ]);
    });

    test("over TLS it prints the certificate fingerprint and puts the pin into the connect command", () => {
        const lines = shareBannerLines({projectName: "Game", baseUrls: ["https://192.168.1.20:8090"], code: CODE, guestCode: GUEST_CODE, builds: SharedBuilds.Refused, laterCodes: NO_RENEWALS, fingerprintOrNone: TLS_FINGERPRINT});
        expect(lines.includes(`  other editors: jsengine edit --target terminal --connect https://192.168.1.20:8090 --code ABCD-EFGH-JKMN --fingerprint ${TLS_FINGERPRINT}`)).toBe(true);
        expect(lines.includes(`  TLS:           HTTPS and WSS; certificate SHA-256 fingerprint ${TLS_FINGERPRINT}`)).toBe(true);
        expect(lines.some(line => line.includes("not encrypted"))).toBe(false);
    });

    test("a renewed code and a pairing say which kind of code and client", () => {
        expect(renewedCodeLine(CODE, "used")).toBe("the last pairing code was used; new pairing code: ABCD-EFGH-JKMN (one use, for 10 minutes)");
        expect(renewedCodeLine(GUEST_CODE, "expired", CollabRole.Guest)).toBe("the last guest code expired; new guest code: PQRS-TUVW-XYZ2 (one use, for 10 minutes)");
        expect([pairedLine("192.168.1.30", CollabRole.Editor), pairedLine("192.168.1.31", CollabRole.Guest)]).toEqual(["paired an editor at 192.168.1.30", "paired a read-only guest at 192.168.1.31"]);
    });
});
