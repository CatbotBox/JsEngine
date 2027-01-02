import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";

const SOURCE = ["firstVisitIsolation.js", "coi-serviceworker.js"].map(file => readFileSync(join(__dirname, file), "utf8")).join("\n");
const SCRIPT_URL = "https://games.example/play/coi-serviceworker.js";
const WAITING_ATTRIBUTE = "data-waits-for-isolation";
const MOST_LOADS = 4;
const LONGEST_WAIT_MS = 4000;

type Run = (window: unknown, navigator: unknown, self: unknown, document: unknown, sessionStorage: unknown, location: unknown, setTimeout: unknown, console: unknown) => void;
const run = new Function("window", "navigator", "self", "document", "sessionStorage", "location", "setTimeout", "console", SOURCE) as Run;

interface Visit {
    readonly headers?: boolean;
    readonly secure?: boolean;
    readonly framed?: boolean;
    readonly workers?: "ready" | "missing" | "refused" | "never ready";
    readonly storage?: "kept" | "refused";
    readonly isolates?: boolean;
    readonly credentialless?: boolean;
    readonly reload?: "never";
}

interface Load {
    readonly isolated: boolean;
    readonly gameStarted: boolean;
    readonly hidden: boolean;
}

class Tab {
    public registrations = 0;
    public readonly printed: unknown[] = [];
    public readonly session = new Map<string, string>();
    private isInstalled = false;
    private workerCredentialless = false;

    public constructor(private readonly visit: Visit) {
    }

    public async open(): Promise<Load[]> {
        const loads: Load[] = [];
        for (;;) {
            const {load, reloads} = await this.load();
            loads.push(load);
            if (!reloads) return loads;
            if (loads.length >= MOST_LOADS) throw new Error("the page reloads in a loop");
        }
    }

    private async load(): Promise<{readonly load: Load, readonly reloads: boolean}> {
        const {headers = false, secure = true, framed = false, workers = "ready", storage = "kept", isolates = true, credentialless = true, reload} = this.visit;
        const isControlled = this.isInstalled && workers !== "missing", attributes = new Set<string>(), timers: {readonly run: () => void, readonly afterMs: number}[] = [];
        const isolated = headers || isControlled && isolates && !framed && (!this.workerCredentialless || credentialless);
        let reloads = false;
        const print = (...values: unknown[]): void => void this.printed.push(values), refuse = (): never => {
            throw new Error("storage is refused");
        };
        const sessionStorage = storage === "refused" ? {getItem: refuse, setItem: refuse, removeItem: refuse} : {
            getItem: (key: string) => this.session.get(key) ?? null,
            setItem: (key: string, value: string) => void this.session.set(key, value),
            removeItem: (key: string) => void this.session.delete(key),
        };
        const location = {reload: () => void (reloads = true)}, document = {
            currentScript: {src: SCRIPT_URL, dataset: {reload}},
            head: {append: () => undefined},
            createElement: () => ({remove: () => undefined}),
            documentElement: {setAttribute: (name: string) => attributes.add(name), removeAttribute: (name: string) => attributes.delete(name)},
        };
        const window: {top?: unknown, jsengineIsolationSettled?: Promise<void>} & Record<string, unknown> = {crossOriginIsolated: isolated, isSecureContext: secure, sessionStorage, location, document};
        window.top = framed ? {} : window;
        const serviceWorker = {
            controller: isControlled ? {postMessage: ({type, value}: {readonly type: string, readonly value: boolean}) => void (type === "coepCredentialless" && (this.workerCredentialless = value))} : null,
            register: async (url: string) => {
                expect(url).toBe(SCRIPT_URL);
                this.registrations++;
                if (workers === "refused") throw new Error("service workers are switched off");
                if (workers === "ready") this.isInstalled = true;
            },
            ready: workers === "never ready" ? new Promise(() => undefined) : Promise.resolve(),
        };
        try {
            run(window, {serviceWorker: workers === "missing" ? undefined : serviceWorker}, undefined, document, sessionStorage, location, (task: () => void, afterMs: number) => timers.push({run: task, afterMs}), {log: print, error: print});
        } catch (error) {
            if (storage !== "refused") throw error;
        }
        let gameStarted = false;
        void (window.jsengineIsolationSettled ?? Promise.resolve()).then(() => gameStarted = true);
        await settled();
        if (!gameStarted && !reloads) for (const timer of timers) {
            expect(timer.afterMs).toBe(LONGEST_WAIT_MS);
            timer.run();
        }
        await settled();
        return {load: {isolated, gameStarted, hidden: attributes.has(WAITING_ATTRIBUTE)}, reloads};
    }
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

const WAITS: Load = {isolated: false, gameStarted: false, hidden: true};
const PLAYS: Load = {isolated: true, gameStarted: true, hidden: false};
const PLAYS_ON_ONE_CORE: Load = {isolated: false, gameStarted: true, hidden: false};

describe("the first visit on a host without isolation headers", () => {
    test("waits for the worker, reloads once without starting the game, and is isolated from then on", async () => {
        const tab = new Tab({});
        expect(await tab.open()).toEqual([WAITS, PLAYS]);
        for (let visit = 0; visit < 3; visit++) expect(await tab.open()).toEqual([PLAYS]);
        expect([tab.registrations, tab.printed, tab.session.size]).toEqual([1, [], 0]);
    });

    test("in a browser that only knows the strict policy it is isolated too, and never starts a game before a reload", async () => {
        const tab = new Tab({credentialless: false});
        expect(await tab.open()).toEqual([WAITS, PLAYS]);
        expect(await tab.open()).toEqual([WAITS, PLAYS]);
    });

    for (const [name, visit, loads] of [
        ["a host that sends the headers", {headers: true}, [PLAYS]],
        ["a page without https", {secure: false}, [PLAYS_ON_ONE_CORE]],
        ["a browser without service workers", {workers: "missing"}, [PLAYS_ON_ONE_CORE]],
        ["a browser that refuses them", {workers: "refused"}, [PLAYS_ON_ONE_CORE]],
        ["a worker that never gets ready", {workers: "never ready"}, [PLAYS_ON_ONE_CORE]],
        ["a page in a frame, which can't be isolated by itself", {framed: true}, [PLAYS_ON_ONE_CORE]],
        ["a browser that keeps nothing for the tab", {storage: "refused"}, [PLAYS_ON_ONE_CORE]],
    ] as const satisfies readonly (readonly [string, Visit, readonly Load[]])[]) {
        test(`${name}: the game starts without a reload, and nothing is printed`, async () => {
            const tab = new Tab(visit);
            for (let time = 0; time < 2; time++) expect(await tab.open()).toEqual([...loads]);
            expect(tab.printed).toEqual([]);
        });
    }

    test("a worker that can't isolate the page costs two reloads at most, and then the game runs on one core", async () => {
        const tab = new Tab({isolates: false});
        for (let visit = 0; visit < 3; visit++) {
            const loads = await tab.open();
            expect(loads.length).toBeLessThan(MOST_LOADS);
            expect([loads.at(-1), loads.slice(0, -1).some(load => load.gameStarted)]).toEqual([PLAYS_ON_ONE_CORE, false]);
        }
    });

    test("a page that runs no game registers the worker for the games below it and doesn't reload", async () => {
        const tab = new Tab({reload: "never"});
        expect(await tab.open()).toEqual([PLAYS_ON_ONE_CORE]);
        expect(tab.registrations).toBe(1);
    });
});
