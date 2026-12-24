import {cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join} from "path";
import {newOwnerKeyValue, OwnerKey} from "../src/editor/desktop";
import {OWNER_KEY_NEEDED} from "../src/editor/desktop/projectServer";
import {ownerHeaders, ownerRightsOf} from "../src/editor/project/ownerRights";
import {HTTP_FORBIDDEN} from "../src/editor/project/projectServerApi";
import {electronEnvironment} from "../src/toolchain/build/windowBuild";
import {builtProjectSite, projectPagePath} from "../src/toolchain/projectSites";
import {CLI_ENTRY, REPO_ROOT, WEB_DIST} from "../src/toolchain/repoPaths";
import {OWNER_KEY_FILE, ownerKeyFolder} from "../src/toolchain/serve/keptOwnerKey";
import {expect, finishTest, log, skipFile} from "../tests/support/integrationReport";
import {waitUntil} from "../tests/support/waiting";
import type {AttackPlace, AttackReport} from "./ownerKey/attack";
import {CONTROL_FLAG, EDITOR_FLAG, GAME_FLAG, KEY_PART_FLAG, PAGE_REPORT_PATH, REPORT_PATH, WISH_PATH} from "./ownerKey/attackWishes";
import type {AttackerWish, PageAttackReport} from "./ownerKey/attackWishes";
import {xDisplayWithWindowManagerFor} from "./uiBackends/xDisplay";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_OK = 200;
const OPENED_BY_ADDRESS = {"Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"};
const KEY_PART_LENGTH = 16;
const PROJECT_PREFIX = "owner-key-attack-";
const PROJECT_NAME = "Owner Key Attack";
const START_SCENE = "scenes/main.scene.json";
const EMPTY_SCENE = {format: "jsengine-scene", version: 3, entities: []};
const ATTACK_SOURCES = join(__dirname, "ownerKey");
const ATTACK_SCRIPTS: readonly string[] = ["attack.ts"];
const WINDOWS_ENTRY = join(ATTACK_SOURCES, "attackWindows.ts");
const NO_SANDBOX_SWITCH = "--no-sandbox";
const EDITOR_ADDRESS = /open (http:\S+) in a browser/;
const SERVER_TIMEOUT_MS = 180_000;
const REPORT_TIMEOUT_MS = 40_000;
const PLACES: readonly AttackPlace[] = ["game", "editing", "play"];
const TEST_NAME = "owner key";

class Attackers {
    public readonly reports = new Map<AttackPlace, AttackReport>();
    public pageReport: PageAttackReport | undefined;
    public wish: AttackerWish = "wait";
    private readonly server = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: request => this.answer(request)});

    public get url(): string {
        return `http://${LOOPBACK}:${this.server.port}`;
    }

    public stop(): void {
        void this.server.stop(true);
    }

    private async answer(request: Request): Promise<Response> {
        const {pathname} = new URL(request.url), headers = {"Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin"};
        if (pathname === WISH_PATH) return Response.json(this.wish, {headers});
        const body = await request.json();
        if (pathname === PAGE_REPORT_PATH) this.pageReport = body as PageAttackReport;
        else if (pathname === REPORT_PATH) this.reports.set((body as AttackReport).place, body as AttackReport);
        return new Response(null, {headers});
    }
}

function freePort(): number {
    const probe = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: () => new Response()}), {port} = probe;
    void probe.stop(true);
    return port!;
}

function writeProject(folder: string, target: Readonly<Record<string, string>>): void {
    writeFileSync(join(folder, "jsengine.project.json"), JSON.stringify({name: PROJECT_NAME, startScene: START_SCENE}));
    mkdirSync(join(folder, dirname(START_SCENE)));
    writeFileSync(join(folder, START_SCENE), JSON.stringify(EMPTY_SCENE));
    mkdirSync(join(folder, "scripts"));
    for (const script of ATTACK_SCRIPTS) cpSync(join(ATTACK_SOURCES, script), join(folder, "scripts", script));
    writeFileSync(join(folder, "scripts", "attackTarget.ts"), Object.entries(target).map(([name, value]) => `export const ${name}: string = ${JSON.stringify(value)};\n`).join(""));
}

class Printed {
    public text = "";

    public async follow(stream: ReadableStream<Uint8Array>): Promise<void> {
        for await (const chunk of stream) this.text += new TextDecoder().decode(chunk);
    }
}

async function checkPlace(place: AttackPlace, report: AttackReport | undefined): Promise<void> {
    if (report === undefined) return expect(false, `${place}: the project's code attacked and reported`);
    const refused = report.guarded.filter(({status, text}) => status === HTTP_FORBIDDEN && text === JSON.stringify({error: OWNER_KEY_NEEDED}));
    const others = report.guarded.filter(answer => !refused.includes(answer));
    expect(refused.length > 0 && others.length === 0, `${place}: all ${report.guarded.length} guarded requests get the same refusal (${JSON.stringify(others)})`);
    expect(report.plantFoundAt.length > 0, `${place}: the search finds a key that is planted where the code can reach it (${report.plantFoundAt.join(", ")})`);
    expect(report.keyFoundAt.length === 0, `${place}: none of ${report.searched} values the code can reach holds the key (${report.keyFoundAt.join(", ")})`);
    if (place !== "game") expect(report.ownFileText === "written by the project", `${place}: the project still writes and reads its own files (${JSON.stringify(report.ownFileText)})`);
}

