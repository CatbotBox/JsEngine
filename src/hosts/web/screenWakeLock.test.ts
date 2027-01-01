import {describe, expect, test} from "../../engine/testing/harness";
import type {PageHostContext} from "./pageHostFeature";
import {ScreenWakeLock} from "./screenWakeLock";
import type {WakeLockPage, WakeLockPageEvent, WakeLockRequester, WakeLockSentinelHandle} from "./screenWakeLock";
import {KEEP_SCREEN_ON_PAGE_FEATURE, screenWakeLockOf} from "./screenWakeLockOfPage";
import {nextTask} from "./worldWorkerTestFixtures";

const VISIBLE = "visible";
const HIDDEN = "hidden";
const ON = true;
const OFF = false;

class FakeSentinel implements WakeLockSentinelHandle {
    public released = false;
    private readonly listeners: (() => void)[] = [];

    public release(): Promise<void> {
        this.releaseByBrowser();
        return Promise.resolve();
    }

    public addEventListener(_type: "release", listener: () => void): void {
        this.listeners.push(listener);
    }

    public releaseByBrowser(): void {
        if (this.released) return;
        this.released = true;
        for (const listener of this.listeners) listener();
    }
}

interface PendingRequest {
    readonly grant: () => FakeSentinel;
    readonly refuse: () => void;
}

class FakeWakeLocks implements WakeLockRequester {
    public readonly requests: PendingRequest[] = [];
    public readonly sentinels: FakeSentinel[] = [];

    public request(): Promise<WakeLockSentinelHandle> {
        return new Promise((resolve, reject) => this.requests.push({
            grant: () => {
                const sentinel = new FakeSentinel();
                this.sentinels.push(sentinel);
                resolve(sentinel);
                return sentinel;
            },
            refuse: () => reject(new Error("NotAllowedError")),
        }));
    }

    public get held(): number {
        return this.sentinels.filter(sentinel => !sentinel.released).length;
    }

    public async grant(): Promise<FakeSentinel> {
        const sentinel = this.requests[this.requests.length - 1].grant();
        await nextTask();
        return sentinel;
    }

    public async refuse(): Promise<void> {
        this.requests[this.requests.length - 1].refuse();
        await nextTask();
    }
}

class FakePage implements WakeLockPage {
    public visibilityState = VISIBLE;
    private readonly listeners = new Map<WakeLockPageEvent, Set<() => void>>();

    public addEventListener(type: WakeLockPageEvent, listener: () => void): void {
        this.listeners.set(type, (this.listeners.get(type) ?? new Set()).add(listener));
    }

    public removeEventListener(type: WakeLockPageEvent, listener: () => void): void {
        this.listeners.get(type)?.delete(listener);
    }

    public fire(type: WakeLockPageEvent): void {
        for (const listener of this.listeners.get(type) ?? []) listener();
    }

    public show(visibilityState: string): void {
        this.visibilityState = visibilityState;
        this.fire("visibilitychange");
    }

    public get listenerCount(): number {
        return [...this.listeners.values()].reduce((count, set) => count + set.size, 0);
    }
}

function wanted(): {page: FakePage, locks: FakeWakeLocks, lock: ScreenWakeLock, warnings: string[]} {
    const page = new FakePage(), locks = new FakeWakeLocks(), warnings: string[] = [];
    const lock = new ScreenWakeLock(page, locks, message => warnings.push(message));
    lock.setWanted(ON);
    return {page, locks, lock, warnings};
}

