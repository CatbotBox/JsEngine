import {spawn, spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {createServer} from "net";
import type {Server, Socket} from "net";
import {join, resolve} from "path";
import {App, EntityQuery, NetworkRoles, NULL_ENTITY} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld, Entity, World} from "../../../src/engine/core";
import {GamepadButton, Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {GhostOwner, LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState, PredictedGhost, WebSocketClientTransport} from "../../../src/engine/network";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {SceneLoader} from "../../../src/engine/scene";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import type {Platform} from "../../../src/engine/platform";
import {UiFocus, UiTextField} from "../../../src/engine/ui";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {installLocalGameServer} from "../../../src/hosts/server";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {BROWSER_PAGE, reportHostWindow} from "../../support/swarm/hostWindow";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseMenu} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmCoopAddress, SwarmCoopMenu} from "../../../demo/swarm/scripts/ui/coop/coopComponents";
import {coopSessionOf, SwarmCoopStage} from "../../../demo/swarm/scripts/ui/coop/coopSession";
import type {SwarmCoopSession} from "../../../demo/swarm/scripts/ui/coop/coopSession";
import {JOIN_ADDRESSES_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {TITLE_SCENE_FILE} from "../../../demo/swarm/scripts/flow/runTransitions";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/config";

const ROOT = resolve(__dirname, "..", "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const FRAME_MS = 1000 / 60;
const SMALL_TERMINAL = {columns: 80, rows: 24};
const ANY_FREE_PORT = 0;
const LOOPBACK = "127.0.0.1";
const LAN_ADDRESSES: readonly string[] = ["192.168.1.20", "10.0.0.5"];
const GAMEPLAY_SCENE_FILE = "scenes/main.scene.json";
const WAIT_MS = 20000;
const SERVER_START_DEADLINE_MS = 60000;
const SETTLE_FRAMES = 20;
const PANEL_HEADINGS: readonly string[] = ["C O - O P", "COULD NOT JOIN"];
const FIRST_ROW = 0;
const NO_DELAY_MS = 0;
const NONE = 0;
const LINE_BREAK = "\n";
const LISTENING_LINE = /server listening on port (\d+)/;
const WINDOWS_PLATFORM = "win32";
const TERMINATE_SIGNAL = "SIGTERM";
const BUN_EXECUTABLE_ON_PATH = "bun";
const SHORT_INTERMISSION_MS = 200;
const PAD_DELETES = 3;
const ONE_ADDRESS = 1;
const MOST_RECENT = 0;
const FIRST_CHARACTER = 0;
const PAD_ADDED_CHARACTERS = 1;
const NEXT_ROW = 1;
const NOT_FOUND = -1;
const FIRST_LAN = 0;
const SECOND_LAN = 1;
const PAUSE_BUTTON_COUNT = Object.keys(SwarmPauseAction).length;
const PAD = 0;
const PAD_ID = "scripted pad";
const PRESSED = true;
const RELEASED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const STANDARD_MAPPING = true;
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const QUIT_KEY_FRAMES = 5;
const CTRL = {...NO_MODIFIERS, ctrl: true};
const RUNS_UNDER_BUN = typeof Bun !== "undefined";

function delay(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

function countOf(world: World, type: ComponentCtor<Component>): number {
    const query = new EntityQuery(world, [type]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

interface AddressField {
    readonly entity: Entity;
    readonly field: UiTextField;
}

class MenuClient {
    public readonly screen = new TerminalScreen(SMALL_TERMINAL.columns, SMALL_TERMINAL.rows);
    private nextFrameAtMs = performance.now();

    public constructor(public readonly world: DebugWorld, private readonly terminal: MemoryTerminal, public readonly saveData: SaveData) {
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }

    public get client(): NetworkClient {
        return this.world.resources.get(NetworkClient);
    }

    public get session(): SwarmCoopSession {
        return coopSessionOf(this.world);
    }

    public text(): string {
        return this.screen.text();
    }

    public async step(frames = 1): Promise<void> {
        for (let frame = 0; frame < frames; frame++) await this.frame();
    }

    public async until(done: () => boolean, maxMs = WAIT_MS): Promise<boolean> {
        const deadline = performance.now() + maxMs;
        while (!done()) {
            if (performance.now() > deadline) return false;
            await this.frame();
        }
        return true;
    }

    public tap(key: Key, modifiers = NO_MODIFIERS): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        input.enqueue({type: "keyUp", key, ...modifiers});
    }

    public type(text: string): void {
        this.world.resources.getOrCreate(Input).enqueue({type: "text", text});
    }

    public connectPad(): void {
        this.world.resources.getOrCreate(Input).enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tapPad(button: GamepadButton): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: PRESSED, value: FULL_PRESS});
        input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: RELEASED, value: NO_PRESS});
    }

    public menuOpen(): boolean {
        return countOf(this.world, SwarmCoopMenu) > NONE;
    }

    public fieldText(): string | undefined {
        return this.field()?.field.text;
    }

    public fieldFocused(): boolean {
        const field = this.field();
        return field !== undefined && this.world.resources.getOrCreate(UiFocus).focused === field.entity;
    }

    public focusedAnything(): boolean {
        return this.world.resources.getOrCreate(UiFocus).focused !== NULL_ENTITY;
    }

    public async openMenu(): Promise<boolean> {
        this.tap(Key.C);
        return this.until(() => this.menuOpen() && this.fieldFocused());
    }

    public async typeAndJoin(address: string): Promise<void> {
        this.type(address);
        await this.step();
        this.tap(Key.Enter);
        await this.step();
    }

    public onTitle(): boolean {
        return this.state.phase === SwarmPhase.Title && this.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE && !this.menuOpen();
    }

    public playingCoop(): boolean {
        return this.client.state === NetworkClientState.Connected && this.session.stage === SwarmCoopStage.Playing && !this.menuOpen()
            && this.ownsPredictedShip() && this.state.phase === SwarmPhase.Playing;
    }

    public async quitToTitleFromPause(): Promise<boolean> {
        this.tap(Key.Escape);
        if (!await this.until(() => countOf(this.world, SwarmPauseMenu) > NONE && this.focusedPauseAction() !== undefined)) return false;
        for (let press = 0; press < PAUSE_BUTTON_COUNT && this.focusedPauseAction() !== SwarmPauseAction.QuitToTitle; press++) {
            this.tap(Key.Down);
            await this.step();
        }
        this.tap(Key.Enter);
        return this.until(() => this.onTitle() && this.client.state === NetworkClientState.Disconnected && this.session.stage === SwarmCoopStage.Idle);
    }

    private field(): AddressField | undefined {
        const query = new EntityQuery(this.world, [SwarmCoopAddress, UiTextField]);
        const found = query.tryGetSingleton({field: UiTextField}, {includeEntity: true});
        query.dispose();
        return found === undefined ? undefined : {entity: found.entity, field: found.field as UiTextField};
    }

    private ownsPredictedShip(): boolean {
        const owner = this.client.connectionId;
        let owned = false;
        const query = new EntityQuery(this.world, [Ship, GhostOwner, PredictedGhost]);
        query.stream({read: {ghostOwner: GhostOwner}}).forEach(({ghostOwner}) => {
            if (ghostOwner.connectionId === owner) owned = true;
        });
        query.dispose();
        return owned;
    }

    private focusedPauseAction(): SwarmPauseAction | undefined {
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        if (!this.world.entityManager.exists(focused)) return undefined;
        return this.world.entityManager.getComponent<SwarmPauseButton>(focused, SwarmPauseButton)?.action;
    }

    private async frame(): Promise<void> {
        this.world.step(FRAME_MS);
        this.screen.write(this.terminal.text());
        this.terminal.clear();
        this.nextFrameAtMs += FRAME_MS;
        await delay(Math.max(NO_DELAY_MS, this.nextFrameAtMs - performance.now()));
        if (performance.now() > this.nextFrameAtMs + FRAME_MS) this.nextFrameAtMs = performance.now();
    }
}

