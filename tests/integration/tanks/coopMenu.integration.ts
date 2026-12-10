import {spawn, spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {createServer} from "net";
import type {Server, Socket} from "net";
import {join, resolve} from "path";
import {App, EntityQuery, NetworkRoles, NULL_ENTITY} from "../../../src/engine/core";
import type {Component, ComponentCtor, DebugWorld, Entity, World} from "../../../src/engine/core";
import {GamepadButton, Input, Key, NO_MODIFIERS, PointerButton} from "../../../src/engine/input";
import {GhostOwner, LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState, PredictedGhost, WebSocketClientTransport} from "../../../src/engine/network";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {SceneLoader} from "../../../src/engine/scene";
import type {SchemaEntry} from "../../../src/engine/scene";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import type {Platform} from "../../../src/engine/platform";
import {formatHudText, UiFocus, UiInteractable, UiTextField} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {installLocalGameServer} from "../../../src/hosts/server";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {tipsSeenStore} from "../../support/tanks/tanksSaves";
import {Tank} from "../../../demo/tanks/scripts/components";
import {TanksMenuAction, TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TanksCoopAction, TanksCoopAddress, TanksCoopButton, TanksCoopMenu} from "../../../demo/tanks/scripts/ui/coop/coopComponents";
import {coopSessionOf, TanksCoopStage} from "../../../demo/tanks/scripts/ui/coop/coopSession";
import type {TanksCoopSession} from "../../../demo/tanks/scripts/ui/coop/coopSession";
import {JOIN_ADDRESSES_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {TanksConfig, TanksMode, TanksPhase, TanksRun, TanksRunOptions, TanksState} from "../../../demo/tanks/generated/config";
import type {HintText, TanksControlHints} from "../../../demo/tanks/generated/config";

const ROOT = resolve(__dirname, "..", "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const FRAME_MS = 1000 / 60;
const SMALL_TERMINAL = {columns: 80, rows: 24};
const ANY_FREE_PORT = 0;
const LOOPBACK = "127.0.0.1";
const LAN_ADDRESSES: readonly string[] = ["192.168.1.20", "10.0.0.5"];
const WAIT_MS = 20000;
const SERVER_START_DEADLINE_MS = 60000;
const SETTLE_FRAMES = 20;
const NO_DELAY_MS = 0;
const NONE = 0;
const LINE_BREAK = "\n";
const LISTENING_LINE = /server listening on port (\d+)/;
const WINDOWS_PLATFORM = "win32";
const TERMINATE_SIGNAL = "SIGTERM";
const BUN_EXECUTABLE_ON_PATH = "bun";
const PAD_DELETES = 3;
const ONE_ADDRESS = 1;
const ONE_TANK = 1;
const ONE_PLAYER = 1;
const MOST_RECENT = 0;
const FIRST_CHARACTER = 0;
const PAD_ADDED_CHARACTERS = 1;
const TITLE_BUTTONS = Object.keys(TanksMenuAction).length;
const PAUSE_BUTTONS = 5;
const PAD = 0;
const PAD_ID = "scripted pad";
const PRESSED = true;
const RELEASED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const STANDARD_MAPPING = true;
const HALF = 0.5;
const NOT_FOUND = -1;
const PANEL_TITLE = "C O - O P";
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const RUNS_UNDER_BUN = typeof Bun !== "undefined";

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

const errors: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

function delay(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

function countOf(world: World, type: ComponentCtor<Component>): number {
    const query = new EntityQuery(world, [type]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

function focusedOf<T extends Component>(world: World, type: ComponentCtor<T>): T | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (focused === NULL_ENTITY || !world.entityManager.exists(focused)) return undefined;
    return world.entityManager.getComponent<T>(focused, type);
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

    public get state(): TanksState {
        return this.world.resources.get(TanksState);
    }

    public get client(): NetworkClient {
        return this.world.resources.get(NetworkClient);
    }

    public get session(): TanksCoopSession {
        return coopSessionOf(this.world);
    }

    public text(): string {
        return this.screen.text();
    }

    public rows(): string[] {
        return this.text().split(LINE_BREAK);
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

    public tap(key: Key): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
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

    public async click(text: string): Promise<boolean> {
        const rows = this.rows(), row = rows.findIndex(each => each.includes(text));
        if (row === NOT_FOUND) return false;
        const x = rows[row].indexOf(text) + text.length * HALF, y = row + HALF;
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        await this.step();
        input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        await this.step();
        return true;
    }

    public menuOpen(): boolean {
        return countOf(this.world, TanksCoopMenu) > NONE;
    }

    public fieldText(): string | undefined {
        return this.field()?.field.text;
    }

    public fieldFocused(): boolean {
        const field = this.field();
        return field !== undefined && this.world.resources.getOrCreate(UiFocus).focused === field.entity;
    }

    public focusedTitleAction(): TanksMenuAction | undefined {
        return focusedOf(this.world, TanksMenuButton)?.action;
    }

    public focusedCoopAction(): TanksCoopAction | undefined {
        return focusedOf(this.world, TanksCoopButton)?.action;
    }

    public hostButtonsDisabled(): boolean {
        let disabled = true;
        const query = new EntityQuery(this.world, [TanksCoopButton, UiInteractable]);
        query.stream({read: {button: TanksCoopButton, interactable: UiInteractable}}).forEach(({button, interactable}) => {
            if ((button.action === TanksCoopAction.HostCoop || button.action === TanksCoopAction.HostVersus) && !interactable.disabled) disabled = false;
        });
        query.dispose();
        return disabled;
    }

    public async focusTitleAction(action: TanksMenuAction): Promise<boolean> {
        await this.until(() => this.focusedTitleAction() !== undefined);
        for (let press = 0; press < TITLE_BUTTONS && this.focusedTitleAction() !== action; press++) {
            this.tap(Key.Down);
            await this.step();
        }
        return this.focusedTitleAction() === action;
    }

    public async openMenu(): Promise<boolean> {
        if (!await this.focusTitleAction(TanksMenuAction.Coop)) return false;
        this.tap(Key.Enter);
        return this.until(() => this.menuOpen() && this.fieldFocused());
    }

    public async typeAndJoin(address: string): Promise<void> {
        this.type(address);
        await this.step();
        this.tap(Key.Enter);
        await this.step();
    }

    public onTitle(): boolean {
        return this.state.phase === TanksPhase.Title && this.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE && !this.menuOpen();
    }

    public playingOnline(mode: TanksMode): boolean {
        return this.client.state === NetworkClientState.Connected && this.session.stage === TanksCoopStage.Playing && !this.menuOpen()
            && this.ownsPredictedTank() && this.state.mode === mode && this.state.phase === TanksPhase.Playing;
    }

    public async quitToTitleFromPause(): Promise<boolean> {
        this.tap(Key.Escape);
        if (!await this.until(() => this.focusedTitleAction() === TanksMenuAction.Resume)) return false;
        for (let press = 0; press < PAUSE_BUTTONS && this.focusedTitleAction() !== TanksMenuAction.QuitToTitle; press++) {
            this.tap(Key.Down);
            await this.step();
        }
        this.tap(Key.Enter);
        return this.until(() => this.onTitle() && this.client.state === NetworkClientState.Disconnected && this.session.stage === TanksCoopStage.Idle);
    }

    private field(): AddressField | undefined {
        const query = new EntityQuery(this.world, [TanksCoopAddress, UiTextField]);
        const found = query.tryGetSingleton({field: UiTextField}, {includeEntity: true});
        query.dispose();
        return found === undefined ? undefined : {entity: found.entity, field: found.field as UiTextField};
    }

    private ownsPredictedTank(): boolean {
        const owner = this.client.connectionId;
        let owned = false;
        const query = new EntityQuery(this.world, [Tank, GhostOwner, PredictedGhost]);
        query.stream({read: {owner: GhostOwner}}).forEach(({owner: ghostOwner}) => {
            if (ghostOwner.connectionId === owner) owned = true;
        });
        query.dispose();
        return owned;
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
            TANKS_PROJECT.startProject(serverWorld, {directory: TANKS_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));
    };
}

let quitRequests = 0;

const TEST_PLATFORM: Platform = {
    ...nodePlatform(),
    quit: () => {
        quitRequests++;
    },
};

const Networking = {
    Client: "client",
    None: "none",
} as const;

type Networking = typeof Networking[keyof typeof Networking];

async function startClient(store: MemorySaveDataStore, hosting: Hosting = NO_HOSTING, networking: Networking = Networking.Client): Promise<MenuClient> {
    const platform = TEST_PLATFORM;
    const terminal = new MemoryTerminal(SMALL_TERMINAL);
    const world = new App({platform}).createDebugWorld();
    if (networking === Networking.Client) world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
    hosting(world);
    const saveData = world.resources.insert(await SaveData.open(store));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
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

type HintSide = (hint: HintText) => string;

const KEYS: HintSide = hint => hint.keys;
const PAD_BUTTONS: HintSide = hint => hint.pad;

function hintLine(hints: TanksControlHints, format: string, side: HintSide): string {
    return formatHudText(format, Object.fromEntries((Object.entries(hints) as [string, HintText][]).map(([action, hint]) => [action, side(hint)])));
}

function panelFits(client: MenuClient): boolean {
    const rows = client.rows(), titleRow = rows.findIndex(row => row.includes(PANEL_TITLE));
    if (titleRow === NOT_FOUND) return false;
    const top = rows.slice(0, titleRow).map(row => row.includes("╔")).lastIndexOf(true);
    const bottom = rows.findIndex((row, index) => index > titleRow && row.includes("╚"));
    return top !== NOT_FOUND && bottom > titleRow && bottom < SMALL_TERMINAL.rows && rows.slice(top + 1, bottom).every(row => row.includes("║"));
}

function titleFits(client: MenuClient): boolean {
    const rows = client.rows(), top = rows.findIndex(row => row.includes("╔")), bottom = rows.findIndex(row => row.includes("╚"));
    return top >= 0 && bottom > top && bottom < SMALL_TERMINAL.rows && client.text().includes("CO-OP") && client.text().includes("QUIT");
}

async function checkTitleAndValidation(client: MenuClient, config: TanksConfig): Promise<void> {
    log("--- the 80x24 title opens the co-op screen; a bad address is explained");
    expect(titleFits(client) && client.text().includes("CO-OP"), "the 80x24 title fits its panel with a CO-OP button");
    const clicked = await client.click("CO-OP");
    const openedByMouse = clicked && await client.until(() => client.menuOpen() && client.fieldFocused());
    await client.step(SETTLE_FRAMES);
    expect(openedByMouse && client.text().includes(PANEL_TITLE) && client.text().includes("host address") && client.fieldText() === "",
        "clicking CO-OP opens the co-op screen with the address field focused and empty");
    const keyHint = hintLine(config.hud.hints, config.coop.menu.joinHintFormat, KEYS);
    expect(panelFits(client) && client.text().includes(keyHint), `the co-op screen fits 80x24 with its keyboard hint ("${keyHint}")`);
    expect(client.text().includes(" HOST CO-OP ") && client.text().includes(" HOST VERSUS ") && client.hostButtonsDisabled()
        && client.text().includes("HOST is unavailable here: this build cannot run a"),
    "without a local server both HOST buttons are disabled and the screen says why");
    await client.typeAndJoin("gamebox:abc");
    await client.step(SETTLE_FRAMES);
    expect(client.text().includes("the port must be a number from 1") && client.client.state === NetworkClientState.Disconnected
        && client.session.stage === TanksCoopStage.Idle && panelFits(client),
    "an address with a bad port shows why under the field, tries no connection, and the screen still fits 80x24");
    client.type("x");
    await client.step(SETTLE_FRAMES);
    expect(!client.text().includes("the port must be a number"), "editing the address clears the problem");
    client.tap(Key.Escape);
    await client.step(SETTLE_FRAMES);
    expect(client.menuOpen() && client.fieldText() === "gamebox:abc", "the first ESC undoes the unsubmitted edit, like every text field");
    client.tap(Key.Escape);
    const closedMenu = await client.until(() => !client.menuOpen() && client.focusedTitleAction() === TanksMenuAction.Coop);
    await client.step(SETTLE_FRAMES);
    expect(closedMenu && client.state.phase === TanksPhase.Title && !client.world.app!.quitting,
        "the next ESC closes the co-op screen back to the title, CO-OP still focused, without quitting");
    client.connectPad();
    client.tapPad(GamepadButton.South);
    const openedByPad = await client.until(() => client.menuOpen() && client.fieldFocused());
    await client.step(SETTLE_FRAMES);
    const padHint = hintLine(config.hud.hints, config.coop.menu.joinHintFormat, PAD_BUTTONS), padWords = padHint.split(", ");
    expect(padWords.every(words => client.text().includes(words)) && !client.text().includes(keyHint) && panelFits(client),
        `on a pad the hint names the pad buttons ("${padHint}") and the screen still fits 80x24`);
    client.tapPad(GamepadButton.East);
    const closedByPad = await client.until(() => !client.menuOpen());
    expect(openedByPad && closedByPad, "on a pad, SOUTH on CO-OP opens the co-op screen and EAST closes it");
}

async function checkFailedJoin(client: MenuClient): Promise<void> {
    log("--- a join that fails explains why and returns to a working title");
    const port = await freePort();
    const address = `${LOOPBACK}:${port}`;
    await client.openMenu();
    await client.typeAndJoin(address);
    const noticed = await client.until(() => client.text().includes("COULD NOT JOIN") && client.focusedCoopAction() === TanksCoopAction.Ok);
    await client.step(SETTLE_FRAMES);
    expect(noticed && client.text().includes(`No game server answered at ${address}.`) && client.session.stage === TanksCoopStage.Idle && panelFits(client),
        `joining ${address}, where nothing listens, shows COULD NOT JOIN with the reason (${client.session.stage})`);
    client.tap(Key.Enter);
    const back = await client.until(() => client.onTitle() && client.focusedTitleAction() === TanksMenuAction.Coop);
    expect(back, "OK returns to the title with CO-OP focused");
}

async function checkCancel(client: MenuClient): Promise<void> {
    log("--- ESC cancels a connection that hangs");
    const held: Socket[] = [];
    const silent = await listeningServer(socket => held.push(socket));
    const address = `${LOOPBACK}:${portOf(silent)}`;
    await client.openMenu();
    await client.typeAndJoin(address);
    const connecting = await client.until(() => client.text().includes(`connecting to ${address}...`));
    expect(connecting && client.client.state !== NetworkClientState.Disconnected, `joining a server that never answers shows "connecting to ${address}..."`);
    client.tap(Key.Escape);
    const cancelled = await client.until(() => client.client.state === NetworkClientState.Disconnected && client.session.stage === TanksCoopStage.Idle && client.fieldFocused());
    await client.step(SETTLE_FRAMES);
    expect(cancelled && client.menuOpen() && !client.text().includes("COULD NOT JOIN") && client.fieldText() === address,
        "ESC cancels the connection back to the join screen, keeping the address and showing no error");
    client.tap(Key.Escape);
    await client.until(() => !client.menuOpen());
    for (const socket of held) socket.destroy();
    await closed(silent);
}

async function checkJoinAndLeave(client: MenuClient, port: number): Promise<void> {
    log("--- joining the dedicated server plays co-op; leaving returns to a working title");
    const address = `${LOOPBACK}:${port}`;
    await client.openMenu();
    await client.typeAndJoin(` ws://${address} `);
    const joined = await client.until(() => client.playingOnline(TanksMode.Coop) && client.text().includes(`STAGE 1/${client.world.resources.get(TanksConfig).stages.length}`) && client.text().includes("co-op as P"));
    expect(joined && client.state.stage === NONE,
        `joining "ws://${address}" from the co-op screen closes it and plays the dedicated server's co-op campaign (${client.client.state}, ${client.session.stage})`);
    await client.saveData.flush();
    const saved = client.saveData.load(JOIN_ADDRESSES_DOCUMENT);
    expect(saved.last === address && saved.recent.length === ONE_ADDRESS && saved.recent[MOST_RECENT] === address,
        `the joined address is saved as the last and only recent one; the failed and cancelled ones are not recent (${saved.last}; ${saved.recent.join(", ")})`);
    const left = await client.quitToTitleFromPause();
    expect(left && !client.text().includes("DISCONNECTED") && client.state.mode === TanksMode.Solo, "QUIT TO TITLE leaves co-op for the title without an error");
    await client.step(SETTLE_FRAMES);
    await client.focusTitleAction(TanksMenuAction.Play);
    client.tap(Key.Enter);
    const started = await client.until(() => client.state.phase === TanksPhase.Playing && countOf(client.world, Tank) > ONE_TANK);
    expect(started && client.client.state === NetworkClientState.Disconnected && client.state.mode === TanksMode.Solo, "after leaving co-op, PLAY starts a solo run with its bots");
    await client.quitToTitleFromPause();
}

async function checkSavedAddress(store: MemorySaveDataStore, address: string): Promise<void> {
    log("--- a new session remembers the address; the pad edits it");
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
        client.tapPad(GamepadButton.DPadLeft);
        await client.step();
    }
    const shortened = client.fieldText();
    client.tapPad(GamepadButton.RightBumper);
    await client.step(SETTLE_FRAMES);
    expect(shortened === address.slice(FIRST_CHARACTER, address.length + PAD_ADDED_CHARACTERS - PAD_DELETES) && client.fieldText() === address,
        `D-PAD LEFT deletes characters (${shortened}) and RB picks the recent address`);
    client.tapPad(GamepadButton.East);
    await client.until(() => !client.menuOpen());
    client.world.stop();
}

async function checkHosting(): Promise<void> {
    log("--- HOST CO-OP runs a server in the game; a friend joins; the host leaving ends it");
    const host = await startClient(tipsSeenStore(), inProcessHosting(ANY_FREE_PORT));
    await host.openMenu();
    await host.step(SETTLE_FRAMES);
    expect(!host.hostButtonsDisabled() && host.text().includes("HOST CO-OP or VERSUS starts a server on port 0"), "with a local server the co-op screen offers HOST CO-OP and HOST VERSUS and says what they do");
    host.connectPad();
    host.tapPad(GamepadButton.North);
    const hosted = await host.until(() => host.playingOnline(TanksMode.Coop));
    const local = host.world.resources.get(LocalGameServer), port = local.port;
    expect(hosted && local.state === LocalGameServerState.Running && port > NONE, `HOST CO-OP (pad NORTH) starts a co-op server in the background and joins it (port ${port})`);
    const shown = await host.until(() => host.text().includes(`hosting ${LAN_ADDRESSES[0]}:${port}`));
    expect(shown, "the host's HUD shows the LAN address and port friends type");

    const friend = await startClient(tipsSeenStore());
    await friend.openMenu();
    await friend.typeAndJoin(`${LOOPBACK}:${port}`);
    const friendJoined = await friend.until(() => friend.playingOnline(TanksMode.Coop));
    expect(friendJoined && friend.state.teamSize >= ONE_PLAYER, "a friend joins the hosted co-op run from its own co-op screen");

    const hostLeft = await host.quitToTitleFromPause();
    expect(hostLeft && local.state === LocalGameServerState.Stopped, "the host leaving to the title stops its server");
    const told = await friend.until(() => friend.text().includes("DISCONNECTED") && friend.text().includes("The host ended the game."));
    expect(told && friend.state.phase === TanksPhase.Title && friend.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE,
        "the friend returns to the title and is told the host ended the game");
    await friend.until(() => friend.focusedCoopAction() === TanksCoopAction.Ok);
    friend.tap(Key.Enter);
    expect(await friend.until(() => friend.onTitle()), "OK dismisses the notice");
    expect(await portIsFree(port), `the host's port ${port} is free again`);

    log("--- HOST VERSUS runs the free-for-all instead");
    await host.openMenu();
    host.tapPad(GamepadButton.West);
    const versus = await host.until(() => host.playingOnline(TanksMode.Versus));
    expect(versus && host.text().includes("first to"), "HOST VERSUS (pad WEST) starts the free-for-all on the host's own server");
    await host.quitToTitleFromPause();

    log("--- hosting on a busy port explains it");
    const busy = await listeningServer(socket => socket.destroy());
    const takenPort = portOf(busy);
    const blocked = await startClient(tipsSeenStore(), inProcessHosting(takenPort));
    await blocked.openMenu();
    blocked.connectPad();
    blocked.tapPad(GamepadButton.North);
    const refused = await blocked.until(() => blocked.text().includes("COULD NOT HOST"));
    await blocked.step(SETTLE_FRAMES);
    expect(refused && blocked.text().includes(`${takenPort}`) && blocked.session.stage === TanksCoopStage.Idle && panelFits(blocked),
        "hosting on a port in use explains it and stays on the title");
    await closed(busy);
    for (const world of [host.world, friend.world, blocked.world]) world.stop();
}

async function checkSurvivalHostNote(): Promise<void> {
    log("--- with SURVIVAL chosen on the title the co-op screen hosts survival and its note says so");
    const client = await startClient(tipsSeenStore(), inProcessHosting(ANY_FREE_PORT));
    client.world.resources.get(TanksRunOptions).run = TanksRun.Survival;
    await client.openMenu();
    await client.step(SETTLE_FRAMES);
    const text = client.text();
    expect(text.includes(" HOST SURVIVAL ") && text.includes("HOST SURVIVAL or VERSUS starts a server on port 0") && !text.includes("HOST CO-OP") && panelFits(client),
        "the host button reads HOST SURVIVAL and the note names HOST SURVIVAL, not HOST CO-OP");
    client.world.stop();
}

function coopButtonDisabled(world: World): boolean {
    let disabled = false;
    const query = new EntityQuery(world, [TanksMenuButton, UiInteractable]);
    query.stream({read: {button: TanksMenuButton, interactable: UiInteractable}}).forEach(({button, interactable}) => {
        if (button.action === TanksMenuAction.Coop) disabled = interactable.disabled;
    });
    query.dispose();
    return disabled;
}

async function checkWithoutNetworking(): Promise<void> {
    log("--- a build without a network client keeps CO-OP out of reach");
    const client = await startClient(tipsSeenStore(), NO_HOSTING, Networking.None);
    await client.focusTitleAction(TanksMenuAction.Records);
    client.tap(Key.Down);
    await client.step(SETTLE_FRAMES);
    expect(coopButtonDisabled(client.world) && client.focusedTitleAction() === TanksMenuAction.Settings && !client.menuOpen(),
        "without a network client the CO-OP button is disabled and DOWN from RECORDS skips it");
    client.world.stop();
}

async function checkHostingUnavailable(): Promise<void> {
    log("--- under node HOST is disabled with the reason");
    const client = await startClient(tipsSeenStore(), inProcessHosting(ANY_FREE_PORT));
    await client.openMenu();
    await client.step(SETTLE_FRAMES);
    const text = client.text();
    expect(client.hostButtonsDisabled() && text.includes("HOST is unavailable here: hosting a game needs") && text.includes("runs under node") && panelFits(client),
        "under node both HOST buttons are disabled with the reason, still fitting 80x24");
    client.world.stop();
}

async function main(): Promise<void> {
    log(`runtime: ${RUNS_UNDER_BUN ? `bun ${Bun.version}` : `node ${process.version}`}`);
    const store = tipsSeenStore();
    const client = await startClient(store);
    await checkTitleAndValidation(client, client.world.resources.get(TanksConfig));
    await checkFailedJoin(client);
    await checkCancel(client);
    const child = spawn(bunExecutable(), [CLI, "run", "--target", "server", "--project", TANKS_PROJECT.directory, "--port", String(ANY_FREE_PORT)], {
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
    await checkWithoutNetworking();
    if (RUNS_UNDER_BUN) {
        await checkHosting();
        await checkSurvivalHostNote();
    } else await checkHostingUnavailable();
    expect(quitRequests === NONE, `no step asked the game to quit (${quitRequests})`);
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks co-op menu integration failures`);
        process.exit(1);
    }
    log("tanks co-op menu integration test OK");
    process.exit(0);
}

void main();