describe("ScreenWakeLock", () => {
    test("asks once while wanted and visible, and releases when no longer wanted", async () => {
        const {page, locks, lock} = wanted();
        await locks.grant();
        page.fire("pointerdown");
        lock.setWanted(ON);
        expect([locks.requests.length, locks.held]).toEqual([1, 1]);
        lock.setWanted(OFF);
        page.fire("keydown");
        expect([locks.requests.length, locks.held]).toEqual([1, 0]);
    });

    test("takes the lock again when the page the browser hid is visible again", async () => {
        const {page, locks} = wanted();
        const first = await locks.grant();
        page.show(HIDDEN);
        first.releaseByBrowser();
        expect(locks.requests.length).toBe(1);
        page.show(VISIBLE);
        await locks.grant();
        expect([locks.requests.length, locks.held]).toEqual([2, 1]);
    });

    test("waits for the next press after the browser releases the lock of a visible page", async () => {
        const {page, locks} = wanted();
        (await locks.grant()).releaseByBrowser();
        await nextTask();
        expect(locks.requests.length).toBe(1);
        page.fire("pointerdown");
        await locks.grant();
        expect([locks.requests.length, locks.held]).toEqual([2, 1]);
    });

    test("without the API it reports no support and does nothing", () => {
        const page = new FakePage(), lock = new ScreenWakeLock(page, undefined);
        lock.setWanted(ON);
        page.show(VISIBLE);
        page.fire("pointerdown");
        lock.setWanted(OFF);
        lock.uninstall();
        expect([lock.supported, page.listenerCount]).toEqual([false, 0]);
    });

    test("after a refusal it warns once and asks again only at the next natural moment", async () => {
        const {page, locks, warnings} = wanted();
        await locks.refuse();
        await nextTask();
        expect(locks.requests.length).toBe(1);
        page.fire("pointerdown");
        await locks.refuse();
        page.show(VISIBLE);
        await locks.refuse();
        expect([locks.requests.length, warnings.length]).toEqual([3, 1]);
    });

    test("asks once more when the page was shown or pressed while a refused request was pending", async () => {
        const {page, locks} = wanted();
        page.fire("pointerdown");
        page.fire("pointerdown");
        await locks.refuse();
        await locks.grant();
        expect([locks.requests.length, locks.held]).toEqual([2, 1]);
    });

    test("a request that throws instead of rejecting is a refusal", async () => {
        const warnings: string[] = [];
        const lock = new ScreenWakeLock(new FakePage(), {request: () => {
            throw new Error("SecurityError");
        }}, message => warnings.push(message));
        lock.setWanted(ON);
        await nextTask();
        expect(warnings.length).toBe(1);
    });

    test("releases a lock that arrives after the setting was turned off", async () => {
        const {locks, lock} = wanted();
        lock.setWanted(OFF);
        await locks.grant();
        expect([locks.requests.length, locks.held]).toEqual([1, 0]);
    });

    test("releases a lock that arrives after the page was uninstalled and stops listening", async () => {
        const {page, locks, lock} = wanted();
        lock.uninstall();
        await locks.grant();
        page.fire("pointerdown");
        lock.setWanted(ON);
        expect([locks.requests.length, locks.held, page.listenerCount]).toEqual([1, 0, 0]);
    });

    test("quick on, off and on changes end with one held lock", async () => {
        const {locks, lock} = wanted();
        lock.setWanted(OFF);
        lock.setWanted(ON);
        await locks.grant();
        lock.setWanted(OFF);
        lock.setWanted(ON);
        await locks.grant();
        expect([locks.requests.length, locks.held]).toEqual([2, 1]);
    });

    test("does not ask while the page is hidden", async () => {
        const page = new FakePage(), locks = new FakeWakeLocks();
        page.visibilityState = HIDDEN;
        new ScreenWakeLock(page, locks).setWanted(ON);
        page.fire("pointerdown");
        expect(locks.requests.length).toBe(0);
        page.show(VISIBLE);
        expect(locks.requests.length).toBe(1);
    });
});

describe("KEEP_SCREEN_ON_PAGE_FEATURE", () => {
    test("keeps the screen on from the start of the page until it is uninstalled", async () => {
        const locks = new FakeWakeLocks();
        const document = Object.assign(new FakePage(), {defaultView: {navigator: {wakeLock: locks}}});
        const context = {container: {ownerDocument: document}, page: {}} as unknown as PageHostContext;
        const uninstall = KEEP_SCREEN_ON_PAGE_FEATURE.install(context);
        await locks.grant();
        expect([screenWakeLockOf(context).wanted, locks.held]).toEqual([true, 1]);
        uninstall();
        expect([locks.held, document.listenerCount]).toEqual([0, 0]);
    });
});
