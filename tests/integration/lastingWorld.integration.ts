import {spawn, spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {Digger} from "../../demo/underworks/scripts/diggers/diggerComponents";
import {EntityQuery} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {installWorldJoining, WorldJoining, WorldJoinState} from "../../src/engine/lastingWorlds";
import {GhostOwner} from "../../src/engine/network";
import type {WebSocketConstructor} from "../../src/engine/network";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {LocalPosition} from "../../src/engine/translation";
import {buildGameServers} from "../../src/toolchain/build/gameServerBuild";
import {gameServerScriptIn, matchServersOf} from "../../src/toolchain/build/gameServerScripts";
import type {LastingWorldStatus} from "../../src/toolchain/online/worlds/lastingWorld";
import {bunExecutable, HAS_PROCESS_GROUPS, isRunning, killProcessGroup, printedPort} from "../support/childServers";
import {UNDERWORKS_PROJECT} from "../support/demoProjects";
import {expect, finishTest, log, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {PROCESS_FILE, watchedServerScript} from "../support/lastingWorlds/watchedUnderworksServer";
import {ServedSite} from "../support/servedSite";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waitUntil} from "../support/waiting";
import {WebSocketPlayer} from "../support/webSocketPlayer";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const WORKING_PROGRAM = join(__dirname, "..", "support", "lastingWorlds", "worldBesideWork.ts");
const GAME = "underworks";
const GAME_SOURCES = join(ROOT, "demo", GAME);
const WAIT_MS = 30_000;
const SAVED_MS = 2500;
const WALK_MS = 2500;
const STOP_LIMIT_MS = 7000;
const STEP_PAUSE_MS = 15;
const SAME_PLACE_UNITS = 1 / 16;
const WALKED_AT_LEAST_UNITS = 5;
const NOTICE_SECONDS = 3;
const TEST_MINUTES = 12;
const MS_PER_MINUTE = 60_000;
const LISTENING_LINE = /server listening on port (\d+)/;

const BROWSER = new MemorySaveDataStore();

interface Spot {
    readonly x: number;
    readonly y: number;
}

function originSockets(origin: string): WebSocketConstructor {
    return class extends WebSocket {
        public constructor(url: string) {
            super(url, {headers: {Origin: origin}} as unknown as string[]);
        }
    } as unknown as WebSocketConstructor;
}

class PagePlayer {
    public readonly reloads: string[] = [];
    private player!: WebSocketPlayer;

    public static async open(site: ServedSite, browser = BROWSER): Promise<PagePlayer> {
        const page = new PagePlayer(), origin = `http://127.0.0.1:${site.port}`;
        page.player = await WebSocketPlayer.start(UNDERWORKS_PROJECT, originSockets(origin), {
            site: {folderUrl: `${origin}/${GAME}/`, request: (url, init) => fetch(url, init)},
            reloadForUpdate: version => void page.reloads.push(version),
            install: world => {
                world.resources.insert(new SaveData(browser, browser.texts));
                installWorldJoining(world);
            },
        });
        return page;
    }

    public get state(): WorldJoinState {
        return this.player.world.resources.get(WorldJoining).state;
    }

    public get restartInMsOrNone(): number | undefined {
        return this.player.client.restartInMsOrNone;
    }

    public get spotOrNone(): Spot | undefined {
        const query = new EntityQuery(this.player.world, [Digger, GhostOwner, LocalPosition]);
        let spot: Spot | undefined;
        query.stream({read: {owner: GhostOwner, position: LocalPosition}}).forEach(({owner, position}) => {
            if (owner.connectionId === this.player.client.connectionId) spot = {x: position.x, y: position.y};
        });
        query.dispose();
        return spot;
    }

    public until(condition: () => boolean, limitMs = WAIT_MS): Promise<boolean> {
        return waitUntil(condition, limitMs, {step: () => this.player.step(), pollIntervalMs: STEP_PAUSE_MS});
    }

    public async pass(ms: number): Promise<void> {
        const endMs = performance.now() + ms;
        await this.until(() => performance.now() >= endMs, ms * 2);
    }

    public async walk(): Promise<Spot> {
        for (const keys of [[Key.D], [Key.S]]) {
            this.player.hold(keys);
            await this.pass(WALK_MS / 2);
        }
        this.player.hold([]);
        await this.pass(SAVED_MS);
        return this.spotOrNone!;
    }

    public isIn(): boolean {
        return this.state === WorldJoinState.Joined && this.spotOrNone !== undefined;
    }

    public leave(): void {
        this.player.leave();
    }
}

function distance(a: Spot | undefined, b: Spot | undefined): number {
    return a === undefined || b === undefined ? Number.POSITIVE_INFINITY : Math.hypot(a.x - b.x, a.y - b.y);
}

interface Deployed {
    readonly root: string;
    readonly siteFolder: string;
    readonly dataFolder: string;
    readonly notesFolder: string;
}

function online(dataFolder: string, ...args: readonly string[]): Promise<{readonly exitCode: number | null, readonly output: string}> {
    return new Promise(done => {
        const child = spawn(bunExecutable(), [CLI, "online", ...args, "--online-data", dataFolder], {cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], timeout: WAIT_MS * 2});
        let output = "";
        for (const stream of [child.stdout, child.stderr]) stream.on("data", (bytes: Buffer) => output += bytes.toString());
        child.on("close", exitCode => done({exitCode, output: output.trim()}));
    });
}

