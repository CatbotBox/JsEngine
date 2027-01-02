import {FETCH_RELAY_MESSAGE_TYPE} from "../../../src/editor/project/fetchRelayProtocol";
import type {LibraryProject, ProjectLibrary} from "../../../src/editor/project/projectLibraryApi";
import {sleep} from "../waiting";
import type {Chromium, PressedKey, ScreenArea} from "./chromium";

export interface ServerAnswer {
    readonly ok: boolean;
    readonly text: string;
}

const CONTROL_KEY = 2;
const KEPT_PROJECTS = `(async () => {
    if (!(await indexedDB.databases()).some(({name}) => name === "jsengine-projects")) return [];
    return await new Promise((done, fail) => {
        const opening = indexedDB.open("jsengine-projects");
        opening.onerror = () => fail(opening.error);
        opening.onsuccess = () => {
            const all = opening.result.transaction("projects").objectStore("projects").getAll();
            all.onsuccess = () => { opening.result.close(); done(all.result.sort((a, b) => b.changedAtMs - a.changedAtMs)); };
        };
    });
})()`;
const PROJECTS_IN_VIEW = 5;
const SETTLE_MS = 400;
const STILL_PICTURES = 3;
const PICTURE_INTERVAL_MS = 120;
const START_SCREEN_MS = 1500;
const DEADLINE_MS = 40_000;
const ANSWER_DEADLINE_MS = 10_000;
const FIRST_ANSWER_DEADLINE_MS = 500;
const SERVER_SCRIPT = "/inPage/projectServer.worker.js";
export const GAME_VIEW: ScreenArea = {x: 650, y: 84, width: 436, height: 456};
export const SCENE_VIEW: ScreenArea = {x: 222, y: 108, width: 420, height: 432};
export const PLAY_BUTTON = {x: 737, y: 41};
export const STOP_BUTTON = {x: 706, y: 41};
export type ProjectButton = "open" | "rename" | "duplicate" | "export" | "delete";
const PROJECT_BUTTONS_X: Readonly<Record<ProjectButton, number>> = {open: 565, rename: 712, duplicate: 786, export: 855, delete: 916};
const VIEW_HEIGHT = 763, START_SCREEN_REST_HEIGHT = 300, KEPT_SCREEN_REST_HEIGHT = 263, FIRST_PROJECT_Y = 87, PROJECT_ROW_HEIGHT = 61.4, IMPORT_X = 600;
const HIERARCHY_X = 50, FIRST_HIERARCHY_ROW_Y = 171, HIERARCHY_ROW_HEIGHT = 20.9;
export const PLAYER_ROW = 1;
export const POSITION_X_FIELD = {x: 1231, y: 170};
export const MOVED_TO = "5";
const KEY_A: PressedKey = {key: "a", code: "KeyA", keyCode: 65};
const KEY_S: PressedKey = {key: "s", code: "KeyS", keyCode: 83};
const ENTER: PressedKey = {key: "Enter", code: "Enter", keyCode: 13};

export class EditorPage {
    private projectPrefix = "";
    private lastRequest = 0;

    public constructor(private readonly browser: Chromium, private readonly site: string) {
    }

    public async open(project: string, backend: string): Promise<number> {
        await this.browser.open("about:blank");
        await sleep(SETTLE_MS);
        const started = performance.now();
        await this.browser.open(`${this.site}/app/?backend=${backend}&project=${project}`);
        await this.until(async () => this.browser.workerAt(SERVER_SCRIPT) !== undefined);
        const empty = await this.browser.picture(GAME_VIEW);
        await this.until(async () => {
            this.useProject(await this.idOf(project));
            return (await this.ask("GET", "latest-build", undefined, FIRST_ANSWER_DEADLINE_MS)).ok;
        });
        await this.changesFrom(GAME_VIEW, empty);
        await this.stillPicture(GAME_VIEW);
        return performance.now() - started;
    }

    public async until(condition: () => Promise<boolean>, deadlineMs: number = DEADLINE_MS): Promise<boolean> {
        const deadline = performance.now() + deadlineMs;
        while (performance.now() < deadline) {
            if (await condition().catch(() => false)) return true;
            await sleep(PICTURE_INTERVAL_MS);
        }
        return false;
    }

    public async stillPicture(area: ScreenArea): Promise<string> {
        let last = "", same = 0;
        await this.until(async () => {
            const picture = await this.browser.picture(area);
            same = picture === last ? same + 1 : 1;
            last = picture;
            return same >= STILL_PICTURES;
        });
        return last;
    }

    public async changesFrom(area: ScreenArea, picture: string, deadlineMs?: number): Promise<boolean> {
        return await this.until(async () => await this.browser.picture(area) !== picture, deadlineMs);
    }

    public async idOf(project: string): Promise<string> {
        const projects = await this.browser.evaluate<readonly LibraryProject[]>(KEPT_PROJECTS);
        const found = projects.find(({id, copiedExample}) => id === project || copiedExample === project);
        if (found === undefined) throw new Error(`there is no project ${project}`);
        return found.id;
    }

    public async askLibrary(action: string, body?: Readonly<Record<string, string>>): Promise<ServerAnswer> {
        return await this.askServer(body === undefined ? "GET" : "POST", `/__project/library${action}`, body === undefined ? undefined : JSON.stringify(body), ANSWER_DEADLINE_MS);
    }

