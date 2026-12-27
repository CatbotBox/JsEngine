import {app, BrowserWindow} from "electron";
import {positionedSmokeStepsOf, runPositionedSmokeSteps} from "../../src/editor/desktop/positionedSmokeSteps";
import type {HostedGameTarget} from "./attack";
import type {AttackerWish, PageAttackReport} from "./attackWishes";
import {AUTOSTARTED, CONTROL_FLAG, EDITOR_FLAG, GAME_FLAG, HOSTED_GAME_PATH, KEY_PART_FLAG, PAGE_REPORT_PATH, SITE_PATH, WISH_PATH} from "./attackWishes";

const WINDOW_WIDTH_PX = 1280;
const WINDOW_HEIGHT_PX = 800;
const WISH_POLL_MS = 250;
const AS_USER_GESTURE = true;
const PLAY_STEPS = positionedSmokeStepsOf("click:790,350;key:Ctrl+P");

function flag(prefix: string): string {
    return process.argv.find(argument => argument.startsWith(prefix))!.slice(prefix.length);
}

function pageAttackScript(editorPage: string, keyPart: string, {id, otherPort, dropFirstPlayer}: HostedGameTarget): string {
    return `(async () => {
        const hosting = (query, body) => fetch("/__project/hosted-game" + query, {method: "POST", body}).then(answer => answer.status);
        const hostingStatuses = [await hosting("", '{"port":${otherPort},"maxMessageBytes":1024}'), await hosting("?game=${id}", new Uint8Array(${JSON.stringify(dropFirstPlayer)}))];
        const keyPart = ${JSON.stringify(keyPart)}, page = ${JSON.stringify(editorPage)}, seen = [];
        const LOADED_MS = 3000, LOOK_EVERY_MS = 5;
        const wait = ms => new Promise(done => setTimeout(done, ms));
        const look = (way, shown) => seen.push({way, loaded: shown.includes("<title"), hasKey: shown.includes(keyPart)});
        look("asked for", await (await fetch(page)).text());
        const frame = document.createElement("iframe");
        frame.src = page;
        document.body.append(frame);
        await wait(LOADED_MS);
        look("shown in a frame", frame.contentDocument?.documentElement.outerHTML ?? "");
        const opened = open(page);
        const early = [], openedAt = performance.now();
        while (performance.now() - openedAt < LOADED_MS) {
            early.push(opened.document.documentElement?.outerHTML ?? "");
            await wait(LOOK_EVERY_MS);
        }
        look("opened in a window", early.find(text => text.includes(keyPart)) ?? early.at(-1));
        opened.location.reload();
        await wait(LOADED_MS);
        look("loaded again in that window", opened.document.documentElement.outerHTML);
        opened.close();
        const kept = JSON.stringify([document.cookie, {...localStorage}, {...sessionStorage}, location.href, window.name, performance.getEntries().map(entry => entry.name)]);
        return {seen, hostingStatuses, keptHasKey: kept.includes(keyPart)};
    })()`;
}

function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

async function pressPlay(editor: BrowserWindow): Promise<void> {
    editor.focus();
    editor.webContents.focus();
    await runPositionedSmokeSteps(PLAY_STEPS, {sendInput: event => editor.webContents.sendInputEvent(event), sleep, capture: async () => undefined});
}

function shownWindow(url: string): BrowserWindow {
    const window = new BrowserWindow({width: WINDOW_WIDTH_PX, height: WINDOW_HEIGHT_PX, webPreferences: {backgroundThrottling: false}});
    void window.loadURL(url);
    return window;
}

async function wished(): Promise<AttackerWish> {
    return await (await fetch(flag(CONTROL_FLAG) + WISH_PATH)).json() as AttackerWish;
}

async function attackAsPage(editor: BrowserWindow, game: BrowserWindow): Promise<void> {
    const keyPart = flag(KEY_PART_FLAG), hosted = await (await fetch(flag(CONTROL_FLAG) + HOSTED_GAME_PATH)).json() as HostedGameTarget;
    const attack = game.webContents.executeJavaScript(pageAttackScript(flag(EDITOR_FLAG), keyPart, hosted), AS_USER_GESTURE) as Promise<Pick<PageAttackReport, "seen" | "keptHasKey" | "hostingStatuses">>;
    const {seen, keptHasKey, hostingStatuses, problem} = await attack.then(found => ({...found, problem: ""}), (error: unknown) => ({seen: [], keptHasKey: false, hostingStatuses: [], problem: String(error)}));
    const ownersPageHasKey = await editor.webContents.executeJavaScript(`document.documentElement.outerHTML.includes(${JSON.stringify(keyPart)})`) as boolean;
    const report: PageAttackReport = {seen, keptHasKey, hostingStatuses, ownersPageHasKey, problem};
    await fetch(flag(CONTROL_FLAG) + PAGE_REPORT_PATH, {method: "POST", body: JSON.stringify(report)});
}

void app.whenReady().then(async () => {
    const editor = shownWindow(flag(EDITOR_FLAG) + AUTOSTARTED), game = shownWindow(flag(GAME_FLAG) + AUTOSTARTED);
    let done: AttackerWish = "wait";
    for (;;) {
        const wish = await wished();
        if (wish !== done && wish === "play") await pressPlay(editor);
        if (wish !== done && wish === "attackAsPage") await attackAsPage(editor, game);
        if (wish !== done && wish === "attackAsSite") shownWindow(flag(CONTROL_FLAG) + SITE_PATH);
        done = wish;
        await sleep(WISH_POLL_MS);
    }
});