function writeServer({siteFolder, notesFolder}: Deployed, build: string): void {
    writeFileSync(gameServerScriptIn(matchServersOf(siteFolder), GAME), watchedServerScript(notesFolder, build));
}

function worldProcess({notesFolder}: Deployed): number {
    return Number(readFileSync(join(notesFolder, PROCESS_FILE), "utf8"));
}

async function checkRejoins(name: string, page: PagePlayer, before: Spot): Promise<void> {
    await page.until(() => page.state !== WorldJoinState.Joined, WAIT_MS);
    const isBack = await page.until(() => page.isIn());
    await page.pass(500);
    expect(isBack && distance(page.spotOrNone, before) < SAME_PLACE_UNITS, `${name}: the page joins again by itself and stands in the same place (${distance(page.spotOrNone, before).toFixed(3)} units away)`);
}

async function checkBuiltWorld(place: Deployed): Promise<void> {
    const site = await ServedSite.start(place.siteFolder, place.dataFolder), page = await PagePlayer.open(site);
    expect(await page.until(() => page.isIn()), `the page finds the world of its site without an address (${page.state})`);
    await page.pass(SAVED_MS);
    const status = await online(place.dataFolder, "status"), [world] = JSON.parse((await online(place.dataFolder, "--json")).output) as LastingWorldStatus[];
    expect(status.exitCode === 0 && world.healthOrNull?.players === 1 && world.healthOrNull.saveFailureOrNull === null, `one short command shows how it does: ${status.output}`);
    expect(existsSync(join(place.dataFolder, "worlds", GAME, "world.sqlite")), "the built server saves its world");
    page.leave();
    expect(await site.stop("SIGTERM") === "SIGTERM", "the site with the built world ends on the first SIGTERM");
}

async function checkCrashAndStop(place: Deployed, site: ServedSite, page: PagePlayer): Promise<Spot> {
    expect(await page.until(() => page.isIn()), "a player joins the world");
    const start = page.spotOrNone!, spot = await page.walk();
    expect(distance(start, spot) > WALKED_AT_LEAST_UNITS, `and walks ${distance(start, spot).toFixed(1)} units`);
    process.kill(worldProcess(place), "SIGKILL");
    await checkRejoins("kill -9 of the world", page, spot);
    expect(site.output.includes(`THE WORLD OF ${GAME} DOES NOT RUN: it was ended by SIGKILL. It starts again in 1 s.`), "the log of the site says what happened");
    const stopped = worldProcess(place);
    process.kill(stopped, "SIGINT");
    await page.pass(500);
    expect(isRunning(stopped) && page.isIn(), "Ctrl+C in the terminal of the site leaves it to the site to stop the world");
    process.kill(stopped, "SIGTERM");
    expect(await page.until(() => !isRunning(stopped), STOP_LIMIT_MS) && site.output.includes("The world was saved."), "a world that gets SIGTERM itself saves and ends");
    await checkRejoins("SIGTERM of the world", page, spot);
    return spot;
}

