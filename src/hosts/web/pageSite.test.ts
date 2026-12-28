import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import {pageSiteOf, siteOpenedWith} from "./pageSite";
import type {PageSiteScope} from "./pageSite";
import {FakeScope, INIT, nextTask, openConnection} from "./worldWorkerTestFixtures";
import {runWorldWorker} from "./worldWorker";
import {PageConnection} from "./worldWorkerPlatform";

const SCRIPT_URL = "https://games.example/prefix/marble/main.web-gpu.worker.js?v=3";
const FOLDER_URL = "https://games.example/prefix/marble/";

class AddressedScope extends FakeScope implements PageSiteScope {
    public readonly location: {readonly href: string};
    public readonly requests: (readonly [url: string, init: RequestInit | undefined])[] = [];

    public constructor(href: string) {
        super();
        this.location = {href};
    }

    public async fetch(url: string, init?: RequestInit): Promise<Response> {
        this.requests.push([url, init]);
        return new Response(url);
    }
}

function folderOf(href: string): string | undefined {
    return pageSiteOf(new AddressedScope(href))?.folderUrl;
}

async function withGlobals<T>(values: object, body: () => Promise<T>): Promise<T> {
    const previous = new Map(Object.keys(values).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
    for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, {value, configurable: true, writable: true});
    try {
        return await body();
    } finally {
        for (const [name, descriptor] of previous) {
            if (descriptor === undefined) delete (globalThis as Record<string, unknown>)[name];
            else Object.defineProperty(globalThis, name, descriptor);
        }
    }
}

describe("the site a page's worker came from", () => {
    test("is the folder of the worker's script over http and https", () => {
        expect(folderOf(SCRIPT_URL)).toBe(FOLDER_URL);
        expect(folderOf("http://localhost:8080/marble/worker.js#top")).toBe("http://localhost:8080/marble/");
        expect(folderOf("https://games.example/worker.js")).toBe("https://games.example/");
        expect(folderOf("https://user:secret@games.example/marble/worker.js")).toBe("https://games.example/marble/");
    });

    test("is missing for every other scheme and without an address", () => {
        const others = ["blob:https://games.example/0b7c", "file:///games/marble/worker.js", "app://game/marble/worker.js", "data:text/javascript,0"];
        expect(others.map(folderOf)).toEqual(others.map(() => undefined));
        expect(pageSiteOf({fetch: () => Promise.reject(new Error("not asked"))})).toBeUndefined();
    });

    test("requests go through the worker's own fetch", async () => {
        const scope = new AddressedScope(SCRIPT_URL), init: RequestInit = {method: "POST"};
        const response = await pageSiteOf(scope)!.request(FOLDER_URL, init);
        expect([await response.text(), scope.requests]).toEqual([FOLDER_URL, [[FOLDER_URL, init]]]);
    });

    test("a game's worker has it", async () => {
        const scope = new AddressedScope(SCRIPT_URL);
        const page = await withGlobals({
            location: scope.location,
            addEventListener: scope.addEventListener.bind(scope),
            postMessage: scope.postMessage.bind(scope),
        }, () => new Promise<PageConnection>(resolve => {
            runWorldWorker(resolve);
            scope.send(INIT);
        }));
        expect(page.platform.site?.folderUrl).toBe(FOLDER_URL);
        await nextTask();
    });

    test("carries the match the page was opened with, when it was", async () => {
        const site = pageSiteOf(new AddressedScope(SCRIPT_URL))!, openedWith = (query: string): string | undefined => siteOpenedWith(site, query)?.openedMatchOrNone;
        expect(["?match=K7QX2M", "?backend=gpu&match=k7qx2m", "?match=", "?matches=K7QX2M", ""].map(openedWith)).toEqual(["K7QX2M", "k7qx2m", undefined, undefined, undefined]);
        expect([siteOpenedWith(undefined, "?match=K7QX2M"), siteOpenedWith(site, "")]).toEqual([undefined, site]);
        const scope = new AddressedScope(SCRIPT_URL), opening = PageConnection.open(scope, new MemoryFileSource(), site);
        scope.send({...INIT, query: "?match=K7QX2M"});
        const opened = (await opening).platform.site;
        expect([opened?.folderUrl, opened?.openedMatchOrNone, await (await opened!.request(FOLDER_URL)).text()]).toEqual([FOLDER_URL, "K7QX2M", FOLDER_URL]);
    });

    test("a connection opened without one, as the editor's worker does, has none", async () => {
        expect((await openConnection(new AddressedScope(SCRIPT_URL))).platform.site).toBeUndefined();
    });
});
