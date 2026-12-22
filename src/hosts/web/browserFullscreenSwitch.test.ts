import {describe, expect, test} from "../../engine/testing/harness";
import type {InputEvent} from "../../engine/input/inputEvent";
import {browserFullscreenSwitch} from "./browserFullscreenSwitch";
import type {FramedView, FullscreenPage, PageFrame} from "./browserFullscreenSwitch";
import {lockEscapeInFullscreen} from "./fullscreenEscapeLock";
import type {KeyboardLock} from "./fullscreenEscapeLock";
import {HostWindowPage} from "./hostWindowPage";
import {nextTask} from "./worldWorkerTestFixtures";

const AVAILABLE = true;
const UNAVAILABLE = false;
const NO_LISTENERS = 0;
const ONE_LISTENER = 1;
const TOP_LEVEL: FramedView = {frameElement: null};
const CROSS_ORIGIN: FramedView = {
    get frameElement(): PageFrame | null {
        throw new Error("Blocked a frame with origin from accessing a cross-origin frame");
    },
};

class FakePage implements FullscreenPage {
    public fullscreenElement: unknown = null;
    public refuses = false;
    public requests = 0;
    public exits = 0;
    public readonly documentElement = {requestFullscreen: (): Promise<void> => this.request()};
    private readonly listeners = new Set<() => void>();

    public constructor(public readonly fullscreenEnabled: boolean | undefined = AVAILABLE) {
    }

    public get listenerCount(): number {
        return this.listeners.size;
    }

    public addEventListener(_type: "fullscreenchange", listener: () => void): void {
        this.listeners.add(listener);
    }

    public removeEventListener(_type: "fullscreenchange", listener: () => void): void {
        this.listeners.delete(listener);
    }

    public exitFullscreen(): Promise<void> {
        this.exits++;
        this.show(null);
        return Promise.resolve();
    }

    public show(elementOrNull: unknown): void {
        this.fullscreenElement = elementOrNull;
        for (const listener of [...this.listeners]) listener();
    }

    private request(): Promise<void> {
        this.requests++;
        if (this.refuses) return Promise.reject(new TypeError("Permissions check failed"));
        this.show(this.documentElement);
        return Promise.resolve();
    }
}

class FakeKeyboard implements KeyboardLock {
    public readonly calls: string[] = [];

    public constructor(private readonly refuses: boolean = false) {
    }

    public lock(codes: readonly string[]): Promise<void> {
        this.calls.push(`lock ${codes.join()}`);
        return this.refuses ? Promise.reject(new Error("lock() must be called from a top-level browsing context")) : Promise.resolve();
    }

    public unlock(): void {
        this.calls.push("unlock");
    }
}

function framedIn(parent: FakePage): FramedView & {readonly frameElement: PageFrame} {
    return {frameElement: {ownerDocument: parent}};
}

function windowStateOf(fullscreen: boolean, fullscreenSwitchable: boolean = AVAILABLE): InputEvent {
    return {type: "windowState", fullscreen, fullscreenSwitchable, fullscreenNeedsPlayerAction: true};
}

function hostWindowPageOf(page: FakePage, view: FramedView): {readonly host: HostWindowPage, readonly events: InputEvent[]} {
    const events: InputEvent[] = [];
    const host = new HostWindowPage({enqueue: event => events.push(event)}, browserFullscreenSwitch(page, view), {setHidden: () => {}});
    return {host, events};
}

async function settled(): Promise<void> {
    await nextTask();
    await nextTask();
}