type Hosting = (world: World) => void;

const NO_HOSTING: Hosting = () => undefined;

function inProcessHosting(defaultPort: number): Hosting {
    return world => {
        installLocalGameServer(world, {defaultPort, lanAddresses: () => LAN_ADDRESSES}, serverWorld =>
            SWARM_PROJECT.startProject(serverWorld, {directory: SWARM_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));
    };
}

let quitRequests = 0;

const TEST_PLATFORM: Platform = {
    ...nodePlatform(),
    quit: () => {
        quitRequests++;
    },
};

async function startClient(store: MemorySaveDataStore, hosting: Hosting = NO_HOSTING): Promise<MenuClient> {
    const platform = TEST_PLATFORM;
    const terminal = new MemoryTerminal(SMALL_TERMINAL);
    const world = new App({platform}).createDebugWorld();
    world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    hosting(world);
    const saveData = world.resources.insert(await SaveData.open(store));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    const client = new MenuClient(world, terminal, saveData);
    await client.step(SETTLE_FRAMES);
    return client;
}

function bunExecutable(): string {
    return RUNS_UNDER_BUN ? process.execPath : BUN_EXECUTABLE_ON_PATH;
}

function killProcessTree(child: ChildProcess): void {
    const pid = child.pid;
    if (pid === undefined) return;
    try {
        if (process.platform === WINDOWS_PLATFORM) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {stdio: "ignore"});
        else process.kill(-pid, TERMINATE_SIGNAL);
    } catch {
        child.kill();
    }
}

