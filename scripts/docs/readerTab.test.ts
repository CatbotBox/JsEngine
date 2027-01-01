import {readFileSync} from "fs";
import {join} from "path";
import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {Key} from "../../src/engine/input";
import {readerLookOf} from "../../docs/scripts/look/readerLook";
import {ReaderAction, ReaderButton} from "../../docs/scripts/shell/components";
import {tabMessageOf} from "../../docs/scripts/navigation/tabChannel";
import {DOCS_FOLDER} from "./docsFiles";
import {readDocsContent} from "./docsPages";
import {stopExampleWorlds} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import type {ReaderRun} from "./testing/readerRun";

afterEach(stopExampleWorlds);

const PAGE_SCRIPT = /<script>([\s\S]*?)<\/script>/;
const SITE = "https://docs.example";
const START = `${SITE}/play/`;
const TICKS_TO_ANSWER = 12;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const MOVES_LESS = true;
const AT_PAGE_END = 0;
const IN_MENU = 1;
const WIDE = {columns: 160};
const {pages: [firstPage, secondPage]} = readDocsContent();
const IDEAS_PAGE = "ideas/entities-components-systems";

interface HistoryItem {
    readonly state: unknown;
    readonly href: string;
}

class FakeChannel {
    public static readonly open: FakeChannel[] = [];
    public onmessage: ((event: {data: unknown}) => void) | null = null;

    public constructor(public readonly name: string) {
        FakeChannel.open.push(this);
    }

    public postMessage(message: unknown): void {
        const data: unknown = structuredClone(message);
        for (const other of FakeChannel.open) if (other !== this && other.name === this.name) other.onmessage?.({data});
    }
}

class FakeTab {
    public readonly items: HistoryItem[];
    public index = 0;
    public readonly opened: string[] = [];
    public readonly assigned: string[] = [];
    public readonly stored = new Map<string, string>();
    public readonly document = {title: "", documentElement: {dataset: {} as Record<string, string>}};
    private _popped: ((event: {state: unknown}) => void) | undefined;

    public constructor(href: string, private readonly movesLess = false) {
        this.items = [{state: null, href}];
    }

    public get url(): URL {
        return new URL(this.items[this.index].href);
    }

    public go(steps: number): void {
        this.index += steps;
        this._popped?.({state: this.items[this.index].state});
    }

    public runPageScript(): void {
        const tab = this;
        const location = {
            get search() { return tab.url.search; }, get pathname() { return tab.url.pathname; }, get href() { return tab.url.href; }, origin: SITE,
            assign: (href: string) => void tab.assigned.push(href),
        };
        const history = {
            get state() { return tab.items[tab.index].state; },
            replaceState: (state: unknown, _: string, href: string) => void (tab.items[tab.index] = {state, href: new URL(href, tab.url).href}),
            pushState: (state: unknown, _: string, href: string) => void tab.items.splice(++tab.index, tab.items.length, {state, href: new URL(href, tab.items[tab.index - 1].href).href}),
            go: (steps: number) => tab.go(steps),
        };
        const window = {
            addEventListener: (_: string, listener: (event: {state: unknown}) => void) => void (tab._popped = listener),
            matchMedia: (query: string) => ({matches: query === REDUCED_MOTION && tab.movesLess}),
            open: (href: string) => {
                tab.opened.push(href);
                return {opener: window};
            },
        };
        const localStorage = {getItem: (key: string) => tab.stored.get(key) ?? null, setItem: (key: string, value: string) => void tab.stored.set(key, value)};
        const script = PAGE_SCRIPT.exec(readFileSync(join(DOCS_FOLDER, "web", "index.html"), "utf8"))![1];
        new Function("window", "document", "location", "history", "localStorage", "BroadcastChannel", script)(window, this.document, location, history, localStorage, FakeChannel);
    }
}

async function readerIn(tab: FakeTab): Promise<ReaderRun> {
    const original = globalThis.BroadcastChannel;
    globalThis.BroadcastChannel = FakeChannel as unknown as typeof BroadcastChannel;
    try {
        tab.runPageScript();
        const run = await runReader("cells", {...WIDE, query: tab.url.search});
        run.run.runTicks(TICKS_TO_ANSWER);
        return run;
    } finally {
        globalThis.BroadcastChannel = original;
    }
}

function open(run: ReaderRun, address: string, heading = ""): void {
    run.reader.open({address, heading});
    run.run.runTicks(TICKS_TO_ANSWER);
}