async function checkUpdate(place: Deployed, page: PagePlayer): Promise<void> {
    writeServer(place, "a newer build");
    const before = await online(place.dataFolder);
    expect(before.output.includes("its files on the disk are newer"), "the status says that newer files wait");
    const restarting = online(place.dataFolder, "restart", GAME, "--in", String(NOTICE_SECONDS));
    expect(await page.until(() => page.restartInMsOrNone !== undefined) && page.restartInMsOrNone! <= NOTICE_SECONDS * 1000, `the players are told ${NOTICE_SECONDS} s before`);
    await page.until(() => page.reloads.length > 0);
    const {exitCode, output} = await restarting;
    expect(exitCode === 0, `the restart ends when the new world runs: ${output}`);
    await page.pass(SAVED_MS * 2);
    expect(page.reloads.length > 0 && new Set(page.reloads).size === 1 && page.state === WorldJoinState.Outdated, `the old page asks for a reload, always for the same version (${new Set(page.reloads).size})`);
}

function copyBuild(from: string, to: string, ...options: readonly string[]): void {
    const {status, stderr} = spawnSync("rsync", ["-a", "--delete", ...options, `${from}/`, `${to}/`], {encoding: "utf8", timeout: WAIT_MS});
    if (status !== 0) throw new Error(`rsync failed: ${stderr}`);
}

async function checkDeploys(place: Deployed, site: ServedSite, spot: Spot): Promise<void> {
    if (Bun.which("rsync") === null) {
        log("skipped the deploys: rsync is not installed");
        return;
    }
    const next = `${place.root}-next`;
    cpSync(join(place.root, "dist"), join(next, "dist"), {recursive: true});
    writeServer({...place, siteFolder: join(next, "dist", "web-prod")}, "a build that is copied over");
    const old = await PagePlayer.open(site);
    await old.until(() => old.isIn());
    expect(distance(old.spotOrNone, spot) < SAME_PLACE_UNITS, "a reloaded page stands in the same place after the update");
    await online(place.dataFolder, "stop");
    copyBuild(next, place.root, "--exclude", ".jsengine");
    await online(place.dataFolder, "restart");
    expect(await old.until(() => old.reloads.length > 0), "after a build was copied over with rsync --delete the old page asks for a reload");
    old.leave();
    const page = await PagePlayer.open(site);
    await page.until(() => page.isIn());
    expect(distance(page.spotOrNone, spot) < SAME_PLACE_UNITS, "and the new one stands in the same place");
    const file = join(place.dataFolder, "worlds", GAME, "world.sqlite");
    copyBuild(next, place.root);
    expect(!existsSync(file), "without --exclude .jsengine the copy deletes the saved world");
    const moved = await page.walk();
    expect(existsSync(file), "a running world writes itself again as soon as something changes");
    process.kill(worldProcess(place), "SIGKILL");
    await checkRejoins("kill -9 after that", page, moved);
    page.leave();
}