function dedicatedServerPort(child: ChildProcess): Promise<number | undefined> {
    return new Promise(done => {
        let output = "";
        const deadline = setTimeout(() => done(undefined), SERVER_START_DEADLINE_MS);
        child.stdout!.on("data", (chunk: Buffer) => {
            output += chunk.toString();
            const match = LISTENING_LINE.exec(output);
            if (match === null) return;
            clearTimeout(deadline);
            done(Number(match[1]));
        });
        child.on("exit", () => {
            clearTimeout(deadline);
            done(undefined);
        });
    });
}

function listeningServer(onConnection: (socket: Socket) => void): Promise<Server> {
    return new Promise(done => {
        const server = createServer(onConnection);
        server.listen(ANY_FREE_PORT, LOOPBACK, () => done(server));
    });
}

function portOf(server: Server): number {
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("the test server reports no port");
    return address.port;
}

function closed(server: Server): Promise<void> {
    return new Promise(done => server.close(() => done()));
}

async function freePort(): Promise<number> {
    const server = await listeningServer(socket => socket.destroy());
    const port = portOf(server);
    await closed(server);
    return port;
}

function portIsFree(port: number): Promise<boolean> {
    return new Promise(done => {
        const probe = createServer();
        probe.once("error", () => done(false));
        probe.listen(port, () => probe.close(() => done(true)));
    });
}

function panelFits(client: MenuClient): boolean {
    const rows = client.text().split(LINE_BREAK), heading = rows.findIndex(row => PANEL_HEADINGS.some(text => row.includes(text)));
    if (heading < FIRST_ROW) return false;
    const headingColumn = Math.max(...PANEL_HEADINGS.map(text => rows[heading].indexOf(text))), left = rows[heading].lastIndexOf("│", headingColumn);
    const edge = rows.map(row => row[left]), top = edge.lastIndexOf("╭", heading), bottom = edge.indexOf("╰", heading);
    return top >= FIRST_ROW && bottom > top && bottom < SMALL_TERMINAL.rows && edge.slice(top + NEXT_ROW, bottom).every(cell => cell === "│");
}

