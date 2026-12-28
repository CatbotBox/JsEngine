import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Os from "os";
import type * as Path from "path";
import type {NetworkInterfaceInfo} from "os";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {CollabRole} from "../project/collabProtocol";
import {HOSTED_GAME_ROUTE} from "../project/hostedGameApi";
import {AUTHORIZATION_HEADER, BEARER_SCHEME, HTTP_FORBIDDEN, HTTP_UNAUTHORIZED} from "../project/projectServerApi";
import type {PairResult, ProjectApiError} from "../project/projectServerApi";
import {isSharingState, OWNER_KEY_HEADER, PROJECT_EVENT_SHARING_CHANGED, ShareReach, SHARING_REQUEST_PROBLEM} from "../project/sharingApi";
import type {SharingRequest, SharingState} from "../project/sharingApi";
import {ownerKeyScript} from "./ownerKey";
import {ownerSiteResponder} from "./ownerSite";
import {createProjectServer, LOOPBACK_HOSTNAMES, OWNER_KEY_NEEDED, SHARED_PROJECT_ONLY, SharedBuilds} from "./projectServer";
import type {ProjectServer} from "./projectServer";
import type {SiteResponder} from "./projectShareListener";
import {ProjectSharingControl} from "./projectSharingControl";
import {shareAddresses, shareReachOf} from "./shareAddresses";

const fs = require("fs") as typeof Fs;
const os = require("os") as typeof Os;
const path = require("path") as typeof Path;

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const OWN_ORIGIN = "http://localhost:8080";
const EDITOR_PAGE_PATH = "/app/";
const PAGE_PATH = "app/?backend=gpu";
const PAGE_TEXT = "<!doctype html>\n<html>\n<head>\n    <title>Editor</title>\n</head>\n</html>\n";
const PAGE_LOAD: Readonly<Record<string, string>> = {"Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", "Sec-Fetch-Site": "none"};
const HOSTED_PORT = 7790;
const MAX_MESSAGE_BYTES = 1024;
const WRONG_KEY = "not-the-key";
const EVENTS_AFTER_START_STOP = 2;

let folder = "";
let server: ProjectServer;
let control: ProjectSharingControl;
let ownerSite: SiteResponder;
let projectId = "";

async function sitePage(request: Request): Promise<Response> {
    const found = new URL(request.url).pathname === EDITOR_PAGE_PATH || new URL(request.url).pathname === "/game/";
    return new Response(found ? PAGE_TEXT : "Not found", {status: found ? HTTP_OK : HTTP_NOT_FOUND, headers: {"Cross-Origin-Opener-Policy": "same-origin"}});
}

function withKey(key: string = server.ownerKey.value): Readonly<Record<string, string>> {
    return {[OWNER_KEY_HEADER]: key};
}

function sharingRequest(headers: Readonly<Record<string, string>>, changeOrNone?: SharingRequest | object, origin: string = OWN_ORIGIN): Request {
    const url = `${origin}/__project/sharing`;
    return changeOrNone === undefined ? new Request(url, {headers}) : new Request(url, {method: "POST", headers, body: JSON.stringify(changeOrNone)});
}

async function changed(change: SharingRequest): Promise<SharingState> {
    const response = await ownerSite(sharingRequest(withKey(), change));
    const state = await response.json() as unknown;
    if (!isSharingState(state)) throw new Error(`no sharing state: ${JSON.stringify(state)}`);
    return state;
}

async function refusal(response: Response): Promise<readonly [number, string]> {
    return [response.status, (await response.json() as ProjectApiError).error];
}

async function loaded(url: string, headers: Readonly<Record<string, string>>, method = "GET"): Promise<string> {
    return await (await ownerSite(new Request(url, {method, headers}))).text();
}