describe("browserFullscreenSwitch", () => {
    test("in its own tab it switches the whole page and reports each change once, as one that needs a player action", async () => {
        const page = new FakePage(), {host, events} = hostWindowPageOf(page, TOP_LEVEL);
        host.play({kind: "reportState"});
        await settled();
        host.play({kind: "setFullscreen", fullscreen: true});
        await settled();
        expect(page.fullscreenElement === page.documentElement).toBe(true);
        host.play({kind: "setFullscreen", fullscreen: false});
        await settled();
        expect([page.requests, page.exits]).toEqual([1, 1]);
        expect(events).toEqual([windowStateOf(false), windowStateOf(true), windowStateOf(false)]);
    });

    test("the request reaches the page before the command returns, while the player action still counts", () => {
        const page = new FakePage(), {host} = hostWindowPageOf(page, TOP_LEVEL);
        host.play({kind: "setFullscreen", fullscreen: true});
        expect(page.requests).toBe(1);
    });

    test("the browser leaving fullscreen by itself is reported", async () => {
        const page = new FakePage(), {host, events} = hostWindowPageOf(page, TOP_LEVEL);
        host.play({kind: "setFullscreen", fullscreen: true});
        await settled();
        page.show(null);
        await settled();
        expect(events).toEqual([windowStateOf(true), windowStateOf(false)]);
    });

    test("a refused request reports the real state even though it did not change", async () => {
        const page = new FakePage(), {host, events} = hostWindowPageOf(page, TOP_LEVEL);
        page.refuses = true;
        host.play({kind: "reportState"});
        await settled();
        host.play({kind: "setFullscreen", fullscreen: true});
        await settled();
        expect(events).toEqual([windowStateOf(false), windowStateOf(false)]);
    });

    test("a same-origin parent showing the frame in fullscreen counts, is noticed, and is left on request", async () => {
        const page = new FakePage(), parent = new FakePage(), view = framedIn(parent), {host, events} = hostWindowPageOf(page, view);
        host.play({kind: "reportState"});
        await settled();
        parent.show(view.frameElement);
        await settled();
        host.play({kind: "setFullscreen", fullscreen: true});
        await settled();
        expect(page.requests).toBe(0);
        host.play({kind: "setFullscreen", fullscreen: false});
        await settled();
        expect([page.exits, parent.exits]).toEqual([0, 1]);
        expect(events).toEqual([windowStateOf(false), windowStateOf(true), windowStateOf(false)]);
    });

    test("another element of the parent in fullscreen does not count and is left alone", async () => {
        const page = new FakePage(), parent = new FakePage(), fullscreen = browserFullscreenSwitch(page, framedIn(parent));
        parent.show({});
        expect(await fullscreen.current()).toBe(false);
        await fullscreen.set(false);
        expect(parent.exits).toBe(0);
    });

    test("leaving closes both the page's own fullscreen and the parent's", async () => {
        const page = new FakePage(), parent = new FakePage(), view = framedIn(parent), fullscreen = browserFullscreenSwitch(page, view);
        await fullscreen.set(true);
        parent.show(view.frameElement);
        await fullscreen.set(false);
        expect([page.exits, parent.exits, await fullscreen.current()]).toEqual([1, 1, false]);
    });

    test("a cross-origin parent, whether it throws or answers null, leaves the page to its own document", async () => {
        for (const view of [CROSS_ORIGIN, TOP_LEVEL]) {
            const page = new FakePage(), fullscreen = browserFullscreenSwitch(page, view);
            await fullscreen.set(true);
            expect(await fullscreen.current()).toBe(true);
            await fullscreen.set(false);
            expect(await fullscreen.current()).toBe(false);
        }
    });

    test("a page the browser keeps from fullscreen, or without the Fullscreen API, is not switchable and is never asked", async () => {
        for (const page of [new FakePage(UNAVAILABLE), {...new FakePage(), fullscreenEnabled: undefined, fullscreenElement: undefined} as unknown as FakePage]) {
            page.addEventListener = () => {};
            const {host, events} = hostWindowPageOf(page, TOP_LEVEL);
            host.play({kind: "setFullscreen", fullscreen: true});
            host.play({kind: "reportState"});
            await settled();
            expect(page.requests).toBe(0);
            expect(events).toEqual([windowStateOf(false, UNAVAILABLE)]);
        }
    });

    test("uninstalling stops watching the page and the parent", () => {
        const page = new FakePage(), parent = new FakePage(), {host} = hostWindowPageOf(page, framedIn(parent));
        expect([page.listenerCount, parent.listenerCount]).toEqual([ONE_LISTENER, ONE_LISTENER]);
        host.uninstall();
        expect([page.listenerCount, parent.listenerCount]).toEqual([NO_LISTENERS, NO_LISTENERS]);
    });
});

describe("lockEscapeInFullscreen", () => {
    test("holds Escape while the game is fullscreen and gives it back on leaving", async () => {
        const page = new FakePage(), keyboard = new FakeKeyboard(), fullscreen = browserFullscreenSwitch(page, TOP_LEVEL);
        lockEscapeInFullscreen(fullscreen, keyboard);
        await settled();
        await fullscreen.set(true);
        await settled();
        await fullscreen.set(false);
        await settled();
        expect(keyboard.calls).toEqual(["unlock", "lock Escape", "unlock"]);
    });

    test("a refused lock, as in an iframe, and a browser without the lock change nothing", async () => {
        const page = new FakePage(), fullscreen = browserFullscreenSwitch(page, TOP_LEVEL);
        lockEscapeInFullscreen(fullscreen, new FakeKeyboard(true));
        lockEscapeInFullscreen(fullscreen, undefined);
        await fullscreen.set(true);
        await settled();
        expect(await fullscreen.current()).toBe(true);
    });

    test("releasing it unlocks Escape and stops watching, also with a check still in flight", async () => {
        const page = new FakePage(), keyboard = new FakeKeyboard(), fullscreen = browserFullscreenSwitch(page, TOP_LEVEL);
        await fullscreen.set(true);
        const release = lockEscapeInFullscreen(fullscreen, keyboard);
        release();
        await settled();
        expect(keyboard.calls).toEqual(["unlock"]);
        expect(page.listenerCount).toBe(NO_LISTENERS);
    });
});