async function checkTitleAndValidation(client: MenuClient, config: SwarmConfig): Promise<void> {
    const menuRows = client.text().split(LINE_BREAK);
    const coopRow = menuRows.findIndex(row => row.includes("CO-OP"));
    expect(client.text().includes("press ENTER to start") && coopRow !== NOT_FOUND && menuRows[coopRow - NEXT_ROW].includes("PLAY") && menuRows[coopRow + NEXT_ROW].includes("HIGH SCORES"),
        "with networking the 80x24 title menu lists CO-OP between PLAY and HIGH SCORES");
    const opened = await client.openMenu();
    await client.step(SETTLE_FRAMES);
    expect(opened && client.text().includes("C O - O P") && client.text().includes("host address") && client.fieldText() === "",
        "C opens the co-op screen with the address field focused and empty");
    expect(panelFits(client) && client.text().includes(config.hud.hints.coopMenu.keys), "the co-op screen fits 80x24 with its keyboard hint");
    expect(!client.text().includes(" HOST "), "without a local server the co-op screen offers no HOST");
    await client.typeAndJoin("gamebox:abc");
    await client.step(SETTLE_FRAMES);
    expect(client.text().includes("the port must be a number from 1") && client.client.state === NetworkClientState.Disconnected
        && client.session.stage === SwarmCoopStage.Idle && panelFits(client),
        "an address with a bad port shows why under the field, tries no connection, and the screen still fits 80x24");
    client.type("x");
    await client.step(SETTLE_FRAMES);
    expect(!client.text().includes("the port must be a number"), "editing the address clears the problem");
    client.tap(Key.Escape);
    await client.step(SETTLE_FRAMES);
    expect(client.menuOpen() && client.fieldText() === "gamebox:abc", "the first ESC undoes the unsubmitted edit, like every text field");
    client.tap(Key.Escape);
    const closedMenu = await client.until(() => !client.menuOpen());
    await client.step(SETTLE_FRAMES);
    expect(closedMenu && client.state.phase === SwarmPhase.Title && !client.world.app!.quitting, "the next ESC closes the co-op screen back to the title without quitting");
}

async function checkFailedJoin(client: MenuClient): Promise<void> {
    const port = await freePort();
    const address = `${LOOPBACK}:${port}`;
    await client.openMenu();
    await client.typeAndJoin(address);
    const noticed = await client.until(() => client.text().includes("COULD NOT JOIN") && client.focusedAnything());
    await client.step(SETTLE_FRAMES);
    expect(noticed && client.text().includes(`No game server answered at ${address}.`) && client.session.stage === SwarmCoopStage.Idle && panelFits(client),
        `joining ${address}, where nothing listens, shows COULD NOT JOIN with the reason (${client.session.stage})`);
    client.tap(Key.Enter);
    const back = await client.until(() => client.onTitle());
    expect(back, "OK returns to the title");
}

async function checkCancel(client: MenuClient): Promise<void> {
    const held: Socket[] = [];
    const silent = await listeningServer(socket => held.push(socket));
    const address = `${LOOPBACK}:${portOf(silent)}`;
    await client.openMenu();
    await client.typeAndJoin(address);
    const connecting = await client.until(() => client.text().includes(`connecting to ${address}...`));
    expect(connecting && client.client.state !== NetworkClientState.Disconnected, `joining a server that never answers shows "connecting to ${address}..."`);
    client.tap(Key.Escape);
    const cancelled = await client.until(() => client.client.state === NetworkClientState.Disconnected && client.session.stage === SwarmCoopStage.Idle && client.fieldFocused());
    await client.step(SETTLE_FRAMES);
    expect(cancelled && client.menuOpen() && !client.text().includes("COULD NOT JOIN") && client.fieldText() === address,
        "ESC cancels the connection back to the join screen, keeping the address and showing no error");
    client.tap(Key.Escape);
    await client.until(() => !client.menuOpen());
    for (const socket of held) socket.destroy();
    await closed(silent);
}

