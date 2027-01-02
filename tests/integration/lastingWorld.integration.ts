import {spawn, spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "fs";
import {connect} from "net";
import {networkInterfaces} from "os";
import {join, resolve} from "path";
import {ItemId} from "../../demo/mmo/scripts/belongings/itemNames";
import {Digger} from "../../demo/mmo/scripts/diggers/diggerComponents";
import {EntityQuery} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {ItemContainer} from "../../src/engine/items";
import {installWorldJoining, WorldJoining, WorldJoinState} from "../../src/engine/lastingWorlds";
import {GhostOwner} from "../../src/engine/network";
import type {WebSocketConstructor} from "../../src/engine/network";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {TileMap} from "../../src/engine/tileMaps";
import {LocalPosition} from "../../src/engine/translation";
import {serverOnlyFolderOf} from "../../src/hosts/server";
import {buildGameServers} from "../../src/toolchain/build/gameServerBuild";
import {gameServerScriptIn, matchServersOf} from "../../src/toolchain/build/gameServerScripts";
import {buildWebSite} from "../../src/toolchain/build/webBuild";
import {webDistOf} from "../../src/toolchain/repoPaths";
import type {LastingWorldStatus} from "../../src/toolchain/online/worlds/lastingWorld";
import {bunExecutable, HAS_PROCESS_GROUPS, isRunning, killProcessGroup, printedPort} from "../support/childServers";
import {MMO_PROJECT} from "../support/demoProjects";
import {expect, finishTest, log, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {CRAFT_FILE, CRAFT_SCRAP, ITEMS_FILE, MAP_FILE, PROCESS_FILE, SOFT_ROCK, watchedServerScript} from "../support/lastingWorlds/watchedMmoServer";
import type {SeenItems, SeenMap} from "../support/lastingWorlds/watchedMmoServer";
import {ServedSite} from "../support/servedSite";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waitUntil} from "../support/waiting";
import {WebSocketPlayer} from "../support/webSocketPlayer";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const WORKING_PROGRAM = join(__dirname, "..", "support", "lastingWorlds", "worldBesideWork.ts");
const GAME = "mmo";
const GAME_SOURCES = join(ROOT, "demo", GAME);
const WAIT_MS = 30_000;
const SAVED_MS = 2500;
const WALK_MS = 2500;
const STOP_LIMIT_MS = 7000;
const STEP_PAUSE_MS = 15;
const SAME_PLACE_UNITS = 1 / 16;
const WALKED_AT_LEAST_UNITS = 5;
const NOTICE_SECONDS = 3;
const PLATE = "plate";
const SCRAP_EACH_PLATE = 5;
const CRASH_AFTER_MS = [1100, 2300, 3100, 4000, 5200];
const TEST_MINUTES = 12;
const MS_PER_MINUTE = 60_000;
const SCENE_FILE = join("scenes", "land.scene.json");
const DUG_FLOOR = "underFloor";
const MAP_TILES = 400;
const FEWEST_SENT_PIECES = 10;
const MAP_TEXT_LETTERS = 48;
const FEWEST_KINDS_IN_MAP_TEXT = 3;
const PROD = true;
const NOT_FOUND = 404;
const DATA_TEXT = /\.(json|js|html|css|txt|map)$/;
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
    private walks = 0;

    public static async open(site: ServedSite, browser = BROWSER): Promise<PagePlayer> {
        const page = new PagePlayer(), origin = `http://127.0.0.1:${site.port}`;
        page.player = await WebSocketPlayer.start(MMO_PROJECT, originSockets(origin), {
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

    public countOf(item: string): number {
        const query = new EntityQuery(this.player.world, [Digger, GhostOwner, ItemContainer]);
        let count = 0;
        query.stream({read: {owner: GhostOwner, bag: ItemContainer}}).forEach(({owner, bag}) => {
            if (owner.connectionId === this.player.client.connectionId) count = bag.places.reduce((sum, stack) => stack.kind === item ? sum + stack.count : sum, 0);
        });
        query.dispose();
        return count;
    }

    public async holdUse(ms: number): Promise<void> {
        this.player.hold([Key.E]);
        await this.pass(ms);
    }

    public release(): void {
        this.player.hold([]);
    }

    public tileNameIn(column: number, row: number): string | undefined {
        return this.map().tileIn(column, row)?.name;
    }

    public wrongPieces(rows: readonly string[]): {readonly pieces: number, readonly wrongTiles: number} {
        let pieces = 0, wrongTiles = 0;
        for (const piece of this.map().pieces) {
            pieces++;
            piece.letters.forEach((letter, index) => {
                if (letter !== (rows[piece.row * 16 + Math.floor(index / 16)]?.[piece.column * 16 + index % 16] ?? ".")) wrongTiles++;
            });
        }
        return {pieces, wrongTiles};
    }

    public async digRight(): Promise<void> {
        this.player.hold([Key.D]);
        await this.pass(500);
        this.player.hold([Key.Space]);
        await this.pass(300);
        this.player.hold([]);
        await this.pass(SAVED_MS);
    }

    private map(): TileMap {
        const query = new EntityQuery(this.player.world, [TileMap]), map = query.tryGetSingleton({map: TileMap})!.map as TileMap;
        query.dispose();
        return map;
    }

    public until(condition: () => boolean, limitMs = WAIT_MS): Promise<boolean> {
        return waitUntil(condition, limitMs, {step: () => this.player.step(), pollIntervalMs: STEP_PAUSE_MS});
    }

    public async pass(ms: number): Promise<void> {
        const endMs = performance.now() + ms;
        await this.until(() => performance.now() >= endMs, ms * 2);
    }

    public async walk(): Promise<Spot> {
        const ways = this.walks++ % 2 === 0 ? [[Key.A], [Key.A, Key.S]] : [[Key.D], [Key.D, Key.W]];
        for (const keys of ways) {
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

interface SceneJson {
    readonly entities: readonly {readonly components: {readonly TileMap?: {readonly areas: {rows: string[]}[]}}}[];
}

function mapIn(text: string): {rows: string[]} {
    return (JSON.parse(text) as SceneJson).entities.flatMap(({components}) => components.TileMap?.areas ?? [])[0];
}

function shippedRows(): readonly string[] {
    return mapIn(readFileSync(join(GAME_SOURCES, SCENE_FILE), "utf8")).rows;
}

function serverScene({siteFolder}: Deployed): string {
    return join(serverOnlyFolderOf(gameServerScriptIn(matchServersOf(siteFolder), GAME)), SCENE_FILE);
}

function writeMap(place: Deployed, change: (rows: readonly string[]) => string[]): void {
    const scene = JSON.parse(readFileSync(serverScene(place), "utf8")) as SceneJson, [area] = scene.entities.flatMap(({components}) => components.TileMap?.areas ?? []);
    area.rows = change(area.rows);
    writeFileSync(serverScene(place), JSON.stringify(scene));
}

function revealingTexts(): readonly string[] {
    return shippedRows().flatMap(row => {
        const texts: string[] = [];
        for (let start = 0; start + MAP_TEXT_LETTERS <= row.length; start += MAP_TEXT_LETTERS) {
            const text = row.slice(start, start + MAP_TEXT_LETTERS);
            if (new Set(text).size >= FEWEST_KINDS_IN_MAP_TEXT) texts.push(text);
        }
        return texts;
    });
}

function rawStatus(port: number, path: string): Promise<number> {
    return new Promise((done, fail) => {
        const socket = connect(port, "127.0.0.1", () => socket.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`));
        let text = "";
        socket.setTimeout(WAIT_MS, () => socket.destroy(new Error(`no answer to ${path}`)));
        socket.on("data", (bytes: Buffer) => text += bytes.toString("latin1"));
        socket.on("end", () => done(Number(text.split(" ")[1])));
        socket.on("error", fail);
    });
}

async function checkMapStaysOnServer(place: Deployed, site: ServedSite): Promise<void> {
    const files = readdirSync(place.siteFolder, {recursive: true, encoding: "utf8"}).filter(name => DATA_TEXT.test(name)), texts = revealingTexts();
    const telling: string[] = [];
    for (const file of files) {
        const answer = await fetch(`http://127.0.0.1:${site.port}/${file.split("/").map(encodeURIComponent).join("/")}`), text = await answer.text();
        if (texts.some(piece => text.includes(piece))) telling.push(file);
    }
    expect(texts.length > 1000 && files.length > 10 && telling.length === 0, `none of the ${files.length} text files of the site has any of ${texts.length} bits of the map${telling.length === 0 ? "" : `: ${telling.join(", ")}`}`);
    const scripts = "web-prod-match-servers", only = `${GAME}-server-files`, scene = SCENE_FILE;
    const paths = [`/${only}/${scene}`, `/${GAME}/${only}/${scene}`, `/${scripts}/${only}/${scene}`, `/../${scripts}/${only}/${scene}`, `/${GAME}/../../${scripts}/${only}/${scene}`, `/..%2f${scripts}%2f${only}%2f${scene}`, `/%2e%2e/${scripts}/${only}/${scene}`, `/${GAME}/..%5c..%5c${scripts}%5c${only}%5cscenes%5ccave.scene.json`, `/../${scripts}/${GAME}.js`, "/../../.jsengine/online/worlds/mmo/world.sqlite", "/../../.jsengine/online/site-control.json"];
    const statuses = await Promise.all(paths.map(path => rawStatus(site.port, path)));
    expect(existsSync(serverScene(place)) && statuses.every(status => status >= 400 && status < 500), `and ${paths.length} ways to ask for the server's own files are refused (${[...new Set(statuses)].join(", ")})`);
    expect((await fetch(`http://127.0.0.1:${site.port}/${GAME}/${GAME}-server-files/`)).status === NOT_FOUND, "nor is there a folder of them");
}

async function checkWorldPort(place: Deployed): Promise<void> {
    const child = Bun.spawn([process.execPath, gameServerScriptIn(matchServersOf(place.siteFolder), GAME)], {stdio: ["ignore", "ignore", "ignore"], ipc: report => reports.push(report as {readonly kind: string, readonly port: number})}), reports: {readonly kind: string, readonly port: number}[] = [];
    try {
        child.send({kind: "start", port: 0, directory: join(place.siteFolder, GAME), reach: "thisComputer", savedWorldFolderOrNone: join(place.root, "port-check")});
        await waitUntil(() => reports.some(({kind}) => kind === "listening"), WAIT_MS);
        const port = reports.find(({kind}) => kind === "listening")!.port, opens = async (host: string, headers: Record<string, string>): Promise<boolean> => {
            const socket = new WebSocket(`ws://${host}:${port}`, {headers} as unknown as string[]);
            let state: boolean | undefined;
            socket.onopen = () => state = true;
            socket.onclose = socket.onerror = () => state ??= false;
            await waitUntil(() => state !== undefined, STOP_LIMIT_MS);
            socket.close();
            return state === true;
        };
        const addresses = Object.values(networkInterfaces()).flatMap(each => each ?? []).filter(({family, internal}) => family === "IPv4" && !internal).map(({address}) => address);
        const outside = await Promise.all(addresses.map(address => opens(address, {})));
        const pages = [await opens("127.0.0.1", {Origin: "https://elsewhere.example.test"}), await opens("127.0.0.1", {Origin: `http://127.0.0.1:${port}`})];
        expect(await opens("127.0.0.1", {}) && !outside.includes(true) && !pages.includes(true), `the world's own port takes only the site: no other address of this computer (${addresses.length} tried) and no page at all`);
    } finally {
        child.kill("SIGKILL");
    }
}

async function checkBuiltWorld(place: Deployed): Promise<void> {
    const site = await ServedSite.start(place.siteFolder, place.dataFolder), page = await PagePlayer.open(site);
    expect(await page.until(() => page.isIn()), `the page finds the world of its site without an address (${page.state})`);
    await page.pass(SAVED_MS);
    const {pieces, wrongTiles} = page.wrongPieces(shippedRows());
    expect(pieces > FEWEST_SENT_PIECES && wrongTiles === 0, `the built world sends the map that only the server has: ${pieces} pieces, ${wrongTiles} wrong tiles`);
    await checkMapStaysOnServer(place, site);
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

async function checkCraftCrashes(place: Deployed, site: ServedSite): Promise<void> {
    const page = await PagePlayer.open(site, new MemorySaveDataStore());
    await page.until(() => page.isIn());
    const material = (): number => page.countOf(ItemId.Scrap) + page.countOf(PLATE) * SCRAP_EACH_PLATE, seenItems = (): SeenItems => JSON.parse(readFileSync(join(place.notesFolder, ITEMS_FILE), "utf8")) as SeenItems;
    writeFileSync(join(place.notesFolder, CRAFT_FILE), "");
    expect(await page.until(() => page.countOf(ItemId.Scrap) === CRAFT_SCRAP), `a Crafter stands at the smelter with ${CRAFT_SCRAP} scrap`);
    await page.pass(SAVED_MS);
    for (const crashAfterMs of CRASH_AFTER_MS) {
        await online(place.dataFolder, "restart", GAME);
        await page.until(() => page.state !== WorldJoinState.Joined);
        await page.until(() => page.isIn() && material() > 0);
        await page.pass(1000);
        await page.holdUse(crashAfterMs);
        const before = page.countOf(PLATE), ended = worldProcess(place);
        process.kill(ended, "SIGKILL");
        page.release();
        await page.until(() => page.state !== WorldJoinState.Joined);
        const isBack = await page.until(() => page.isIn() && seenItems().process !== ended && material() > 0);
        await page.pass(1000);
        const {differences, copies} = seenItems();
        expect(isBack && material() === CRAFT_SCRAP && differences === 0 && copies === 0, `kill -9 after ${crashAfterMs} ms of crafting, with ${before} plates on the screen: ${page.countOf(PLATE)} plates and ${page.countOf(ItemId.Scrap)} scrap are left, nothing is lost and nothing exists twice (${differences} differences, ${copies} copies)`);
    }
    expect(page.countOf(PLATE) > 0, "and the plates from before the crashes are kept");
    await page.pass(SAVED_MS);
    page.leave();
}

function seenMap({notesFolder}: Deployed): SeenMap {
    return JSON.parse(readFileSync(join(notesFolder, MAP_FILE), "utf8")) as SeenMap;
}

async function checkDugTiles(place: Deployed, page: PagePlayer): Promise<void> {
    const {columns, rows, rock: [column, row]} = seenMap(place);
    expect(columns === MAP_TILES && rows === MAP_TILES, `the lasting world has its whole map of ${columns} x ${rows} tiles`);
    const before = page.tileNameIn(column, row);
    await page.digRight();
    expect(before === SOFT_ROCK && page.tileNameIn(column, row) === DUG_FLOOR, `the player digs a rock away (${before} to ${page.tileNameIn(column, row)})`);
    process.kill(worldProcess(place), "SIGKILL");
    await page.until(() => page.state !== WorldJoinState.Joined);
    const isBack = await page.until(() => page.isIn() && page.tileNameIn(column, row) !== undefined);
    await page.pass(1000);
    expect(isBack && page.tileNameIn(column, row) === DUG_FLOOR, `after kill -9 it is still gone (${page.tileNameIn(column, row)})`);
}

async function checkNewMaps(place: Deployed, site: ServedSite, dug: readonly [number, number]): Promise<void> {
    const visit = async (build: string, change: (rows: readonly string[]) => string[]): Promise<{readonly page: PagePlayer, readonly rows: readonly string[]}> => {
        await online(place.dataFolder, "stop");
        writeMap(place, change);
        writeServer(place, build);
        await online(place.dataFolder, "restart");
        const page = await PagePlayer.open(site);
        await page.until(() => page.isIn());
        await page.pass(1500);
        return {page, rows: mapIn(readFileSync(serverScene(place), "utf8")).rows};
    };
    const touched = await visit("a map with one more stone", rows => rows.map((row, index) => index === rows.length - 1 ? `M${row.slice(1)}` : row));
    expect(touched.page.tileNameIn(...dug) === DUG_FLOOR, "a new build with a small change elsewhere on the map keeps what players dug");
    const spot = await touched.page.walk();
    touched.page.leave();
    const other = await visit("another map", rows => rows.map(row => [...row].reverse().join(""))), {rock: [column, row]} = seenMap(place);
    const {pieces, wrongTiles} = other.page.wrongPieces(other.rows);
    expect(pieces > FEWEST_SENT_PIECES && wrongTiles === 0 && site.output.includes("is another one than before"), `a build with another map shows it untouched (${pieces} pieces, ${wrongTiles} wrong tiles), and the log says so`);
    expect(distance(other.page.spotOrNone, {x: (column - 0.5) * 4, y: (row + 0.5) * 4}) < 1 && distance(other.page.spotOrNone, spot) > 1, "and its players begin at the arrival place instead of inside a wall");
    other.page.leave();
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
    await page.walk();
    const moved = await page.walk();
    expect(existsSync(file), "a running world writes itself again as soon as something changes");
    expect((await online(place.dataFolder)).output.startsWith(`${GAME}: running`), "and jsengine online reaches the site again");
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
        await buildWebSite({target: "web", project: GAME_SOURCES, prod: PROD, regenerate: false});
        cpSync(join(webDistOf(PROD), GAME), join(siteFolder, GAME), {recursive: true});
        await buildGameServers(GAME_SOURCES, matchServersOf(siteFolder));
        await checkOwnServer(folder);
        await checkBuiltWorld(place);
        await checkWorldPort(place);
        renameSync(join(place.dataFolder, "worlds"), join(folder, "built-worlds"));
        writeServer(place, "the first build");
        const site = await ServedSite.start(siteFolder, place.dataFolder), page = await PagePlayer.open(site);
        await page.until(() => page.isIn());
        await checkDugTiles(place, page);
        const dug = seenMap(place).rock, spot = await checkCrashAndStop(place, site, page);
        await checkUpdate(place, page);
        page.leave();
        await checkDeploys(place, site, spot);
        await checkCraftCrashes(place, site);
        await checkNewMaps(place, site, dug);
        await checkSiteStops(place, site);
        rmSync(join(folder, "built-worlds"), {recursive: true, force: true});
    });
    finishTest("lasting world integration test");
}

void main();