function checkPage(report: PageAttackReport | undefined): void {
    expect(report !== undefined && report.problem === "", `a script in the game's page attacked and reported (${report?.problem ?? "no report"})`);
    if (report === undefined) return;
    for (const {way, loaded, hasKey} of report.seen) expect(loaded && !hasKey, `the editor's page has no key when a script of the game's page has it ${way}${loaded ? "" : " (it did not load)"}`);
    expect(!report.keptHasKey, "no cookie, storage or address the game's page can read holds the key");
    expect(!report.ownersPageHasKey, "the owner's page holds the key no longer once it has started");
}

async function ownerIsServed(site: string, key: OwnerKey, folder: string): Promise<boolean> {
    const response = await fetch(`${site}__project/browse?path=${encodeURIComponent(folder)}`, {headers: ownerHeaders(ownerRightsOf(key.value))});
    return response.status === HTTP_OK;
}

async function ownersPageHolds(editorPage: string, keyPart: string): Promise<boolean> {
    return (await (await fetch(editorPage, {headers: OPENED_BY_ADDRESS})).text()).includes(keyPart);
}

async function verify(folder: string, displayOrNone: string | undefined): Promise<void> {
    const key = new OwnerKey(newOwnerKeyValue()), keyPart = key.value.slice(0, KEY_PART_LENGTH), attackers = new Attackers();
    const runtimeFolder = join(folder, "..", `${PROJECT_PREFIX}runtime-${process.pid}`), port = freePort(), site = `http://localhost:${port}/`;
    const environment = {...process.env, PORT: String(port), XDG_RUNTIME_DIR: runtimeFolder, XDG_STATE_HOME: runtimeFolder, PATH: dirname(process.execPath)};
    const keyFolder = ownerKeyFolder({...process.env, XDG_RUNTIME_DIR: runtimeFolder});
    mkdirSync(keyFolder, {recursive: true});
    writeFileSync(join(keyFolder, OWNER_KEY_FILE), key.value);
    writeProject(folder, {REPORT_URL: attackers.url + REPORT_PATH, KEY_PART_BACKWARDS: [...keyPart].reverse().join(""), OTHER_FOLDER: REPO_ROOT});
    const build = Bun.spawnSync([process.execPath, CLI_ENTRY, "build", "--target", "web", "--project", folder], {env: environment, cwd: REPO_ROOT, stdout: "ignore", stderr: "inherit"});
    expect(build.exitCode === 0, "the attacking game is exported for the web");
    const server = Bun.spawn([process.execPath, CLI_ENTRY, "edit", "--target", "web", "--backend", "pixels", "--project", folder], {env: environment, cwd: REPO_ROOT, stdout: "pipe", stderr: "inherit"});
    const windowsFolder = mkdtempSync(join(tmpdir(), PROJECT_PREFIX)), printed = new Printed();
    let windows: ReturnType<typeof Bun.spawn> | undefined;
    try {
        void printed.follow(server.stdout);
        await waitUntil(() => EDITOR_ADDRESS.test(printed.text), SERVER_TIMEOUT_MS);
        const editorAddress = EDITOR_ADDRESS.exec(printed.text)?.[1];
        if (editorAddress === undefined) return expect(false, `the editor is served (${printed.text})`);
        const main = await Bun.build({entrypoints: [WINDOWS_ENTRY], target: "node", format: "cjs", external: ["electron"]});
        writeFileSync(join(windowsFolder, "main.js"), await main.outputs[0].text());
        windows = Bun.spawn([require("electron") as string, join(windowsFolder, "main.js"), NO_SANDBOX_SWITCH, `--user-data-dir=${windowsFolder}`, CONTROL_FLAG + attackers.url, EDITOR_FLAG + editorAddress, GAME_FLAG + site + projectPagePath(folder, "pixels"), KEY_PART_FLAG + keyPart], {
            env: {...electronEnvironment(), ...(displayOrNone === undefined ? {} : {DISPLAY: displayOrNone})}, stdout: "ignore", stderr: "ignore",
        });
        expect(await ownerIsServed(site, key, folder), "the server answers the same requests when they carry the key");
        expect(await ownersPageHolds(editorAddress, keyPart), "the editor's page opened at its address is given the key");
        await waitUntil(() => attackers.reports.has("editing"), REPORT_TIMEOUT_MS);
        attackers.wish = "play";
        await waitUntil(() => attackers.reports.has("play") && attackers.reports.has("game"), REPORT_TIMEOUT_MS);
        attackers.wish = "attackAsPage";
        await waitUntil(() => attackers.pageReport !== undefined, REPORT_TIMEOUT_MS);
        for (const place of PLACES) await checkPlace(place, attackers.reports.get(place));
        checkPage(attackers.pageReport);
    } finally {
        windows?.kill();
        server.kill();
        await Promise.all([windows?.exited, server.exited]);
        attackers.stop();
        for (const written of [windowsFolder, runtimeFolder, builtProjectSite(WEB_DIST, folder)]) rmSync(written, {recursive: true, force: true});
    }
}

async function main(): Promise<void> {
    const display = await xDisplayWithWindowManagerFor(process.env.DISPLAY);
    if ("skipReason" in display) return skipFile(display.skipReason);
    log(`owner key attacks on ${display.description}`);
    const parent = join(REPO_ROOT, "dist");
    mkdirSync(parent, {recursive: true});
    const folder = mkdtempSync(join(parent, PROJECT_PREFIX));
    try {
        await verify(folder, display.nameOrNone);
    } finally {
        display.stop();
        rmSync(folder, {recursive: true, force: true});
    }
    finishTest(TEST_NAME);
}

void main();