async function checkJoinAndLeave(client: MenuClient, port: number): Promise<void> {
    const address = `${LOOPBACK}:${port}`;
    await client.openMenu();
    await client.typeAndJoin(` ws://${address} `);
    const joined = await client.until(() => client.playingCoop());
    expect(joined && client.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE_FILE,
        `joining "ws://${address}" from the co-op screen closes it and plays co-op with an own predicted ship (${client.client.state}, ${client.session.stage})`);
    await client.saveData.flush();
    const saved = client.saveData.load(JOIN_ADDRESSES_DOCUMENT);
    expect(saved.last === address && saved.recent.length === ONE_ADDRESS && saved.recent[MOST_RECENT] === address,
        `the joined address is saved as the last and only recent one; the failed and cancelled ones are not recent (${saved.last}; ${saved.recent.join(", ")})`);
    const left = await client.quitToTitleFromPause();
    expect(left && !client.text().includes("DISCONNECTED"), "QUIT TO TITLE leaves co-op for the title without an error");
    await client.step(SETTLE_FRAMES);
    client.tap(Key.Enter);
    const started = await client.until(() => client.state.phase === SwarmPhase.Playing);
    client.state.intermissionRemainingMs = SHORT_INTERMISSION_MS;
    const solo = await client.until(() => countOf(client.world, Enemy) > NONE);
    expect(started && solo && client.client.state === NetworkClientState.Disconnected, "after leaving co-op, ENTER starts a solo game whose waves spawn again");
}

async function checkSavedAddress(store: MemorySaveDataStore, address: string): Promise<void> {
    const client = await startClient(store);
    await client.openMenu();
    await client.step(SETTLE_FRAMES);
    expect(client.fieldText() === address && client.text().includes(`recent: ${address}`), `a new session fills the field with the saved address ${address} and lists it as recent`);
    client.connectPad();
    client.tapPad(GamepadButton.DPadRight);
    await client.step();
    client.tapPad(GamepadButton.DPadUp);
    await client.step();
    expect(client.fieldText() === `${address}1`, `on a pad, D-PAD RIGHT adds a character and D-PAD UP steps it (${client.fieldText()})`);
    for (let press = 0; press < PAD_DELETES; press++) {
        client.tapPad(GamepadButton.West);
        await client.step();
    }
    const shortened = client.fieldText();
    client.tapPad(GamepadButton.RightBumper);
    await client.step(SETTLE_FRAMES);
    expect(shortened === address.slice(FIRST_CHARACTER, address.length + PAD_ADDED_CHARACTERS - PAD_DELETES) && client.fieldText() === address && client.text().includes("SOUTH join"),
        `WEST deletes characters (${shortened}), RB picks the recent address, and the hint shows pad buttons`);
    client.tapPad(GamepadButton.East);
    await client.until(() => !client.menuOpen());
    client.world.stop();
}

async function checkHosting(): Promise<void> {
    const host = await startClient(new MemorySaveDataStore(), inProcessHosting(ANY_FREE_PORT));
    await host.openMenu();
    await host.step(SETTLE_FRAMES);
    expect(host.text().includes(" HOST ") && host.text().includes("starts a server on port 0"), "with a local server the co-op screen offers HOST and says what it does");
    host.connectPad();
    host.tapPad(GamepadButton.North);
    const hosted = await host.until(() => host.playingCoop());
    const local = host.world.resources.get(LocalGameServer), port = local.port;
    expect(hosted && local.state === LocalGameServerState.Running && port > NONE, `HOST starts a server in the background and joins it (port ${port})`);
    const hudShown = await host.until(() => host.text().includes(`HOST ${LAN_ADDRESSES[FIRST_LAN]}:${port}, ${LAN_ADDRESSES[SECOND_LAN]}:${port}`));
    expect(hudShown, "the host's HUD shows the LAN addresses and port friends type");
    host.tap(Key.Escape);
    const noted = await host.until(() => host.text().includes(`friends join ${LAN_ADDRESSES[FIRST_LAN]}:${port}`));
    expect(noted, "the host's pause menu shows the address friends join");
    host.tap(Key.Escape);
    await host.until(() => countOf(host.world, SwarmPauseMenu) === NONE);

    const friend = await startClient(new MemorySaveDataStore());
    await friend.openMenu();
    await friend.typeAndJoin(`${LOOPBACK}:${port}`);
    const friendJoined = await friend.until(() => friend.playingCoop());
    expect(friendJoined, "a friend joins the hosted game from its own co-op screen");

    const hostLeft = await host.quitToTitleFromPause();
    expect(hostLeft && local.state === LocalGameServerState.Stopped, "the host leaving to the title stops its server");
    const told = await friend.until(() => friend.text().includes("DISCONNECTED") && friend.text().includes("The host ended the game."));
    expect(told && friend.state.phase === SwarmPhase.Title && friend.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE,
        "the friend returns to the title and is told the host ended the game");
    await friend.until(() => friend.focusedAnything());
    friend.tap(Key.Enter);
    expect(await friend.until(() => friend.onTitle()), "OK dismisses the notice");
    expect(await portIsFree(port), `the host's port ${port} is free again`);

    const busy = await listeningServer(socket => socket.destroy());
    const takenPort = portOf(busy);
    const blocked = await startClient(new MemorySaveDataStore(), inProcessHosting(takenPort));
    await blocked.openMenu();
    blocked.connectPad();
    blocked.tapPad(GamepadButton.North);
    const refused = await blocked.until(() => blocked.text().includes("COULD NOT HOST"));
    await blocked.step(SETTLE_FRAMES);
    expect(refused && blocked.text().includes(`port ${takenPort} is already in use`) && blocked.session.stage === SwarmCoopStage.Idle,
        "hosting on a port in use explains it and stays on the title");
    await closed(busy);
    for (const world of [host.world, friend.world, blocked.world]) world.stop();
}

