import type {PlatformSite} from "../platform/platform";
import {describe, expect, test} from "../testing/harness";
import {SiteRequests} from "./siteRequests";

const FOLDER_URL = "https://games.example/play/swarm/";
const PATH = "__online/swarm";
const TIMEOUT_MS = 1000;
const SHORT_TIMEOUT_MS = 10;
const CONFLICT = 409;

type SiteReply = (url: string, init?: RequestInit) => Promise<Response>;

function siteAt(folderUrl: string, reply: SiteReply = () => Promise.reject(new Error("not asked"))): PlatformSite {
    return {folderUrl, request: reply};
}

function requestsTo(reply: SiteReply, timeoutMs: number = TIMEOUT_MS): SiteRequests {
    return SiteRequests.of(siteAt(FOLDER_URL, reply), timeoutMs)!;
}

describe("SiteRequests", () => {
    test("knows the game and the site's root from the page's folder", async () => {
        const asked: string[] = [], requests = requestsTo(async url => {
            asked.push(url);
            return new Response("{}");
        });
        await requests.ask(PATH);
        expect([requests.game, asked]).toEqual(["swarm", [`https://games.example/play/${PATH}`]]);
    });

    test("has none without a site or outside a game's folder", () => {
        expect([undefined, siteAt("https://games.example/")].map(site => SiteRequests.of(site, TIMEOUT_MS))).toEqual([undefined, undefined]);
    });

    test("opens sockets on the same host and port, encrypted when the page is", () => {
        const socketUrls = [FOLDER_URL, "http://localhost:8080/http/"].map(folderUrl => SiteRequests.of(siteAt(folderUrl), TIMEOUT_MS)!.socketUrl("play"));
        expect(socketUrls).toEqual(["wss://games.example/play/play", "ws://localhost:8080/play"]);
    });

    test("sends JSON and never reads a cached answer", async () => {
        const sent: (RequestInit | undefined)[] = [];
        await requestsTo(async (_url, init) => {
            sent.push(init);
            return new Response("{}");
        }).post(PATH, {mode: "coop"});
        const [{method, headers, body, cache} = {}] = sent;
        expect({method, headers, body, cache}).toEqual({method: "POST", headers: {"Content-Type": "application/json"}, body: `{"mode":"coop"}`, cache: "no-store"});
    });

    test("answers with the status and the JSON, and with none in time for a site that is silent or can't be reached", async () => {
        expect(await requestsTo(async () => new Response(`{"a":1}`, {status: CONFLICT})).ask(PATH)).toEqual({ok: false, status: CONFLICT, data: {a: 1}});
        expect((await requestsTo(async () => new Response("<html>")).ask(PATH))?.data).toBeUndefined();
        expect(await requestsTo(() => Promise.reject(new TypeError("fetch failed"))).ask(PATH)).toBeUndefined();
        expect(await requestsTo(() => new Promise(() => undefined), SHORT_TIMEOUT_MS).ask(PATH)).toBeUndefined();
    });
});
