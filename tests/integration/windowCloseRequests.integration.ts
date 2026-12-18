import {askPageBeforeClosing} from "../../src/editor/desktop/windowCloseRequests";
import type {CloseEvent, CloseRequestedWindow} from "../../src/editor/desktop/windowCloseRequests";
import type {CellFrame} from "../../src/backends/cells/cellFrame";
import {App} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {MemoryFileSource} from "../../src/engine/testing";
import {PageLeaving} from "../../src/hosts/web/worldPage";
import {connectWorldWorker} from "../../src/hosts/web/worldWorkerPage";
import type {WorldWorker} from "../../src/hosts/web/worldWorkerPage";
import {PageConnection} from "../../src/hosts/web/worldWorkerPlatform";
import type {WorldWorkerScope} from "../../src/hosts/web/worldWorkerPlatform";
import type {CellWorldDisplay} from "../../src/hosts/web/worldDisplay";
import type {CellSurfaceSize, PageToWorldMessage, WorldToPageMessage} from "../../src/hosts/web/worldWorkerProtocol";

const SURFACE: CellSurfaceSize = {kind: "cells", columns: 20, rows: 5};
const GRACE_MS = 60_000;
const SETTLE_TASKS = 6;
const PAST_PAGE_ANSWER_WAIT_MS = 1500;
const BEFORE_UNLOAD = "beforeunload";
const CONFIRMED = true;
const DECLINED = false;
const SECOND_REQUEST = 2;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

async function settle(): Promise<void> {
    for (let task = 0; task < SETTLE_TASKS; task++) await nextTask();
}