async function checkHostingUnavailable(): Promise<void> {
    const client = await startClient(new MemorySaveDataStore(), inProcessHosting(ANY_FREE_PORT));
    await client.openMenu();
    await client.step(SETTLE_FRAMES);
    const text = client.text();
    expect(text.includes("HOST is unavailable here: hosting a game needs") && text.includes("the bun runtime, and this game runs under node") && panelFits(client),
        "under node the co-op screen shows HOST disabled with the reason, still fitting 80x24");
    client.world.stop();
}

async function checkBrowserQuitKey(): Promise<void> {
    log("--- Ctrl+C in a browser, where it does not quit");
    const client = await startClient(new MemorySaveDataStore());
    new SwarmHostCommandLog().install(client.world);
    reportHostWindow(client.world, BROWSER_PAGE);
    await client.step(QUIT_KEY_FRAMES);
    client.tap(Key.C, CTRL);
    await client.step(QUIT_KEY_FRAMES);
    expect(client.onTitle(), "Ctrl+C stays on the title and does not open CO-OP");
    expect(await client.openMenu(), "C alone opens it");
    client.world.stop();
}

async function main(): Promise<void> {
    log(`runtime: ${RUNS_UNDER_BUN ? `bun ${Bun.version}` : `node ${process.version}`}`);
    const store = new MemorySaveDataStore();
    const client = await startClient(store);
    await checkTitleAndValidation(client, client.world.resources.get(SwarmConfig));
    await checkFailedJoin(client);
    await checkCancel(client);
    const child = spawn(bunExecutable(), [CLI, "run", "--target", "server", "--project", SWARM_PROJECT.directory, "--port", String(ANY_FREE_PORT)], {
        cwd: ROOT,
        stdio: ["ignore", "pipe", "inherit"],
        detached: process.platform !== WINDOWS_PLATFORM,
    });
    try {
        const port = await dedicatedServerPort(child);
        expect(port !== undefined, `the dedicated server listens (port ${port})`);
        if (port !== undefined) {
            await checkJoinAndLeave(client, port);
            await checkSavedAddress(store, `${LOOPBACK}:${port}`);
        }
    } finally {
        killProcessTree(child);
    }
    client.world.stop();
    if (RUNS_UNDER_BUN) await checkHosting();
    else await checkHostingUnavailable();
    expect(quitRequests === NONE, `no step asked the game to quit (${quitRequests})`);
    await checkBrowserQuitKey();
    finishSwarmTest("swarm co-op menu integration test");
    process.exit(0);
}

void main();