async function tokenOf(state: SharingState, role: CollabRole): Promise<string> {
    const running = state.runningOrNull!;
    const code = role === CollabRole.Guest ? running.guestCode.code : running.editorCode.code;
    const response = await fetch(new URL("/__project/pair", running.pageUrls[0]), {method: "POST", body: JSON.stringify({code})});
    return (await response.json() as PairResult).token;
}

beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "jsengine-owner-sharing-"));
    fs.writeFileSync(path.join(folder, PROJECT_MANIFEST_FILE), JSON.stringify({name: "Owned"}));
    server = createProjectServer({bun: {unavailableReason: "no bun in tests"}, browse: true, allowedHostnames: LOOPBACK_HOSTNAMES});
    control = new ProjectSharingControl({server, terms: {host: LOOPBACK, port: ANY_FREE_PORT, builds: SharedBuilds.Refused, pagePathOrNone: PAGE_PATH}, respondToSite: sitePage});
    server.offerSharing(control);
    ownerSite = ownerSiteResponder({server, respondToSite: sitePage, isEditorPage: pathname => pathname === EDITOR_PAGE_PATH});
    projectId = (await server.openProject(folder)).id;
});

afterEach(async () => {
    await control.stop();
    server.close();
    fs.rmSync(folder, {recursive: true, force: true});
});

describe("the owner's page", () => {
    test("gets the key when somebody opens its address on this computer, and is not kept in a cache", async () => {
        for (const origin of [OWN_ORIGIN, "http://127.0.0.1:8080", "http://[::1]:8080"]) {
            const page = await ownerSite(new Request(origin + EDITOR_PAGE_PATH, {headers: PAGE_LOAD}));
            expect([page.headers.get("Cache-Control"), page.headers.get("Cross-Origin-Opener-Policy")]).toEqual(["no-store", "same-origin"]);
            expect(await page.text()).toBe(PAGE_TEXT.replace("<head>", `<head>\n    <meta name="jsengine-launch-key" content="${server.ownerKey.value}">`));
        }
    });

    test("has no key for a script, a worker, a frame, a page that opened it or loaded it again, another name of this computer or another page of the site", async () => {
        const page = OWN_ORIGIN + EDITOR_PAGE_PATH;
        const askers: readonly (readonly [string, Readonly<Record<string, string>>])[] = [
            [page, {}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Dest": "iframe"}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Mode": "no-cors"}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Mode": "same-origin", "Sec-Fetch-Dest": "worker"}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Site": "same-origin"}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Site": "same-site"}],
            [page, {...PAGE_LOAD, "Sec-Fetch-Site": "cross-site"}],
            [`http://my-computer:8080${EDITOR_PAGE_PATH}`, PAGE_LOAD],
            [`${OWN_ORIGIN}/game/`, PAGE_LOAD],
        ];
        for (const [url, headers] of askers) expect([url, await loaded(url, headers)]).toEqual([url, PAGE_TEXT]);
        expect(await loaded(page, PAGE_LOAD, "POST")).toBe(PAGE_TEXT);
    });

    test("in the window gets the key from the program that opened it", () => {
        expect(ownerKeyScript(server.ownerKey).includes(server.ownerKey.value)).toBe(true);
    });
});