    public async library(): Promise<ProjectLibrary> {
        return JSON.parse((await this.askLibrary("")).text) as ProjectLibrary;
    }

    public async projects(): Promise<readonly LibraryProject[]> {
        return (await this.library()).projects;
    }

    public async start(query: string = ""): Promise<void> {
        await this.browser.open("about:blank");
        await sleep(SETTLE_MS);
        await this.browser.open(`${this.site}/app/?backend=pixels${query}`);
        await this.until(async () => this.browser.workerAt(SERVER_SCRIPT) !== undefined);
        await sleep(START_SCREEN_MS);
    }

    public async clickProjectButton(row: number, button: ProjectButton): Promise<void> {
        await this.browser.click(PROJECT_BUTTONS_X[button], await this.startScreenTop() + FIRST_PROJECT_Y + row * PROJECT_ROW_HEIGHT);
        await sleep(SETTLE_MS);
    }

    public async clickImport(): Promise<void> {
        await this.browser.click(IMPORT_X, await this.startScreenTop() + FIRST_PROJECT_Y + await this.shownProjects() * PROJECT_ROW_HEIGHT);
    }

    private async shownProjects(): Promise<number> {
        return Math.min((await this.projects()).length, PROJECTS_IN_VIEW);
    }

    private async startScreenTop(): Promise<number> {
        const {projects, storage} = await this.library(), rest = storage.keptByBrowser ? KEPT_SCREEN_REST_HEIGHT : START_SCREEN_REST_HEIGHT;
        return (VIEW_HEIGHT - rest - Math.min(projects.length, PROJECTS_IN_VIEW) * PROJECT_ROW_HEIGHT) / 2;
    }

    public async chooseToLook(): Promise<void> {
        await this.browser.press(ENTER);
        await sleep(SETTLE_MS);
    }

    public async forgetProject(id: string): Promise<void> {
        await this.start();
        for (const project of await this.projects()) if (project.id === id || project.copiedExample === id) await this.askLibrary("/delete", {id: project.id});
    }

    public useProject(project: string): void {
        this.projectPrefix = `/__project/${project}/`;
    }

    public async ask(method: string, route: string, body?: string, deadlineMs: number = ANSWER_DEADLINE_MS): Promise<ServerAnswer> {
        return await this.askServer(method, this.projectPrefix + route, body, deadlineMs);
    }

    private async askServer(method: string, url: string, body: string | undefined, deadlineMs: number): Promise<ServerAnswer> {
        const worker = this.browser.workerAt(SERVER_SCRIPT);
        if (worker === undefined) throw new Error("the page has no project server");
        const request = {type: FETCH_RELAY_MESSAGE_TYPE, kind: "request", requestId: -++this.lastRequest, url, init: {method, body}};
        return await this.browser.evaluate<ServerAnswer>(`new Promise(done => {
            const post = self.postMessage, decoder = new TextDecoder(), request = ${JSON.stringify(request)};
            let ok = false, text = "";
            self.postMessage = (message, transfer) => {
                if (message.requestId !== request.requestId) return post.call(self, message, transfer);
                if (message.kind === "head") ok = message.ok;
                if (message.kind === "chunk") text += decoder.decode(message.bytes, {stream: true});
                if (message.kind !== "end" && message.kind !== "failed") return;
                self.postMessage = post;
                done({ok, text});
            };
            setTimeout(() => done({ok, text: "no answer"}), ${deadlineMs});
            self.dispatchEvent(new MessageEvent("message", {data: request}));
        })`, worker);
    }

    public async fileText(path: string): Promise<string> {
        return (await this.ask("GET", `file/${path}`)).text;
    }

    public async replaceInFile(path: string, before: string, after: string): Promise<void> {
        const text = await this.fileText(path);
        if (!text.includes(before)) throw new Error(`${path} does not contain ${before}`);
        const answer = await this.ask("PUT", `file/${path}`, text.replace(before, after));
        if (!answer.ok) throw new Error(answer.text);
    }

    public async selectRow(index: number): Promise<void> {
        await this.browser.click(HIERARCHY_X, FIRST_HIERARCHY_ROW_Y + index * HIERARCHY_ROW_HEIGHT);
        await sleep(SETTLE_MS);
    }

    public async typeInto(x: number, y: number, text: string): Promise<void> {
        await this.browser.click(x, y);
        await this.browser.shortcut(KEY_A, CONTROL_KEY);
        await this.browser.type(text);
        await this.browser.press(ENTER);
        await sleep(SETTLE_MS);
    }

    public async movePlayer(): Promise<void> {
        await this.selectRow(PLAYER_ROW);
        await this.typeInto(POSITION_X_FIELD.x, POSITION_X_FIELD.y, MOVED_TO);
    }

    public async save(): Promise<void> {
        await this.browser.shortcut(KEY_S, CONTROL_KEY);
        await sleep(SETTLE_MS);
    }

    public async play(): Promise<void> {
        await this.browser.click(PLAY_BUTTON.x, PLAY_BUTTON.y);
        await sleep(SETTLE_MS);
    }

    public async stop(): Promise<void> {
        await this.browser.click(STOP_BUTTON.x, STOP_BUTTON.y);
        await sleep(SETTLE_MS);
    }
}
