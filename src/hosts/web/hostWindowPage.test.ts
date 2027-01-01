import {describe, expect, test} from "../../engine/testing/harness";
import {DESKTOP_FULLSCREEN_PATH, desktopFullscreenStateText} from "../../engine/hostWindow/desktopWindowRoutes";
import type {InputEvent} from "../../engine/input/inputEvent";
import type {GameOrientation} from "../../engine/project/gameOrientation";
import {HostWindowPage} from "./hostWindowPage";
import type {FullscreenSwitch, OrientationKeeper, ScreenKeeper} from "./hostWindowPage";
import {desktopFullscreenSwitch, pageTitle} from "./windowPageFeature";
import type {ResizeEvents, WindowStateResponse} from "./windowPageFeature";
import {nextTask} from "./worldWorkerTestFixtures";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const SWITCHABLE = true;
const PAGE_TITLE = "Marble";

class FakeWindowHost implements ResizeEvents {
    public fullscreen = false;
    public missingRoute = false;
    public readonly requests: string[] = [];
    private readonly listeners = new Set<() => void>();

    public addEventListener(_type: "resize", listener: () => void): void {
        this.listeners.add(listener);
    }

    public removeEventListener(_type: "resize", listener: () => void): void {
        this.listeners.delete(listener);
    }

    public resize(): void {
        for (const listener of this.listeners) listener();
    }

    public get listenerCount(): number {
        return this.listeners.size;
    }

    public fetch = (url: string, init?: {readonly method: string, readonly body: string}): Promise<WindowStateResponse> => {
        this.requests.push(`${init?.method ?? "GET"} ${url}`);
        if (init !== undefined) this.fullscreen = (JSON.parse(init.body) as {fullscreen: boolean}).fullscreen;
        const status = this.missingRoute ? HTTP_NOT_FOUND : HTTP_OK;
        return Promise.resolve({ok: !this.missingRoute, status, text: () => Promise.resolve(desktopFullscreenStateText(this.fullscreen))});
    };
}

interface PageUnderTest {
    readonly host: FakeWindowHost;
    readonly page: HostWindowPage;
    readonly events: InputEvent[];
    readonly hidden: boolean[];
    readonly document: {title: string};
    readonly wanted: boolean[];
    readonly wakeStates: InputEvent[];
    readonly orientations: GameOrientation[];
}

function screenKeeper(wanted: boolean[]): ScreenKeeper {
    return {
        supported: true,
        get wanted() {
            return wanted[wanted.length - 1] ?? true;
        },
        setWanted: value => wanted.push(value),
    };
}

function orientationKeeper(asked: GameOrientation[]): OrientationKeeper {
    return {
        get wanted() {
            return asked[asked.length - 1] ?? "any";
        },
        setWanted: value => asked.push(value),
    };
}

function pageUnderTest(fullscreenOrUndefined?: FullscreenSwitch): PageUnderTest {
    const host = new FakeWindowHost(), events: InputEvent[] = [], hidden: boolean[] = [], document = {title: PAGE_TITLE}, wanted: boolean[] = [], orientations: GameOrientation[] = [], wakeStates: InputEvent[] = [];
    const fullscreen = fullscreenOrUndefined ?? desktopFullscreenSwitch(host.fetch, host);
    const page = new HostWindowPage({enqueue: event => (event.type === "screenState" ? wakeStates : events).push(event)}, fullscreen, {setHidden: value => hidden.push(value)}, pageTitle(document), screenKeeper(wanted), orientationKeeper(orientations));
    return {host, page, events, hidden, document, wanted, orientations, wakeStates};
}

async function settled(): Promise<void> {
    await nextTask();
    await nextTask();
}

describe("HostWindowPage", () => {
    test("passes a keep-screen-on request to the wake lock and reports what the page holds", async () => {
        const {page, wakeStates, wanted, orientations} = pageUnderTest();
        page.play({kind: "setOrientation", orientation: "portrait"});
        page.play({kind: "setKeepScreenOn", keepScreenOn: false});
        page.play({kind: "reportState"});
        await settled();
        expect([wanted, orientations]).toEqual([[false], ["portrait"]]);
        expect(wakeStates).toEqual([{type: "screenState", keepScreenOn: false, keepScreenOnSupported: true, orientation: "portrait"}]);
    });

    test("answers a state request with the desktop window's fullscreen state, and reports later changes once each", async () => {
        const {host, page, events} = pageUnderTest();
        page.play({kind: "reportState"});
        await settled();
        host.resize();
        await settled();
        host.fullscreen = true;
        host.resize();
        host.resize();
        await settled();
        expect(events).toEqual([
            {type: "windowState", fullscreen: false, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: false},
            {type: "windowState", fullscreen: true, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: false},
        ]);
    });

    test("a fullscreen request goes to the desktop route and the switched state is reported back", async () => {
        const {host, page, events} = pageUnderTest();
        page.play({kind: "setFullscreen", fullscreen: true});
        await settled();
        expect(host.requests).toEqual([`PUT ${DESKTOP_FULLSCREEN_PATH}`, `GET ${DESKTOP_FULLSCREEN_PATH}`]);
        expect(events).toEqual([{type: "windowState", fullscreen: true, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: false}]);
    });

    test("a host without the route reports windowed instead of failing", async () => {
        const {host, page, events} = pageUnderTest();
        host.missingRoute = true;
        page.play({kind: "reportState"});
        await settled();
        expect(events).toEqual([{type: "windowState", fullscreen: false, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: false}]);
    });

    test("a host that cannot switch ignores fullscreen requests but still hides the pointer", async () => {
        let sets = 0;
        const fixed: FullscreenSwitch = {switchable: false, needsPlayerAction: false, current: () => Promise.resolve(false), set: () => Promise.resolve(void sets++), onChange: () => () => {}};
        const {page, events, hidden} = pageUnderTest(fixed);
        page.play({kind: "setFullscreen", fullscreen: true});
        page.play({kind: "setPointerHidden", hidden: true});
        page.play({kind: "reportState"});
        await settled();
        expect(sets).toBe(0);
        expect(hidden).toEqual([true]);
        expect(events).toEqual([{type: "windowState", fullscreen: false, fullscreenSwitchable: false, fullscreenNeedsPlayerAction: false}]);
    });

    test("uninstalling shows the pointer, stops watching resizes and drops answers still in flight", async () => {
        const {host, page, events, hidden} = pageUnderTest();
        page.play({kind: "setPointerHidden", hidden: true});
        page.play({kind: "reportState"});
        page.uninstall();
        await settled();
        expect(hidden).toEqual([true, false]);
        expect(host.listenerCount).toBe(0);
        expect(events).toEqual([]);
    });

    test("a title command changes the page's title, and uninstalling brings the first one back", () => {
        const {page, document} = pageUnderTest();
        page.play({kind: "setTitle", title: "Marble - Level 3"});
        expect(document.title).toBe("Marble - Level 3");
        page.uninstall();
        expect(document.title).toBe(PAGE_TITLE);
    });
});