describe("starting and stopping the sharing from the owner's page", () => {
    test("the page starts it, reads the codes, replaces them and stops it", async () => {
        const before = await (await ownerSite(sharingRequest(withKey()))).json() as SharingState;
        expect(before).toEqual({addresses: [{host: LOOPBACK, interfaceNameOrNull: null, reach: ShareReach.ThisComputer}], buildsAllowed: false, encrypted: false, runningOrNull: null});
        const started = (await changed({action: "start", projectId})).runningOrNull!;
        expect([started.projectId, started.projectName, started.pageUrls]).toEqual([projectId, "Owned", [`http://${LOOPBACK}:${control.runningOrNone!.port}/${PAGE_PATH}`]]);
        expect(await (await fetch(started.pageUrls[0])).text()).toBe(PAGE_TEXT);
        const renewed = (await changed({action: "replaceCodes"})).runningOrNull!;
        expect([renewed.editorCode.code === started.editorCode.code, renewed.guestCode.code === started.guestCode.code]).toEqual([false, false]);
        expect((await changed({action: "stop"})).runningOrNull).toBe(null);
        expect(control.runningOrNone).toBeUndefined();
    });

    test("without the key or with a wrong one nobody starts, stops or sees anything", async () => {
        for (const headers of [{}, withKey(WRONG_KEY), withKey("")]) {
            expect(await refusal(await ownerSite(sharingRequest(headers)))).toEqual([HTTP_FORBIDDEN, OWNER_KEY_NEEDED]);
            expect(await refusal(await ownerSite(sharingRequest(headers, {action: "start", projectId})))).toEqual([HTTP_FORBIDDEN, OWNER_KEY_NEEDED]);
        }
        expect(control.runningOrNone).toBeUndefined();
        await changed({action: "start", projectId});
        expect((await ownerSite(sharingRequest({}, {action: "stop"}))).status).toBe(HTTP_FORBIDDEN);
        expect(control.runningOrNone?.projectId).toBe(projectId);
    });

    test("a page of another origin and another name of this computer are refused, the right key included", async () => {
        const start = {action: "start", projectId} as const;
        const askers = [
            sharingRequest({...withKey(), origin: "http://elsewhere.example"}, start),
            sharingRequest({...withKey(), "sec-fetch-site": "cross-site"}, start),
            sharingRequest(withKey(), start, "http://my-computer:8080"),
        ];
        for (const asker of askers) expect((await ownerSite(asker)).status).toBe(HTTP_FORBIDDEN);
        expect(control.runningOrNone).toBeUndefined();
    });

    test("on the shared port nobody gets the page's key or reaches the sharing, neither unpaired, paired nor guest", async () => {
        const state = await changed({action: "start", projectId});
        const shared = state.runningOrNull!.pageUrls[0];
        expect(await (await fetch(shared, {headers: PAGE_LOAD})).text()).toBe(PAGE_TEXT);
        const sharing = new URL("/__project/sharing", shared);
        expect((await fetch(sharing, {headers: withKey()})).status).toBe(HTTP_UNAUTHORIZED);
        for (const role of [CollabRole.Editor, CollabRole.Guest]) {
            const headers = {...withKey(), [AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${await tokenOf(control.state(), role)}`};
            for (const change of [undefined, {action: "stop"}, {action: "replaceCodes"}]) {
                const response = change === undefined ? await fetch(sharing, {headers}) : await fetch(sharing, {method: "POST", headers, body: JSON.stringify(change)});
                expect(await refusal(response)).toEqual([HTTP_FORBIDDEN, SHARED_PROJECT_ONLY]);
            }
        }
        expect(control.runningOrNone?.projectId).toBe(projectId);
    });

    test("neither a page of another origin nor a visitor of the shared port hosts a game on this computer, the right key included", async () => {
        const hosting = (site: string, headers: Readonly<Record<string, string>>): Request => new Request(new URL(`/__project/${HOSTED_GAME_ROUTE}`, site), {method: "POST", headers: {...withKey(), ...headers}, body: JSON.stringify({port: HOSTED_PORT, maxMessageBytes: MAX_MESSAGE_BYTES})});
        const elsewhere = [hosting(OWN_ORIGIN, {origin: "http://elsewhere.example"}), hosting(OWN_ORIGIN, {"sec-fetch-site": "cross-site"}), hosting("http://my-computer:8080", {})];
        for (const asker of elsewhere) expect((await ownerSite(asker)).status).toBe(HTTP_FORBIDDEN);
        const [shared] = (await changed({action: "start", projectId})).runningOrNull!.pageUrls;
        expect((await fetch(hosting(shared, {}))).status).toBe(HTTP_UNAUTHORIZED);
        for (const role of [CollabRole.Editor, CollabRole.Guest]) {
            const response = await fetch(hosting(shared, {[AUTHORIZATION_HEADER]: `${BEARER_SCHEME} ${await tokenOf(control.state(), role)}`}));
            expect(await refusal(response)).toEqual([HTTP_FORBIDDEN, SHARED_PROJECT_ONLY]);
        }
    });

    test("a request that says nothing useful is refused with what it can say, and an unknown project is not shared", async () => {
        for (const body of [{}, {action: "start"}, {action: "pause"}]) expect(await refusal(await ownerSite(sharingRequest(withKey(), body)))).toEqual([HTTP_BAD_REQUEST, SHARING_REQUEST_PROBLEM]);
        expect((await ownerSite(sharingRequest(withKey(), {action: "start", projectId: "nope"}))).status).toBe(HTTP_NOT_FOUND);
        expect(control.runningOrNone).toBeUndefined();
    });

    test("every editor of the server hears that something changed, never a code", async () => {
        const events = await ownerSite(new Request(`${OWN_ORIGIN}/__project/${projectId}/events`));
        const reader = events.body!.getReader();
        const started = await changed({action: "start", projectId});
        await changed({action: "stop"});
        let heard = "";
        while (heard.split(PROJECT_EVENT_SHARING_CHANGED).length <= EVENTS_AFTER_START_STOP) heard += new TextDecoder().decode((await reader.read()).value);
        await reader.cancel();
        const {editorCode, guestCode} = started.runningOrNull!;
        expect([editorCode.code, guestCode.code].filter(code => heard.includes(code) || heard.includes(code.replaceAll("-", "")))).toEqual([]);
    });
});

describe("the addresses a project is shared at", () => {
    const interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = {
        lo: [address("127.0.0.1", true)], wlan0: [address("192.168.1.20"), address("fe80::1"), address("2001:db8::5")], tailscale0: [address("100.64.1.5")], eth0: [address("203.0.113.7")],
    };

    function address(value: string, internal = false): NetworkInterfaceInfo {
        const base = {address: value, internal, netmask: "", mac: "00:00:00:00:00:00", cidr: null};
        return value.includes(":") ? {...base, family: "IPv6", scopeid: 0} : {...base, family: "IPv4"};
    }

    test("are listed with their network and with who can reach them", () => {
        expect(shareAddresses("0.0.0.0", interfaces)).toEqual([
            {host: "192.168.1.20", interfaceNameOrNull: "wlan0", reach: ShareReach.PrivateNetwork},
            {host: "100.64.1.5", interfaceNameOrNull: "tailscale0", reach: ShareReach.PrivateNetwork},
            {host: "203.0.113.7", interfaceNameOrNull: "eth0", reach: ShareReach.Internet},
        ]);
        expect(shareAddresses("::", interfaces).map(({host}) => host)).toEqual(["192.168.1.20", "2001:db8::5", "100.64.1.5", "203.0.113.7"]);
        expect(shareAddresses("0.0.0.0", {})).toEqual([{host: "localhost", interfaceNameOrNull: null, reach: ShareReach.ThisComputer}]);
    });

    test("private ones end where the private blocks end", () => {
        const reaches = (hosts: readonly string[]): readonly ShareReach[] => [...new Set(hosts.map(shareReachOf))];
        expect(reaches(["10.0.0.7", "172.16.0.1", "172.31.255.1", "192.168.0.1", "169.254.3.4", "100.64.0.1", "100.127.255.1", "fd7a::3", "fe80::1"])).toEqual([ShareReach.PrivateNetwork]);
        expect(reaches(["11.0.0.7", "172.15.0.1", "172.32.0.1", "192.169.0.1", "100.63.0.1", "100.128.0.1", "8.8.8.8", "2001:db8::5"])).toEqual([ShareReach.Internet]);
        expect(reaches(["127.0.0.1", "localhost", "::1"])).toEqual([ShareReach.ThisComputer]);
    });
});
