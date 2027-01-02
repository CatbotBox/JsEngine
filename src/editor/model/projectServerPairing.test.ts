import {describe, expect, test} from "../../engine/testing/harness";
import {CollabRole} from "../project/collabProtocol";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import {ProjectServerAccess, SHARE_TOKENS_KEY} from "../project/projectServerAccess";
import type {ProjectServerFetch} from "../project/projectServerAccess";
import {AUTHORIZATION_HEADER, HTTP_UNAUTHORIZED} from "../project/projectServerApi";
import type {ProjectCapabilities} from "../project/projectServerApi";
import type {StreamingResponse} from "../project/serverEvents";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {EDITOR_CODE_FOR_GUEST, GUEST_CODE_FOR_EDITOR, pairAgainOrProblem, PAIRING_NEEDED, PAIRING_SERVER_AWAY, pairedConnection} from "./projectServerPairing";
import {editorKeyValueStorage} from "./recentProjects";

const ORIGIN = "http://192.168.1.20:8090";
const CODE = "ABCD-EFGH-JKMN";
const TOKEN = "fresh-token";
const STALE_TOKEN = "stale-token";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const SHARED: ProjectCapabilities = {build: false, pickFolder: false, browse: false, showInFolder: false, openExternally: false, sharedProjectOnly: true};

function response(status: number, body: unknown): HttpResponseLike & StreamingResponse {
    const text = JSON.stringify(body);
    return {ok: status === HTTP_OK, status, body: null, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer};
}

class SharingServer {
    public readonly paths: string[] = [];
    public pairingAnswer = response(HTTP_OK, {token: TOKEN});
    public capabilities = SHARED;
    public reachable = true;

    public readonly fetch = (async (url: string, init?: HttpRequestInit) => {
        if (!this.reachable) throw new TypeError("connection refused");
        this.paths.push(url);
        if (url.endsWith("/pair")) return this.pairingAnswer;
        return init?.headers?.[AUTHORIZATION_HEADER] === `Bearer ${TOKEN}` ? response(HTTP_OK, this.capabilities) : response(HTTP_UNAUTHORIZED, {error: "pair first"});
    }) as ProjectServerFetch;
}

function accessTo(server: SharingServer, storedToken?: string): {readonly access: ProjectServerAccess, readonly storage: MemoryEditorStorage} {
    const storage = new MemoryEditorStorage();
    if (storedToken !== undefined) storage.write(SHARE_TOKENS_KEY, JSON.stringify({[ORIGIN]: storedToken}));
    return {access: new ProjectServerAccess(server.fetch, ORIGIN, editorKeyValueStorage(storage)), storage};
}

describe("pairing with a shared project server", () => {
    test("a kept token connects without pairing again", async () => {
        const server = new SharingServer();
        const {access} = accessTo(server, TOKEN);
        const connection = await pairedConnection(access, CODE);
        expect([connection.kind, server.paths]).toEqual(["connected", ["/__project/capabilities"]]);
    });

    test("without a code a refused token is forgotten and the editor asks for a code", async () => {
        const server = new SharingServer();
        const {access, storage} = accessTo(server, STALE_TOKEN);
        expect(await pairedConnection(access, "  ")).toEqual({kind: "needsPairing", problem: PAIRING_NEEDED});
        expect([access.holdsToken, storage.read(SHARE_TOKENS_KEY)]).toEqual([false, "{}"]);
    });

    test("a code pairs, keeps the token and connects", async () => {
        const server = new SharingServer();
        const {access, storage} = accessTo(server);
        const connection = await pairedConnection(access, CODE);
        expect(connection.kind === "connected" && connection.client.sharedProjectOnly).toBe(true);
        expect(JSON.parse(storage.read(SHARE_TOKENS_KEY) ?? "")).toEqual({[ORIGIN]: TOKEN});
    });

    test("a refused code says why", async () => {
        const server = new SharingServer();
        server.pairingAnswer = response(HTTP_FORBIDDEN, {error: "that pairing code is wrong, already used or expired"});
        expect(await pairedConnection(accessTo(server).access, CODE)).toEqual({kind: "needsPairing", problem: "Could not pair: that pairing code is wrong, already used or expired"});
    });

    test("an open editor pairs again with a code of its own kind; the other kind is refused and forgotten", async () => {
        const server = new SharingServer();
        const {access} = accessTo(server, STALE_TOKEN);
        expect(await pairAgainOrProblem(access, CODE, CollabRole.Guest)).toBe(EDITOR_CODE_FOR_GUEST);
        expect(access.holdsToken).toBe(false);
        expect(await pairAgainOrProblem(access, CODE, CollabRole.Editor)).toBeUndefined();
        expect(access.holdsToken).toBe(true);
        access.forget();
        server.capabilities = {...SHARED, readOnlyGuest: true};
        expect(await pairAgainOrProblem(access, CODE, CollabRole.Editor)).toBe(GUEST_CODE_FOR_EDITOR);
        expect(await pairAgainOrProblem(access, CODE, CollabRole.Guest)).toBeUndefined();
        server.reachable = false;
        expect(await pairAgainOrProblem(access, CODE, CollabRole.Guest)).toBe(PAIRING_SERVER_AWAY);
    });
});
