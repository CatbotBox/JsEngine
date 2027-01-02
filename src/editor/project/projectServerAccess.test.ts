import {describe, expect, test} from "../../engine/testing/harness";
import type {HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {ProjectServerAccess, SHARE_TOKENS_KEY} from "./projectServerAccess";
import type {ProjectServerFetch, ShareTokenStorage} from "./projectServerAccess";
import {AUTHORIZATION_HEADER, HTTP_UNAUTHORIZED} from "./projectServerApi";
import type {ProjectCapabilities} from "./projectServerApi";
import {ProjectServerClient} from "./projectServerClient";
import type {StreamingResponse} from "./serverEvents";

const ORIGIN = "http://192.168.1.20:8090";
const OTHER_ORIGIN = "http://10.0.0.7:8090";
const TOKEN = "paired-token";
const OTHER_TOKEN = "other-token";
const HTTP_OK = 200;
const FIRST_NON_SUCCESS_STATUS = 300;
const HTTP_FORBIDDEN = 403;
const HTTP_INTERNAL_ERROR = 500;
const WORKER_URL = "/__project/abc/worker.js?v=2";
const LOCAL: ProjectCapabilities = {build: true, pickFolder: false, browse: true, showInFolder: false, openExternally: false};
const SHARED_WITHOUT_BUILDS: ProjectCapabilities = {build: false, pickFolder: false, browse: false, showInFolder: false, openExternally: false, sharedProjectOnly: true};
const SHARED_WITH_BUILDS: ProjectCapabilities = {...SHARED_WITHOUT_BUILDS, build: true};

interface SeenRequest {
    readonly url: string;
    readonly init: HttpRequestInit | undefined;
}

class MemoryStorage implements ShareTokenStorage {
    public readonly values = new Map<string, string>();

    public getItem(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    public setItem(key: string, value: string): void {
        this.values.set(key, value);
    }
}

function response(status: number, body: unknown): HttpResponseLike & StreamingResponse {
    const text = JSON.stringify(body);
    return {ok: status >= HTTP_OK && status < FIRST_NON_SUCCESS_STATUS, status, body: null, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer};
}

function answering(answer: (url: string, init: HttpRequestInit | undefined) => HttpResponseLike & StreamingResponse): {readonly seen: SeenRequest[], readonly fetch: ProjectServerFetch} {
    const seen: SeenRequest[] = [];
    const fetch = async (url: string, init?: HttpRequestInit) => {
        seen.push({url, init});
        return answer(url, init);
    };
    return {seen, fetch: fetch as ProjectServerFetch};
}

function authorizationOf(request: SeenRequest | undefined): string | undefined {
    return request?.init?.headers?.[AUTHORIZATION_HEADER];
}

describe("project server access", () => {
    test("without a token requests and URLs pass through unchanged", async () => {
        const {seen, fetch} = answering(() => response(HTTP_OK, {}));
        const access = new ProjectServerAccess(fetch, ORIGIN, new MemoryStorage());
        await access.fetch("/__project/capabilities", {cache: "no-store"});
        expect([seen[0].init, access.authorizedUrl(WORKER_URL), access.holdsToken]).toEqual([{cache: "no-store"}, WORKER_URL, false]);
    });

    test("pairing posts the code, keeps the token per origin and sends it as a bearer header and on worker URLs", async () => {
        const storage = new MemoryStorage();
        storage.setItem(SHARE_TOKENS_KEY, JSON.stringify({[OTHER_ORIGIN]: OTHER_TOKEN}));
        const {seen, fetch} = answering(url => response(HTTP_OK, url.endsWith("/pair") ? {token: TOKEN} : {}));
        const access = new ProjectServerAccess(fetch, ORIGIN, storage);
        await access.pair("abcd-efgh-jkmn");
        expect([seen[0].url, seen[0].init?.method, seen[0].init?.body]).toEqual(["/__project/pair", "POST", JSON.stringify({code: "abcd-efgh-jkmn"})]);
        await access.fetch("/__project/abc/files", {method: "GET", headers: {"X-Kept": "yes"}});
        expect(seen[1].init?.headers).toEqual({"X-Kept": "yes", [AUTHORIZATION_HEADER]: `Bearer ${TOKEN}`});
        expect(access.authorizedUrl(WORKER_URL)).toBe(`/__project/abc/worker.js?v=2&token=${TOKEN}`);
        expect(access.authorizedUrl(`${ORIGIN}${WORKER_URL}`)).toBe(`${ORIGIN}/__project/abc/worker.js?v=2&token=${TOKEN}`);
        expect(JSON.parse(storage.getItem(SHARE_TOKENS_KEY) ?? "")).toEqual({[OTHER_ORIGIN]: OTHER_TOKEN, [ORIGIN]: TOKEN});

        const reopened = new ProjectServerAccess(fetch, ORIGIN, storage);
        await reopened.fetch("/__project/capabilities");
        expect([reopened.holdsToken, authorizationOf(seen[2])]).toEqual([true, `Bearer ${TOKEN}`]);
        reopened.forget();
        expect(JSON.parse(storage.getItem(SHARE_TOKENS_KEY) ?? "")).toEqual({[OTHER_ORIGIN]: OTHER_TOKEN});
    });

    test("a refused code throws the server's reason and keeps no token", async () => {
        const {fetch} = answering(() => response(HTTP_FORBIDDEN, {error: "that pairing code is wrong"}));
        const storage = new MemoryStorage();
        const access = new ProjectServerAccess(fetch, ORIGIN, storage);
        let message = "";
        await access.pair("nope").catch((error: Error) => message = error.message);
        expect([message, access.holdsToken, storage.getItem(SHARE_TOKENS_KEY)]).toEqual(["that pairing code is wrong", false, null]);
    });

    test("broken stored tokens read as none", () => {
        const storage = new MemoryStorage();
        storage.setItem(SHARE_TOKENS_KEY, "not json");
        expect(new ProjectServerAccess(answering(() => response(HTTP_OK, {})).fetch, ORIGIN, storage).holdsToken).toBe(false);
        storage.setItem(SHARE_TOKENS_KEY, JSON.stringify({[ORIGIN]: 7}));
        expect(new ProjectServerAccess(answering(() => response(HTTP_OK, {})).fetch, ORIGIN, storage).holdsToken).toBe(false);
    });
});

describe("project server connection", () => {
    test("401 means pairing is needed, other failures mean no server", async () => {
        expect((await ProjectServerClient.connection(answering(() => response(HTTP_UNAUTHORIZED, {error: "pair first"})).fetch)).kind).toBe("unpaired");
        expect((await ProjectServerClient.connection(answering(() => response(HTTP_INTERNAL_ERROR, {})).fetch)).kind).toBe("absent");
        expect((await ProjectServerClient.connection(answering(() => {
            throw new Error("offline");
        }).fetch)).kind).toBe("absent");
        expect((await ProjectServerClient.connection(answering(() => response(HTTP_OK, LOCAL)).fetch)).kind).toBe("connected");
    });

    test("a shared server opens its shared project and, without builds, answers the latest build", async () => {
        const routes = async (capabilities: ProjectCapabilities): Promise<string[]> => {
            const {seen, fetch} = answering(url => response(HTTP_OK, url.endsWith("/capabilities") ? capabilities : {}));
            const client = await ProjectServerClient.connect(fetch);
            await client?.openOrShared("demo/2d");
            await client?.buildOrLatest("abc");
            return seen.slice(1).map(request => `${request.init?.method ?? "GET"} ${request.url}`);
        };
        expect(await routes(LOCAL)).toEqual(["POST /__project/open", "POST /__project/abc/build"]);
        expect(await routes(SHARED_WITHOUT_BUILDS)).toEqual(["GET /__project/shared", "GET /__project/abc/latest-build"]);
        expect(await routes(SHARED_WITH_BUILDS)).toEqual(["GET /__project/shared", "POST /__project/abc/build"]);
    });
});