async function checkSiteStops(place: Deployed, site: ServedSite): Promise<void> {
    const page = await PagePlayer.open(site);
    await page.until(() => page.isIn());
    const spot = await page.walk(), world = worldProcess(place), startedMs = performance.now();
    await site.stop("SIGTERM");
    expect(!isRunning(world) && performance.now() - startedMs < STOP_LIMIT_MS, `SIGTERM of the site ends its world too (${Math.round(performance.now() - startedMs)} ms)`);
    page.leave();
    const again = await ServedSite.start(place.siteFolder, place.dataFolder, site.port), nextPage = await PagePlayer.open(again);
    await nextPage.until(() => nextPage.isIn());
    expect(distance(nextPage.spotOrNone, spot) < SAME_PLACE_UNITS, "after the next start of the site the player stands in the same place");
    const lastWorld = worldProcess(place);
    await again.stop("SIGKILL");
    expect(await waitUntil(() => !isRunning(lastWorld), STOP_LIMIT_MS), "kill -9 of the site leaves no world behind");
    nextPage.leave();
}

function endOf(child: ChildProcess): Promise<boolean> {
    let hasEnded = child.exitCode !== null || child.signalCode !== null;
    child.once("exit", () => hasEnded = true);
    return waitUntil(() => hasEnded, STOP_LIMIT_MS);
}

async function checkOwnServer(folder: string): Promise<void> {
    const saved = join(folder, "own-server"), child = spawn(bunExecutable(), [CLI, "run", "--target", "server", "--project", GAME_SOURCES, "--port", "0"], {cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], detached: HAS_PROCESS_GROUPS, env: {...process.env, BUN_FEATURE_FLAG_NO_ORPHANS: undefined, JSENGINE_SAVED_WORLD: saved}});
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (bytes: Buffer) => output += bytes.toString());
    try {
        const port = await printedPort(child, LISTENING_LINE, WAIT_MS);
        expect(port !== undefined && existsSync(join(saved, "world.sqlite")), `jsengine run --target server with JSENGINE_SAVED_WORLD keeps its world (port ${port})`);
        const ending = endOf(child);
        killProcessGroup(child);
        expect(await ending && await waitUntil(() => output.includes("The world was saved."), STOP_LIMIT_MS), `and saves it on SIGTERM (ended by ${child.signalCode ?? child.exitCode}): ${output.trim().split("\n").slice(-3).join(" | ")}`);
    } finally {
        killProcessGroup(child, "SIGKILL");
    }
}

async function checkWorkingProgram(): Promise<void> {
    const child = spawn(bunExecutable(), [WORKING_PROGRAM], {stdio: ["ignore", "pipe", "inherit"]});
    await new Promise(working => child.stdout.once("data", working));
    const ending = endOf(child);
    child.kill("SIGTERM");
    expect(await ending && child.signalCode === "SIGTERM", `a program that runs a world beside other work ends on the first SIGTERM (${child.signalCode})`);
    child.kill("SIGKILL");
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    setTimeout(() => {
        console.error(`FAIL stopped: it ran into its limit of ${TEST_MINUTES} minutes`);
        process.exit(1);
    }, TEST_MINUTES * MS_PER_MINUTE).unref();
    await checkWorkingProgram();
    await inTemporaryFolder("jsengine-lasting-world-", async folder => {
        const root = join(folder, "server"), siteFolder = join(root, "dist", "web-prod"), place: Deployed = {root, siteFolder, dataFolder: join(root, ".jsengine", "online"), notesFolder: folder};
        mkdirSync(siteFolder, {recursive: true});
        cpSync(GAME_SOURCES, join(siteFolder, GAME), {recursive: true});
        await buildGameServers(GAME_SOURCES, matchServersOf(siteFolder));
        await checkOwnServer(folder);
        await checkBuiltWorld(place);
        renameSync(join(place.dataFolder, "worlds"), join(folder, "built-worlds"));
        writeServer(place, "the first build");
        const site = await ServedSite.start(siteFolder, place.dataFolder), page = await PagePlayer.open(site);
        const spot = await checkCrashAndStop(place, site, page);
        await checkUpdate(place, page);
        page.leave();
        await checkDeploys(place, site, spot);
        await checkSiteStops(place, site);
        rmSync(join(folder, "built-worlds"), {recursive: true, force: true});
    });
    finishTest("lasting world integration test");
}

void main();
