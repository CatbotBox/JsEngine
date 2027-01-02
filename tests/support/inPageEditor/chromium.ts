import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {existsSync, mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {errorText} from "../../../src/engine/debugging/errorText";
import {log} from "../integrationReport";
import {sleep} from "../waiting";
import {installedChromiumBuildOrNone} from "./chromiumBuilds";
import {ASK_IN_SERVER, SERVER_SCRIPT} from "./serverQuestions";
import type {ServerAnswer, ServerQuestion} from "./serverQuestions";
import {KEY_HOLD_MS, TEST_WINDOW} from "./testBrowser";
import type {InstalledBrowser, PressedKey, ScreenArea, ScreenPlace, TestBrowser} from "./testBrowser";

type Parameters = Readonly<Record<string, unknown>>;
type Answer = Readonly<Record<string, never>> & {readonly [key: string]: unknown};

interface DevToolsMessage {
    readonly id?: number;
    readonly method?: string;
    readonly params?: {readonly [key: string]: unknown};
    readonly result?: Answer;
    readonly error?: unknown;
}

interface LaunchedChromium {
    readonly child: ChildProcess;
    readonly port: string;
}

interface PendingCall {
    resolve(answer: Answer): void;
    reject(error: Error): void;
}

const CHROMIUM = "chromium";
const NO_SANDBOX_HERE = "No usable sandbox";
const WITHOUT_SANDBOX = "--no-sandbox";
const BROWSER_VARIABLE = "JSENGINE_CHROMIUM";
const INSTALLED_BROWSERS: readonly string[] = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const LISTENING = /DevTools listening on (ws:\S+)/;
const START_DEADLINE_MS = 20_000;
const POLL_MS = 50;
const EVERY_PAGE = "";
const CONTROL_KEY = 2;
const WHOLE_DISK: Parameters = {};
const FOLLOW_TARGETS: Parameters = {autoAttach: true, waitForDebuggerOnStart: false, flatten: true};

export function installedChromiumOrNone(): InstalledBrowser | undefined {
    const executable = process.env[BROWSER_VARIABLE] ?? INSTALLED_BROWSERS.find(path => existsSync(path)) ?? installedChromiumBuildOrNone();
    return executable === undefined ? undefined : {name: CHROMIUM, start: profileOrNullForNew => Chromium.start(executable, profileOrNullForNew ?? undefined)};
}

function consoleText(args: unknown): string {
    return (args as readonly {readonly value?: unknown, readonly description?: string}[]).map(arg => String(arg.value ?? arg.description ?? "")).join(" ");
}

class Chromium implements TestBrowser {
    public readonly name = CHROMIUM;
    public readonly picturesShowGraphicsDevice = true;
    public readonly consoleLines: string[] = [];
    public readonly errors: string[] = [];
    private readonly calls = new Map<number, PendingCall>();
    private readonly workers = new Map<string, string>();
    private lastCall = 0;
    private pickedPath = "";

    private constructor(private readonly child: ChildProcess, private readonly profile: string, private readonly port: string, private readonly socket: WebSocket) {
        socket.addEventListener("message", event => this.received(JSON.parse(String(event.data)) as DevToolsMessage));
    }

    public static async start(executable: string, profile: string = mkdtempSync(join(tmpdir(), "jsengine-chromium-"))): Promise<Chromium> {
        const {child, port} = await Chromium.launched(executable, profile, []).catch((error: unknown) => {
            if (!errorText(error).includes(NO_SANDBOX_HERE)) throw error;
            log(`this system lets ${executable} make no process sandbox; it runs without one and opens only the test's own pages`);
            return Chromium.launched(executable, profile, [WITHOUT_SANDBOX]);
        });
        return await Chromium.following(child, profile, port, await Chromium.pageOf(port, EVERY_PAGE));
    }

    private static async launched(executable: string, profile: string, extraArguments: readonly string[]): Promise<LaunchedChromium> {
        const child = spawn(executable, [
            "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${TEST_WINDOW.width},${TEST_WINDOW.height}`,
            "--no-first-run", "--disable-background-networking", "--disable-component-update", "--mute-audio", "--enable-unsafe-webgpu", ...extraArguments, "about:blank",
        ], {stdio: ["ignore", "ignore", "pipe"]});
        const address = await new Promise<string>((found, fail) => {
            let output = "";
            child.stderr!.on("data", (chunk: Buffer) => {
                output += chunk.toString();
                const listening = LISTENING.exec(output)?.[1];
                if (listening !== undefined) found(listening);
            });
            child.once("close", () => fail(new Error(`the browser ended: ${output}`)));
        });
        return {child, port: new URL(address).port};
    }

    private static async following(child: ChildProcess, profile: string, port: string, page: string): Promise<Chromium> {
        const socket = new WebSocket(page);
        await new Promise(opened => socket.addEventListener("open", opened));
        const browser = new Chromium(child, profile, port, socket);
        for (const domain of ["Runtime", "Page", "Log", "DOM"]) await browser.call(`${domain}.enable`);
        await browser.call("Target.setAutoAttach", FOLLOW_TARGETS);
        await browser.call("Emulation.setDeviceMetricsOverride", {...TEST_WINDOW, deviceScaleFactor: 1, mobile: false});
        return browser;
    }

    public readonly limitStorageOrNone = async (origin: string, bytesOrNullForAll: number | null): Promise<void> => {
        await this.call("Storage.overrideQuotaForOrigin", {origin, ...bytesOrNullForAll === null ? WHOLE_DISK : {quotaSize: bytesOrNullForAll}});
    };

    public async runBeforePages(source: string): Promise<void> {
        await this.call("Page.addScriptToEvaluateOnNewDocument", {source});
    }

    public async hasProjectServer(): Promise<boolean> {
        return this.workerAt(SERVER_SCRIPT) !== undefined;
    }

    public async askProjectServer(question: ServerQuestion, deadlineMs: number): Promise<ServerAnswer> {
        const worker = this.workerAt(SERVER_SCRIPT);
        if (worker === undefined) throw new Error("the page has no project server");
        return await this.evaluate<ServerAnswer>(`${ASK_IN_SERVER}(${JSON.stringify(question)}, ${deadlineMs})`, worker);
    }

    public async closeTab(): Promise<void> {
        await this.call("Page.close");
    }

    public async otherTab(): Promise<TestBrowser> {
        const {targetId} = await this.call("Target.createTarget", {url: "about:blank"});
        return await Chromium.following(this.child, this.profile, this.port, await Chromium.pageOf(this.port, String(targetId)));
    }

    public async closeOtherTabs(): Promise<void> {
        const own = (await this.call("Target.getTargetInfo") as unknown as {readonly targetInfo: {readonly targetId: string}}).targetInfo.targetId;
        const {targetInfos} = await this.call("Target.getTargets") as unknown as {readonly targetInfos: readonly {readonly targetId: string, readonly type: string}[]};
        for (const {targetId, type} of targetInfos) if (type === "page" && targetId !== own) await this.call("Target.closeTarget", {targetId});
    }

    public async killed(): Promise<string> {
        const ended = new Promise(done => this.child.once("exit", done));
        this.child.kill("SIGKILL");
        await ended;
        return this.profile;
    }

    public async answerFileQuestions(path: string): Promise<void> {
        this.pickedPath = path;
        await this.call("Page.setInterceptFileChooserDialog", {enabled: true});
    }

    public async keepDownloadsIn(folder: string): Promise<void> {
        await this.call("Browser.setDownloadBehavior", {behavior: "allow", downloadPath: folder});
    }

    private static async pageOf(port: string, targetId: string): Promise<string> {
        const deadline = Date.now() + START_DEADLINE_MS;
        while (Date.now() < deadline) {
            const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json() as readonly {readonly id: string, readonly type: string, readonly webSocketDebuggerUrl: string}[];
            const page = targets.find(target => target.type === "page" && (targetId === EVERY_PAGE || target.id === targetId));
            if (page !== undefined) return page.webSocketDebuggerUrl;
            await sleep(POLL_MS);
        }
        throw new Error("the browser opened no page");
    }

    private call(method: string, params: Parameters = {}, sessionId?: string): Promise<Answer> {
        const id = ++this.lastCall;
        return new Promise((resolve, reject) => {
            this.calls.set(id, {resolve, reject});
            this.socket.send(JSON.stringify({id, method, params, sessionId}));
        });
    }

    public async open(url: string): Promise<void> {
        await this.call("Page.navigate", {url});
    }

    private workerAt(urlPart: string): string | undefined {
        return [...this.workers].reverse().find(([, url]) => url.includes(urlPart))?.[0];
    }

    public async evaluate<Result>(expression: string, workerOrPage?: string): Promise<Result> {
        const answer = await this.call("Runtime.evaluate", {expression, awaitPromise: true, returnByValue: true}, workerOrPage) as unknown as {readonly result: {readonly value: Result}, readonly exceptionDetails?: {readonly text: string, readonly exception?: {readonly description?: string}}};
        if (answer.exceptionDetails !== undefined) throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text);
        return answer.result.value;
    }

    public async picture(area?: ScreenArea): Promise<string> {
        const clip = area === undefined ? {} : {clip: {...area, scale: 1}};
        return String((await this.call("Page.captureScreenshot", {format: "png", ...clip})).data);
    }

    public async click(x: number, y: number): Promise<void> {
        await this.drag([{x, y}]);
    }

    public async drag(places: readonly ScreenPlace[]): Promise<void> {
        const first = places[0], last = places[places.length - 1];
        await this.mouse("mouseMoved", first.x, first.y, "none");
        await this.mouse("mousePressed", first.x, first.y, "left");
        for (const {x, y} of places.slice(1)) await this.mouse("mouseMoved", x, y, "left");
        await this.mouse("mouseReleased", last.x, last.y, "left");
    }

    public async press({key, code, keyCode}: PressedKey, holdMs: number = KEY_HOLD_MS): Promise<void> {
        const fields = {key, code, windowsVirtualKeyCode: keyCode};
        await this.call("Input.dispatchKeyEvent", {type: "rawKeyDown", ...fields});
        await sleep(holdMs);
        await this.call("Input.dispatchKeyEvent", {type: "keyUp", ...fields});
        await sleep(KEY_HOLD_MS);
    }

    public async wheel({x, y}: ScreenPlace, pixelsDown: number): Promise<void> {
        await this.mouse("mouseMoved", x, y, "none");
        await this.call("Input.dispatchMouseEvent", {type: "mouseWheel", x, y, deltaX: 0, deltaY: pixelsDown});
        await sleep(KEY_HOLD_MS);
    }

    public async withControl({key, code, keyCode}: PressedKey): Promise<void> {
        const fields = {key, code, windowsVirtualKeyCode: keyCode, modifiers: CONTROL_KEY};
        await this.call("Input.dispatchKeyEvent", {type: "rawKeyDown", ...fields});
        await this.call("Input.dispatchKeyEvent", {type: "keyUp", ...fields});
        await sleep(KEY_HOLD_MS);
    }

    public async doubleClick(x: number, y: number): Promise<void> {
        for (const clickCount of [1, 2]) {
            for (const type of ["mousePressed", "mouseReleased"]) await this.call("Input.dispatchMouseEvent", {type, x, y, button: "left", buttons: 1, clickCount});
        }
    }

    public async type(text: string): Promise<void> {
        for (const letter of text) {
            await this.call("Input.dispatchKeyEvent", {type: "keyDown", text: letter, key: letter});
            await this.call("Input.dispatchKeyEvent", {type: "keyUp", key: letter});
            await sleep(KEY_HOLD_MS);
        }
    }

    public async close(): Promise<void> {
        const ended = new Promise(done => this.child.once("exit", done));
        await this.call("Browser.close").catch(() => undefined);
        await Promise.race([ended, sleep(START_DEADLINE_MS).then(() => this.child.kill())]);
        rmSync(this.profile, {recursive: true, force: true, maxRetries: 10, retryDelay: POLL_MS});
    }

    private async mouse(type: string, x: number, y: number, button: string): Promise<void> {
        const pressed = button === "none" ? {} : {buttons: 1, clickCount: 1};
        await this.call("Input.dispatchMouseEvent", {type, x, y, button, ...pressed});
        await sleep(KEY_HOLD_MS);
    }

    private received({id, method, params, result, error}: DevToolsMessage): void {
        if (id !== undefined) {
            const pending = this.calls.get(id);
            this.calls.delete(id);
            if (error === undefined) pending?.resolve(result ?? {});
            else pending?.reject(new Error(JSON.stringify(error)));
            return;
        }
        if (params === undefined) return;
        if (method === "Runtime.consoleAPICalled") this.consoleLines.push(consoleText(params.args));
        if (method === "Runtime.exceptionThrown") this.errors.push(JSON.stringify(params.exceptionDetails));
        if (method === "Log.entryAdded") this.noteLog(params.entry as {readonly level: string, readonly text: string});
        if (method === "Page.fileChooserOpened") void this.call("DOM.setFileInputFiles", {files: [this.pickedPath], backendNodeId: params.backendNodeId});
        if (method === "Target.attachedToTarget") this.follow(String(params.sessionId), (params.targetInfo as {readonly url: string}).url);
        if (method === "Target.detachedFromTarget") this.workers.delete(String(params.sessionId));
    }

    private noteLog({level, text}: {readonly level: string, readonly text: string}): void {
        this.consoleLines.push(text);
        if (level === "error") this.errors.push(text);
    }

    private follow(sessionId: string, url: string): void {
        this.workers.set(sessionId, url);
        for (const [method, params] of [["Runtime.enable", {}], ["Log.enable", {}], ["Target.setAutoAttach", FOLLOW_TARGETS]] as const) this.call(method, params, sessionId).catch(() => undefined);
    }
}
