import {execFileSync} from "child_process";
import {existsSync, mkdirSync, mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {pathToFileURL} from "url";
import {sleep, waitUntil} from "../waiting";
import type {ServerAnswer, ServerQuestion} from "./serverQuestions";
import {KEY_HOLD_MS, TEST_WINDOW} from "./testBrowser";
import type {InstalledBrowser, PressedKey, ScreenArea, ScreenPlace, TestBrowser} from "./testBrowser";
import {FOLLOW_WORKERS} from "./workerHooks";

interface PlaywrightPage {
    readonly keyboard: {down(key: string): Promise<void>, up(key: string): Promise<void>, press(key: string): Promise<void>, type(text: string, options: {readonly delay: number}): Promise<void>};
    readonly mouse: {move(x: number, y: number): Promise<void>, down(): Promise<void>, up(): Promise<void>, dblclick(x: number, y: number): Promise<void>, wheel(x: number, y: number): Promise<void>};
    on(event: "console", listener: (message: {type(): string, text(): string}) => void): void;
    on(event: "pageerror", listener: (error: Error) => void): void;
    on(event: "filechooser", listener: (chooser: {setFiles(path: string): Promise<void>}) => void): void;
    on(event: "download", listener: (download: {suggestedFilename(): string, saveAs(path: string): Promise<void>}) => void): void;
    goto(url: string): Promise<unknown>;
    evaluate<Result>(expression: string): Promise<Result>;
    screenshot(options: {readonly clip?: ScreenArea}): Promise<Uint8Array>;
    close(): Promise<void>;
}

interface PlaywrightContext {
    addInitScript(script: {readonly content: string}): Promise<void>;
    newPage(): Promise<PlaywrightPage>;
    pages(): readonly PlaywrightPage[];
    close(): Promise<void>;
}

interface PlaywrightBrowserType {
    name(): string;
    executablePath(): string;
    launchPersistentContext(profile: string, options: Readonly<Record<string, unknown>>): Promise<PlaywrightContext>;
}

type PlaywrightLibrary = Readonly<Record<"firefox" | "webkit", PlaywrightBrowserType>>;

const LIBRARY_VARIABLE = "JSENGINE_PLAYWRIGHT";
const LIBRARY_FILE = join("node_modules", "playwright-core", "index.mjs");
const HOME_FOLDER = "home";
const PROFILE_FOLDER = "profile";
const PROCESS_ENDS_WITHIN_MS = 10_000;
const CONTROL = "Control";

export async function installedPlaywrightBrowsers(): Promise<readonly InstalledBrowser[]> {
    const folder = process.env[LIBRARY_VARIABLE];
    if (folder === undefined) return [];
    const {firefox, webkit} = await import(pathToFileURL(join(folder, LIBRARY_FILE)).href) as PlaywrightLibrary;
    return [firefox, webkit].filter(type => existsSync(type.executablePath())).map(type => ({
        name: type.name(),
        start: profileOrNullForNew => PlaywrightBrowser.start(type, profileOrNullForNew ?? mkdtempSync(join(tmpdir(), `jsengine-${type.name()}-`))),
    }));
}

function processesUsing(folder: string): readonly number[] {
    return execFileSync("ps", ["-axo", "pid=,args="], {encoding: "utf8"}).split("\n").filter(line => line.includes(folder)).map(line => parseInt(line, 10));
}

class PlaywrightBrowser implements TestBrowser {
    public readonly consoleLines: string[] = [];
    public readonly errors: string[] = [];
    public readonly picturesShowGraphicsDevice = false;
    public readonly limitStorageOrNone = undefined;
    private pickedPath = "";
    private downloads = "";

    private constructor(public readonly name: string, private readonly context: PlaywrightContext, private readonly folder: string, private readonly page: PlaywrightPage) {
        page.on("console", message => {
            this.consoleLines.push(message.text());
            if (message.type() === "error") this.errors.push(message.text());
        });
        page.on("pageerror", error => this.errors.push(String(error)));
        page.on("filechooser", chooser => void chooser.setFiles(this.pickedPath));
        page.on("download", download => void download.saveAs(join(this.downloads, download.suggestedFilename())));
    }

    public static async start(type: PlaywrightBrowserType, folder: string): Promise<TestBrowser> {
        const home = join(folder, HOME_FOLDER);
        mkdirSync(home, {recursive: true});
        const context = await type.launchPersistentContext(join(folder, PROFILE_FOLDER), {viewport: TEST_WINDOW, env: {...process.env, HOME: home, CFFIXED_USER_HOME: home}});
        await context.addInitScript({content: FOLLOW_WORKERS});
        return new PlaywrightBrowser(type.name(), context, folder, await context.newPage());
    }

    public async open(url: string): Promise<void> {
        await this.page.goto(url);
    }

    public evaluate<Result>(expression: string): Promise<Result> {
        return this.page.evaluate<Result>(expression);
    }

    public hasProjectServer(): Promise<boolean> {
        return this.evaluate("globalThis.testServer?.ready === true");
    }

    public askProjectServer(question: ServerQuestion, deadlineMs: number): Promise<ServerAnswer> {
        return this.evaluate(`testServer.ask(${JSON.stringify(question)}, ${deadlineMs})`);
    }

    public async runBeforePages(source: string): Promise<void> {
        await this.context.addInitScript({content: source});
    }

    public async picture(area?: ScreenArea): Promise<string> {
        return Buffer.from(await this.page.screenshot(area === undefined ? {} : {clip: area})).toString("base64");
    }

    public async click(x: number, y: number): Promise<void> {
        await this.drag([{x, y}]);
    }

    public async doubleClick(x: number, y: number): Promise<void> {
        await this.page.mouse.dblclick(x, y);
    }

    public async drag(places: readonly ScreenPlace[]): Promise<void> {
        await this.moveTo(places[0]);
        await this.page.mouse.down();
        await sleep(KEY_HOLD_MS);
        for (const place of places.slice(1)) await this.moveTo(place);
        await this.page.mouse.up();
        await sleep(KEY_HOLD_MS);
    }

    public async wheel(place: ScreenPlace, pixelsDown: number): Promise<void> {
        await this.moveTo(place);
        await this.page.mouse.wheel(0, pixelsDown);
        await sleep(KEY_HOLD_MS);
    }

    public async press({code}: PressedKey, holdMs: number = KEY_HOLD_MS): Promise<void> {
        await this.page.keyboard.down(code);
        await sleep(holdMs);
        await this.page.keyboard.up(code);
        await sleep(KEY_HOLD_MS);
    }

    public async withControl({code}: PressedKey): Promise<void> {
        await this.page.keyboard.press(`${CONTROL}+${code}`);
        await sleep(KEY_HOLD_MS);
    }

    public async type(text: string): Promise<void> {
        await this.page.keyboard.type(text, {delay: KEY_HOLD_MS});
    }

    public async answerFileQuestions(path: string): Promise<void> {
        this.pickedPath = path;
    }

    public async keepDownloadsIn(folder: string): Promise<void> {
        this.downloads = folder;
    }

    public async otherTab(): Promise<TestBrowser> {
        return new PlaywrightBrowser(this.name, this.context, this.folder, await this.context.newPage());
    }

    public async closeTab(): Promise<void> {
        await this.page.close();
    }

    public async closeOtherTabs(): Promise<void> {
        for (const page of this.context.pages()) if (page !== this.page) await page.close();
    }

    public async killed(): Promise<string> {
        const running = processesUsing(this.folder);
        for (const pid of running) process.kill(pid, "SIGKILL");
        await waitUntil(() => processesUsing(this.folder).length === 0, PROCESS_ENDS_WITHIN_MS);
        return this.folder;
    }

    public async close(): Promise<void> {
        await this.context.close();
        if (process.platform === "darwin") execFileSync("chmod", ["-R", "-N", this.folder]);
        rmSync(this.folder, {recursive: true, force: true, maxRetries: 10, retryDelay: KEY_HOLD_MS});
    }

    private async moveTo({x, y}: ScreenPlace): Promise<void> {
        await this.page.mouse.move(x, y);
        await sleep(KEY_HOLD_MS);
    }
}