describe("the reader in a browser tab", () => {
    test("starts at once and leaves a clean address", async () => {
        const tab = new FakeTab(`${START}?page=${secondPage.address}&backend=cells`);
        const run = await readerIn(tab);
        expect(run.address).toBe(secondPage.address);
        expect(tab.items.length).toBe(1);
        expect(tab.url.search).toBe(`?page=${secondPage.address}&backend=cells`);
        expect(tab.document.title).toBe(`${secondPage.title} - JsEngine documentation`);
    });

    test("the browser's back and forward buttons turn the pages", async () => {
        const tab = new FakeTab(START), run = await readerIn(tab);
        open(run, IDEAS_PAGE, "the-order-of-systems");
        expect(tab.url.search).toBe(`?page=${IDEAS_PAGE}&heading=the-order-of-systems`);
        expect(tab.items.length).toBe(2);
        tab.go(-1);
        run.run.runTicks(TICKS_TO_ANSWER);
        expect(run.address).toBe(firstPage.address);
        tab.go(1);
        run.run.runTicks(TICKS_TO_ANSWER);
        expect(run.address).toBe(secondPage.address);
        expect(tab.items.length).toBe(2);
        run.press(Key.Left, {alt: true});
        expect(run.address).toBe(firstPage.address);
        expect(tab.index).toBe(0);
    });

    test("after a reload the back button still leads to the page before", async () => {
        const tab = new FakeTab(START);
        open(await readerIn(tab), secondPage.address);
        FakeChannel.open.length = 0;
        const run = await readerIn(tab);
        expect(run.address).toBe(secondPage.address);
        tab.go(-1);
        run.run.runTicks(TICKS_TO_ANSWER);
        expect(run.address).toBe(firstPage.address);
    });

    test("web links open a new tab, the plain page opens in this one, other schemes do nothing", async () => {
        const tab = new FakeTab(START), run = await readerIn(tab);
        run.reader.leaveTo("https://bun.sh");
        run.reader.leaveTo("../start/first-game.html");
        run.reader.leaveTo("javascript:alert(1)");
        expect(tab.opened).toEqual(["https://bun.sh/"]);
        expect(tab.assigned).toEqual([`${SITE}/start/first-game.html`]);
        expect(run.reader.notice).toBe("");
    });

    test("the plain page opens at the heading that is being read, from the menu and from the end of the page", async () => {
        const tab = new FakeTab(START), run = await readerIn(tab);
        const plainPageButtons = () => run.shownWith(ReaderButton).filter(entity => run.component(entity, ReaderButton).action === ReaderAction.OpenPlainPage);
        expect(plainPageButtons().length).toBe(2);
        run.click(plainPageButtons()[IN_MENU]);
        open(run, IDEAS_PAGE, "the-order-of-systems");
        run.click(plainPageButtons()[IN_MENU]);
        run.press(Key.End);
        run.click(plainPageButtons()[AT_PAGE_END]);
        expect(tab.assigned.slice(0, 2)).toEqual([`${SITE}/${firstPage.address}.html`, `${SITE}/${IDEAS_PAGE}.html#the-order-of-systems`]);
        expect(tab.assigned[2].startsWith(`${SITE}/${IDEAS_PAGE}.html#`)).toBe(true);
    });

    test("without a browser page there is no plain page to open", async () => {
        const run = await runReader("cells", WIDE);
        expect(run.shownWith(ReaderButton).some(entity => run.component(entity, ReaderButton).action === ReaderAction.OpenPlainPage)).toBe(false);
    });

    test("the wish for less motion reaches the reader", async () => {
        const still = await readerIn(new FakeTab(START, MOVES_LESS)), moving = await readerIn(new FakeTab(START));
        expect([readerLookOf(still.world).movesLess, readerLookOf(moving.world).movesLess]).toEqual([true, false]);
    });

    test("the colours are remembered with the plain website's", async () => {
        const tab = new FakeTab(START), run = await readerIn(tab);
        run.press(Key.T);
        expect(tab.stored.get("jsengine-docs-theme")).toBe("light");
    });

    test("a hidden menu stays hidden after a reload, until it is shown again", async () => {
        const tab = new FakeTab(START), run = await readerIn(tab);
        run.press(Key.M);
        FakeChannel.open.length = 0;
        const next = await readerIn(tab);
        expect(tab.url.search).toBe(`?page=${firstPage.address}`);
        expect(next.shown.layout.sideMenu).toBe("hidden");
        next.press(Key.M);
        FakeChannel.open.length = 0;
        expect((await readerIn(tab)).shown.layout.sideMenu).toBe("shown");
    });

    test("two tabs do not steer each other", async () => {
        const one = new FakeTab(START), other = new FakeTab(START);
        const run = await readerIn(one);
        await readerIn(other);
        open(run, secondPage.address);
        expect(one.items.length).toBe(2);
        expect(other.items.length).toBe(1);
    });

    test("messages that are not the page's are left out", () => {
        for (const data of [undefined, "visit", {kind: "visit", index: -1, address: "a", heading: ""}, {kind: "visit", index: 0}, {kind: "other", index: 1}]) expect(tabMessageOf(data)).toBeUndefined();
    });
});