function waited(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

class ElectronWindow implements CloseRequestedWindow {
    public readonly scripts: string[] = [];
    public closed = false;
    public destroyed = false;
    public page: EventTarget | undefined;
    private closeListener: ((event: CloseEvent) => void) | undefined;

    public readonly webContents = {
        executeJavaScript: (code: string): Promise<unknown> => {
            this.scripts.push(code);
            const page = this.page!;
            const run = new Function("dispatchEvent", "CustomEvent", `return ${code};`) as (dispatch: EventTarget["dispatchEvent"], customEvent: typeof CustomEvent) => Promise<unknown>;
            return run(event => page.dispatchEvent(event), CustomEvent);
        },
    };

    public on(_event: "close", listener: (event: CloseEvent) => void): void {
        this.closeListener = listener;
    }

    public isDestroyed(): boolean {
        return this.destroyed;
    }

    public close(): void {
        this.clickClose();
    }

    public destroy(): void {
        this.destroyed = true;
    }

    public clickClose(): boolean {
        let prevented = false;
        this.closeListener?.({preventDefault: () => prevented = true});
        if (!prevented) this.closed = true;
        return prevented;
    }
}

class PageWindow extends EventTarget {
    public constructor(private readonly electron: ElectronWindow) {
        super();
    }

    public close(): void {
        this.electron.close();
    }

    public leaveGuarded(): boolean {
        const event = new Event(BEFORE_UNLOAD, {cancelable: true});
        this.dispatchEvent(event);
        return event.defaultPrevented;
    }
}

class WorkerBridge implements WorldWorker {
    public readonly answers: string[] = [];
    private readonly pageListeners: ((event: {readonly data: unknown}) => void)[] = [];
    private readonly worldListeners: ((event: {readonly data: unknown}) => void)[] = [];
    private terminated = false;

    public postMessage(message: PageToWorldMessage): void {
        this.deliver(this.worldListeners, message);
    }

    public postToPage(message: WorldToPageMessage): void {
        if (message.type === "quitAnswer") this.answers.push(message.answer);
        this.deliver(this.pageListeners, message);
    }

    public addEventListener(type: "message" | "error", listener: (event: {readonly data: unknown, readonly message?: string}) => void): void {
        if (type === "message") this.pageListeners.push(listener);
    }

    public listenAsWorld(listener: (event: {readonly data: unknown}) => void): void {
        this.worldListeners.push(listener);
    }

    public terminate(): void {
        this.terminated = true;
    }

    private deliver(listeners: readonly ((event: {readonly data: unknown}) => void)[], message: unknown): void {
        setTimeout(() => {
            if (this.terminated) return;
            for (const listener of [...listeners]) listener({data: message});
        }, 0);
    }
}

class WorldScope implements WorldWorkerScope {
    public constructor(private readonly bridge: WorkerBridge) {
    }

    public postMessage(message: WorldToPageMessage): void {
        this.bridge.postToPage(message);
    }

    public addEventListener(_type: "message", listener: (event: {readonly data: unknown}) => void): void {
        this.bridge.listenAsWorld(listener);
    }
}

function display(): CellWorldDisplay {
    return {
        surfaceSize: () => SURFACE,
        presentCells: (_frame: CellFrame, onPresented: () => void) => onPresented(),
        onResize: () => () => {},
        showStatus: () => {},
        hideStatus: () => {},
        showError: text => log(`page error: ${text}`),
    };
}

interface Desktop {
    readonly electron: ElectronWindow;
    readonly page: PageWindow;
    readonly bridge: WorkerBridge;
    readonly app: App;
    readonly world: World;
}

async function desktop(): Promise<Desktop> {
    const electron = new ElectronWindow();
    askPageBeforeClosing(electron, GRACE_MS);
    const page = electron.page = new PageWindow(electron);
    const bridge = new WorkerBridge();
    const opening = PageConnection.open(new WorldScope(bridge), new MemoryFileSource());
    const leaving = new PageLeaving(page);
    const connected = connectWorldWorker(display(), bridge, {name: "the game", onQuit: () => leaving.quit()});
    leaving.follow(connected);
    const connection = await opening;
    const app = new App({platform: connection.platform});
    const world = app.createWorld();
    app.addWorld(world);
    return {electron, page, bridge, app, world};
}

class Confirmation {
    public asked = 0;
    private answer: ((confirmed: boolean) => void) | undefined;

    public readonly confirm = (): Promise<boolean> => {
        this.asked++;
        return new Promise(resolve => this.answer = resolve);
    };

    public answerWith(confirmed: boolean): void {
        this.answer?.(confirmed);
    }
}

async function verifyGameWithoutConfirmation(): Promise<void> {
    const {electron, bridge, world} = await desktop();
    expect(electron.clickClose(), "a game: the close click is held while the page is asked");
    await settle();
    world.step();
    await settle();
    expect(bridge.answers.join() === "quitting" && electron.closed && !electron.destroyed,
        `a game answers quitting, quits after its frame and the window closes, as before (answers ${bridge.answers.join()}, closed ${electron.closed})`);
}

async function verifyConfirmedQuit(): Promise<void> {
    const {electron, bridge, app, world} = await desktop();
    const confirmation = new Confirmation();
    app.confirmHostQuitRequests(confirmation.confirm);
    electron.clickClose();
    await settle();
    const heldAgain = electron.clickClose();
    await waited(PAST_PAGE_ANSWER_WAIT_MS);
    world.step();
    expect(confirmation.asked === 1 && heldAgain && electron.scripts.length === 1 && !electron.closed && !electron.destroyed && !app.quitting,
        "an editor: the close asks, a second click while it asks is held without asking again, and nothing closes or times out while it asks");

    confirmation.answerWith(DECLINED);
    await settle();
    world.step();
    expect(bridge.answers.join() === "asking,declined" && !electron.closed && !app.quitting, `declining keeps the editor running (answers ${bridge.answers.join()})`);

    electron.clickClose();
    await settle();
    expect(confirmation.asked === 2 && electron.scripts.length === SECOND_REQUEST, "after a decline the next close click asks again");
    confirmation.answerWith(CONFIRMED);
    await settle();
    world.step();
    await settle();
    expect(electron.closed && !electron.destroyed, "confirming quits the editor and the page tells the host to close the window");
}

async function verifyLeaveGuard(): Promise<void> {
    const {page, app, world} = await desktop();
    app.platform.confirmLeaving?.("confirm");
    await settle();
    const guarded = page.leaveGuarded();
    app.platform.confirmLeaving?.("allow");
    await settle();
    const allowed = !page.leaveGuarded();
    app.platform.confirmLeaving?.("confirm");
    await settle();
    world.requestQuit();
    world.step();
    await settle();
    expect(guarded && allowed && !page.leaveGuarded(), "beforeunload is guarded while the world confirms leaving, and lifted when it allows leaving or quits");
}

async function main(): Promise<void> {
    try {
        await verifyGameWithoutConfirmation();
        await verifyConfirmedQuit();
        await verifyLeaveGuard();
    } catch (error) {
        expect(false, `window close requests: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    }
    if (failures > 0) {
        console.error(`${failures} window close request failures`);
        process.exit(1);
    }
    log("window close requests OK");
    process.exit(0);
}

void main();
