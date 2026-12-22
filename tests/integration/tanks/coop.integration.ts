import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {ACTION_NOT_HELD, ActionInput, GhostOwner, NetworkClient, NetworkClientState, NetworkServer, NetworkStats, PredictedGhost, PredictionTick, writeActionInputValue} from "../../../src/engine/network";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {SceneLoader} from "../../../src/engine/scene";
import {LocalPosition} from "../../../src/engine/translation";
import {formatHudText, UiFocus, UiInteractable} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData, tipsSeenStore} from "../../support/tanks/tanksSaves";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {coopScoreSlots, showsInOrder} from "../../support/tanks/hudRows";
import type {TanksServer} from "../../support/tanks/tanksServer";
import {ServerMode, TanksConfig, TanksMode, TanksPhase, TanksState} from "../../../demo/tanks/generated/config";
import {projectInputActionsOf} from "../../../demo/tanks/generated/inputActions";
import {BOT_OWNER, isAlive, NO_PLAYER, PLAYERS_TEAM, Shell, Tank, TankRound} from "../../../demo/tanks/scripts/components";
import {TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {TanksScoreboard} from "../../../demo/tanks/scripts/online/onlineComponents";
import {ModeChoice} from "../../../demo/tanks/scripts/online/onlineComponents";
import {coopSessionOf, TanksCoopRole, TanksCoopStage} from "../../../demo/tanks/scripts/ui/coop/coopSession";
import {TanksMenuAction, TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TanksCoopAction, TanksCoopButton} from "../../../demo/tanks/scripts/ui/coop/coopComponents";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {botTeamKillsToWinOf, playerKillsToWinOf} from "../../../demo/tanks/scripts/campaign";
import {TanksProgress} from "../../../demo/tanks/scripts/progress/progress";
import {highScoreTableOf} from "../../../demo/tanks/scripts/progress/highScores";
import {COOP_HIGH_SCORES_DOCUMENT, HIGH_SCORES_DOCUMENT, RUN_OPTIONS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";

const NETWORK_SEED = 20261210;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = TICKS_PER_SECOND;
const MAX_WAIT_TICKS = 10 * TICKS_PER_SECOND;
const ONE_TICK = 1;
const NONE = 0;
const ONE = 1;
const TWO_PLAYERS = 2;
const THREE_PLAYERS = 3;
const FOUR_PLAYERS = 4;
const WIDE_STAGE_TARGET_KILLS = 399;
const WIDE_PLAYER_KILLS = 249;
const WIDE_SCORE = 9_999_999;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const THIRD_PLAYER = 3;
const FIRST_STAGE = 0;
const SECOND_STAGE = 1;
const FIRST_ENTRY = 0;
const EAST = 0;
const NORTH = 12;
const SHOOTER_X = -28;
const SHOOTER_Y = -12;
const CROSSING_BOT_X = -6;
const CROSSING_START_Y = -5;
const CROSSING_FIRE_Y = -9.5;
const TEAMMATE_X = -16;
const FULL_THROTTLE = 1;
const TOP_ROW = 0;
const BOTTOM_ROW = TERMINAL_SIZE.rows - 2;
const NO_KEYS: readonly Key[] = [];
const STAGE_CLEAR_STING = "musicStageClear.wav";
const GAME_OVER_STING = "musicGameOver.wav";
const NEW_LINE = "\n";
const NORMAL = "NORMAL";
const PAUSE_BUTTONS = 5;
const PAD = 0;
const PAD_ID = "scripted pad";
const STANDARD_MAPPING = true;
const MENU_BUTTONS = Object.keys(TanksMenuAction).length;
const NETWORK_WARNINGS = ["GhostReceiveSystem", "GhostSendSystem", "NetworkClientSystem", "NetworkClient:"];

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
const warnings: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = (...data: unknown[]) => {
    const text = data.map(String).join(" ");
    if (NETWORK_WARNINGS.some(prefix => text.includes(prefix))) warnings.push(text);
};
consoleOverride.addConsoleEventListener(recorder);

interface TankView {
    readonly entity: Entity;
    readonly owner: number;
    readonly player: number;
    readonly team: number;
    readonly x: number;
    readonly y: number;
    readonly kills: number;
    readonly alive: boolean;
    readonly protectedUntilTick: number;
    readonly predicted: boolean;
}

function tanksIn(world: World): TankView[] {
    const tanks: TankView[] = [];
    const query = new EntityQuery(world, [Tank, GhostOwner, LocalPosition]);
    query.stream({read: {tank: Tank, owner: GhostOwner, position: LocalPosition}, optional: {predicted: PredictedGhost}}, {includeEntity: true}).forEach(({entity, tank, owner, position, predicted}) => tanks.push({
        entity, owner: owner.connectionId, player: tank.playerNumber, team: tank.team, x: position.x, y: position.y, kills: tank.kills, alive: isAlive(tank),
        protectedUntilTick: tank.protectedUntilTick, predicted: predicted !== undefined,
    }));
    query.dispose();
    return tanks.sort((a, b) => a.player - b.player);
}

function playerTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player !== NO_PLAYER);
}

function botTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.owner === BOT_OWNER);
}

function tankOf(world: World, player: number): TankView | undefined {
    return tanksIn(world).find(tank => tank.player === player);
}

function tankWithEntity(world: World, entity: Entity): TankView | undefined {
    return tanksIn(world).find(tank => tank.entity === entity);
}

function countIn(world: World, type: typeof Shell | typeof TankRound | typeof TanksScoreboard): number {
    const query = new EntityQuery(world, [type]);
    const count = query.entityCountIncludingDisabled();
    query.dispose();
    return count;
}

function winnerIn(world: World): number {
    let winner = NO_PLAYER;
    const query = new EntityQuery(world, [TankRound]);
    query.stream({read: {round: TankRound}}).forEach(({round}) => {
        winner = round.winnerPlayer;
    });
    query.dispose();
    return winner;
}

function placeTankEntity(world: World, entity: Entity, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}, {includeEntity: true}).forEach(({entity: candidate, tank, position}) => {
        if (candidate !== entity) return;
        position.x = x;
        position.y = y;
        tank.heading = heading;
    });
    query.dispose();
}

function setKills(world: World, entity: Entity, kills: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}, {includeEntity: true}).forEach(({entity: candidate, tank}) => {
        if (candidate === entity) tank.kills = kills;
    });
    query.dispose();
}

function holdBotsStill(world: World): void {
    const bots: Entity[] = [];
    const query = new EntityQuery(world, [TankBot, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity, input}) => {
        bots.push(entity);
        input.held.fill(ACTION_NOT_HELD);
        input.values.fill(ACTION_NOT_HELD);
    });
    query.dispose();
    for (const bot of bots) world.entityManager.removeComponent(bot, TankBot);
}

function pressForward(world: World, entity: Entity, value: number): void {
    const actions = projectInputActionsOf(world);
    const query = new EntityQuery(world, [Tank, ActionInput]);
    query.stream({write: {input: ActionInput}}, {includeEntity: true}).forEach(({entity: candidate, input}) => {
        if (candidate === entity) writeActionInputValue(input, actions.forward, value);
    });
    query.dispose();
}

function focusedActionIn(world: World): TanksMenuAction | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (!world.entityManager.exists(focused)) return undefined;
    return world.entityManager.getComponent<TanksMenuButton>(focused, TanksMenuButton)?.action;
}

function focusedCoopActionIn(world: World): TanksCoopAction | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (!world.entityManager.exists(focused)) return undefined;
    return world.entityManager.getComponent<TanksCoopButton>(focused, TanksCoopButton)?.action;
}

function pauseButtonDisabled(world: World, action: TanksMenuAction): boolean | undefined {
    let disabled: boolean | undefined;
    const query = new EntityQuery(world, [TanksMenuButton, UiInteractable]);
    query.stream({read: {button: TanksMenuButton, interactable: UiInteractable}}).forEach(({button, interactable}) => {
        if (button.action === action) disabled = interactable.disabled;
    });
    query.dispose();
    return disabled;
}

class CoopClient {
    public readonly screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    public readonly sounds = new TankSoundLog();
    private held = new Set<Key>();

    public constructor(public readonly label: string, public readonly world: DebugWorld, public readonly client: NetworkClient, private readonly terminal: MemoryTerminal, public readonly store: MemorySaveDataStore) {
        this.sounds.install(world);
    }

    public get state(): TanksState {
        return this.world.resources.get(TanksState);
    }

    public get owner(): number {
        return this.client.connectionId;
    }

    public afterStep(): void {
        this.screen.write(this.terminal.text());
        this.terminal.clear();
    }

    public text(): string {
        return this.screen.text();
    }

    public row(index: number): string {
        return this.text().split(NEW_LINE)[index] ?? "";
    }

    public connectPad(): void {
        this.world.resources.getOrCreate(Input).enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tap(key: Key): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public hold(keys: readonly Key[]): void {
        const input = this.world.resources.getOrCreate(Input), next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public ownTank(): TankView | undefined {
        return tanksIn(this.world).find(tank => tank.owner === this.owner && tank.player !== NO_PLAYER);
    }

    public mispredictions(): number {
        return this.world.resources.getOrCreate(NetworkStats).mispredictionCount;
    }

    public onTitle(): boolean {
        return this.client.state === NetworkClientState.Disconnected && this.state.phase === TanksPhase.Title && this.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE;
    }

    public progress(): TanksProgress {
        return this.world.resources.get(TanksProgress);
    }
}

class CoopRig {
    public readonly clients: CoopClient[] = [];
    private serverRunning = true;

    public constructor(public readonly network: MemoryNetwork, public readonly server: TanksServer) {
    }

    public get serverState(): TanksState {
        return this.server.world.resources.get(TanksState);
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network.advance(TICK_MS);
            if (this.serverRunning) this.server.world.step(TICK_MS);
            for (const client of this.clients) client.world.step(TICK_MS);
            await pendingWorkSettled();
            for (const client of this.clients) client.afterStep();
        }
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_WAIT_TICKS): Promise<boolean> {
        for (let tick = 0; tick < maxTicks; tick++) {
            if (done()) return true;
            await this.run(ONE_TICK);
        }
        return done();
    }

    public stopServer(): void {
        this.server.world.resources.get(NetworkServer).close();
        this.server.world.stop();
        this.serverRunning = false;
    }

    public async join(label: string): Promise<CoopClient> {
        const client = await startClient(label, this.network);
        this.clients.push(client);
        client.client.connect(this.server.url);
        return client;
    }
}

async function startClient(label: string, network: MemoryNetwork): Promise<CoopClient> {
    const world = new App({platform: projectPlatform()}).createDebugWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    const store = tipsSeenStore();
    await insertSaveData(world, store);
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    return new CoopClient(label, world, client, terminal, store);
}

function playingCoop(client: CoopClient, stage: number): boolean {
    return client.client.state === NetworkClientState.Connected && client.state.mode === TanksMode.Coop && client.state.phase === TanksPhase.Playing
        && client.state.stage === stage && client.ownTank()?.predicted === true;
}

function mirrorsServer(rig: CoopRig, client: CoopClient): boolean {
    const server = rig.serverState, state = client.state;
    return state.phase === server.phase && state.stage === server.stage && state.score === server.score && state.kills === server.kills && state.stageKills === server.stageKills
        && state.teamSize === server.teamSize && state.difficulty === server.difficulty;
}

async function checkJoinAndTeam(rig: CoopRig, config: TanksConfig): Promise<CoopClient[]> {
    log("--- two players join a co-op server as one team");
    await rig.run(SETTLE_TICKS);
    expect(playerTanksIn(rig.server.world).length === NONE && botTanksIn(rig.server.world).length === NONE && rig.serverState.phase === TanksPhase.Title,
        "an empty co-op server waits for players with no tanks and no bots");
    const joiners = [await rig.join("one player"), await rig.join("another player")];
    const stage = config.stages[FIRST_STAGE], lineup = stage.bots.length + config.coop.extraBotsPerPlayer;
    const joined = await rig.runUntil(() => joiners.every(client => playingCoop(client, FIRST_STAGE) && playerTanksIn(client.world).length === TWO_PLAYERS
        && botTanksIn(client.world).length === lineup));
    const [first, second] = joiners.sort((a, b) => (a.ownTank()?.player ?? NO_PLAYER) - (b.ownTank()?.player ?? NO_PLAYER));
    expect(joiners.every(client => coopSessionOf(client.world).stage === TanksCoopStage.Playing), "a connection made outside the co-op screen (like ?join=) runs through the same co-op session");
    expect(joined && rig.serverState.mode === TanksMode.Coop && rig.serverState.teamSize === TWO_PLAYERS,
        `both players join, the server runs the co-op campaign's stage 1 for a team of ${TWO_PLAYERS}, and each sees both tanks (its own predicted) and ${lineup} bots`);
    const points = config.arenas[stage.arena].coopSpawnPoints;
    expect([FIRST_PLAYER, SECOND_PLAYER].every(player => {
        const tank = tankOf(rig.server.world, player), point = points[player - FIRST_PLAYER];
        return tank?.x === point.xUnits && tank.y === point.yUnits && tank.team === PLAYERS_TEAM;
    }), "the players start on the arena's co-op spawn points, on one team");
    const killsToWin = Math.round(stage.killsToWin * (1 + config.coop.killsToWinPerExtraPlayer)), botKillsToWin = Math.round(stage.botKillsToWin * (1 + config.coop.botKillsToWinPerExtraPlayer));
    const hudShown = await rig.runUntil(() => [first, second].every(client => client.row(TOP_ROW).includes(`TEAM 0/${killsToWin}`) && client.row(TOP_ROW).includes(`LIVES ${botKillsToWin}`)
        && client.row(TOP_ROW).includes(`STAGE 1/${config.stages.length}`) && client.row(TOP_ROW).includes("SCORE 0")));
    expect(hudShown, `both 80x24 HUDs show the stage, the team's ${killsToWin}-kill target, its ${botKillsToWin} lives and the shared score: "${first.row(TOP_ROW).trim()}"`);
    expect(first.row(BOTTOM_ROW).includes(`co-op as P${FIRST_PLAYER}`) && second.row(BOTTOM_ROW).includes(`co-op as P${SECOND_PLAYER}`), `the bottom rows name each player: "${second.row(BOTTOM_ROW).trim()}"`);
    return [first, second];
}

async function checkNoFriendlyFire(rig: CoopRig, first: CoopClient): Promise<void> {
    log("--- teammates' shells pass through each other");
    holdBotsStill(rig.server.world);
    const own = tankOf(rig.server.world, FIRST_PLAYER)!, mate = tankOf(rig.server.world, SECOND_PLAYER)!;
    placeTankEntity(rig.server.world, own.entity, SHOOTER_X, SHOOTER_Y, EAST);
    placeTankEntity(rig.server.world, mate.entity, TEAMMATE_X, SHOOTER_Y, EAST);
    await rig.runUntil(() => first.ownTank()?.x === SHOOTER_X && (tankOf(rig.server.world, SECOND_PLAYER)?.protectedUntilTick ?? Number.POSITIVE_INFINITY) < rig.server.world.time.tickCount);
    first.hold([Key.Space]);
    await rig.runUntil(() => countIn(first.world, Shell) > NONE);
    first.hold(NO_KEYS);
    await rig.runUntil(() => countIn(rig.server.world, Shell) === NONE);
    await rig.run(SETTLE_TICKS);
    expect(tankOf(rig.server.world, SECOND_PLAYER)?.alive === true && tankOf(rig.server.world, FIRST_PLAYER)?.kills === NONE,
        "a shell fired straight through a teammate leaves it alive and credits no kill");
}

async function checkShotAtMovingBot(rig: CoopRig, config: TanksConfig, first: CoopClient, second: CoopClient): Promise<void> {
    log("--- a client shoots a bot driving across its path (lag compensation)");
    const bot = botTanksIn(rig.server.world)[FIRST_ENTRY].entity;
    placeTankEntity(rig.server.world, tankOf(rig.server.world, SECOND_PLAYER)!.entity, TEAMMATE_X, -SHOOTER_Y, EAST);
    placeTankEntity(rig.server.world, bot, CROSSING_BOT_X, CROSSING_START_Y, NORTH);
    const placed = await rig.runUntil(() => tankWithEntity(rig.server.world, bot)?.alive === true && tankWithEntity(rig.server.world, bot)!.protectedUntilTick < rig.server.world.time.tickCount
        && tanksIn(first.world).some(tank => tank.owner === BOT_OWNER && tank.x === CROSSING_BOT_X && tank.y === CROSSING_START_Y));
    await rig.run(SETTLE_TICKS);
    pressForward(rig.server.world, bot, FULL_THROTTLE);
    await rig.runUntil(() => tanksIn(first.world).some(tank => tank.owner === BOT_OWNER && tank.x === CROSSING_BOT_X && tank.y <= CROSSING_FIRE_Y));
    for (const client of [first, second]) client.connectPad();
    await rig.run(ONE_TICK);
    const rumblesBefore = [first, second].map(client => client.sounds.gamepadCommandCount());
    const before = first.mispredictions();
    first.hold([Key.Space]);
    const fired = await rig.runUntil(() => countIn(first.world, Shell) > NONE);
    first.hold(NO_KEYS);
    const destroyed = await rig.runUntil(() => tankWithEntity(rig.server.world, bot)?.alive === false);
    pressForward(rig.server.world, bot, ACTION_NOT_HELD);
    const credited = await rig.runUntil(() => first.ownTank()?.kills === ONE && countIn(first.world, Shell) === NONE);
    await rig.run(SETTLE_TICKS);
    expect(placed && fired && destroyed && credited && tankOf(rig.server.world, FIRST_PLAYER)?.kills === ONE, "the shell destroys the crossing bot on the server and credits the shooter");
    expect(first.mispredictions() === before, `hitting the moving bot costs the shooter no misprediction (${before} -> ${first.mispredictions()})`);
    const [shooterRumbles, mateRumbles] = [first, second].map((client, index) => client.sounds.gamepadCommandsSince(rumblesBefore[index]));
    const killRumble = config.feel.killRumble;
    expect(shooterRumbles.length === ONE && shooterRumbles.every(command => command.kind === "rumble" && command.durationMs === killRumble.durationMs
        && command.strongMagnitude === killRumble.strongMagnitude && command.weakMagnitude === killRumble.weakMagnitude) && mateRumbles.length === NONE,
    `online rumble stays with its own events: the shooter's pad rumbles once for its kill, the teammate's not at all (${JSON.stringify(shooterRumbles)}, ${JSON.stringify(mateRumbles)})`);
    const points = rig.serverState.score;
    const shared = await rig.runUntil(() => [first, second].every(client => mirrorsServer(rig, client) && client.row(TOP_ROW).includes(`TEAM 1/`) && client.row(TOP_ROW).includes(`SCORE ${points}`)));
    expect(shared && points > NONE && rig.serverState.kills === ONE, `the kill counts for the team: both players see TEAM 1 and the shared score ${points}`);
}

async function checkStageClear(rig: CoopRig, config: TanksConfig, first: CoopClient, second: CoopClient): Promise<void> {
    log("--- the team clears stage 1 and moves on to stage 2");
    const mate = tankOf(rig.server.world, SECOND_PLAYER)!, target = Math.round(config.stages[FIRST_STAGE].killsToWin * (1 + config.coop.killsToWinPerExtraPlayer));
    setKills(rig.server.world, mate.entity, target - rig.serverState.stageKills);
    const cleared = await rig.runUntil(() => rig.serverState.phase === TanksPhase.StageClear && [first, second].every(client => client.state.phase === TanksPhase.StageClear
        && client.text().includes("STAGE 1 CLEAR")));
    expect(cleared && rig.serverState.stageKills >= target && rig.serverState.clearPoints > NONE, "the teammate's kills reach the team target: the stage clears and both players see the clear banner");
    const stung = await rig.runUntil(() => [first, second].every(client => client.sounds.playsOf(STAGE_CLEAR_STING).length === ONE));
    expect(stung, "both players hear the stage-clear sting once");
    const secondStage = config.stages[SECOND_STAGE];
    const nextScene = config.arenas[secondStage.arena].scene, lineup = secondStage.bots.length + config.coop.extraBotsPerPlayer;
    const moved = await rig.runUntil(() => rig.serverState.stage === SECOND_STAGE && [first, second].every(client => playingCoop(client, SECOND_STAGE)
        && client.world.resources.get(SceneLoader).active()?.path === nextScene && botTanksIn(client.world).length === lineup && client.text().includes("STAGE 2")), 2 * MAX_WAIT_TICKS);
    expect(moved && [first, second].every(client => mirrorsServer(rig, client)), `stage 2 loads ${nextScene} on both players with ${lineup} bots and the team's score carried over (${rig.serverState.score})`);
}

async function checkOnlinePause(rig: CoopRig, first: CoopClient): Promise<void> {
    log("--- the co-op pause menu never freezes the run");
    first.tap(Key.Escape);
    await rig.run(ONE_TICK);
    const tick = first.world.resources.getOrCreate(PredictionTick).tick;
    await rig.run(SETTLE_TICKS);
    expect(pauseButtonDisabled(first.world, TanksMenuAction.RestartStage) === true && !first.state.paused && first.world.resources.getOrCreate(PredictionTick).tick > tick
        && first.text().includes("the co-op run keeps going"), "Esc opens the pause menu with RESTART STAGE disabled while the co-op run goes on");
    first.tap(Key.Escape);
    await rig.run(ONE_TICK);
    expect(pauseButtonDisabled(first.world, TanksMenuAction.Resume) === undefined, "Esc closes it again");
}

async function checkMidStageJoin(rig: CoopRig, config: TanksConfig): Promise<CoopClient> {
    log("--- a third player joins in the middle of stage 2");
    const third = await rig.join("third player");
    const joined = await rig.runUntil(() => playingCoop(third, SECOND_STAGE) && playerTanksIn(rig.server.world).length === THREE_PLAYERS);
    const tank = tankOf(rig.server.world, THIRD_PLAYER), protectionTicks = Math.round(config.coop.joinProtectionMs / TICK_MS);
    const protectedLeft = tank === undefined ? NONE : tank.protectedUntilTick - rig.server.world.time.tickCount;
    expect(joined && tank?.alive === true && protectedLeft > Math.round(config.tank.spawnProtectionMs / TICK_MS) && protectedLeft <= protectionTicks && mirrorsServer(rig, third),
        `the late player gets a tank under a ${config.coop.joinProtectionMs} ms spawn protection (${protectedLeft} ticks left) and the team's stage`);
    expect(rig.serverState.teamSize === TWO_PLAYERS && rig.serverState.phase === TanksPhase.Playing, "the stage in progress keeps its two-player targets");
    return third;
}

async function checkPlayerLeaves(rig: CoopRig, leaver: CoopClient, stayers: readonly CoopClient[]): Promise<void> {
    log("--- a player leaves the run");
    const stage = rig.serverState.stage;
    leaver.tap(Key.Escape);
    await rig.runUntil(() => focusedActionIn(leaver.world) === TanksMenuAction.Resume);
    for (let press = 0; press < PAUSE_BUTTONS && focusedActionIn(leaver.world) !== TanksMenuAction.QuitToTitle; press++) {
        leaver.tap(Key.Down);
        await rig.run(ONE_TICK);
    }
    leaver.tap(Key.Enter);
    const left = await rig.runUntil(() => leaver.onTitle() && playerTanksIn(rig.server.world).length === TWO_PLAYERS && stayers.every(client => playerTanksIn(client.world).length === TWO_PLAYERS));
    expect(left && tankOf(rig.server.world, SECOND_PLAYER) === undefined, "QUIT TO TITLE takes the player back to the title and removes its tank on the server and on the others");
    expect(rig.serverState.phase === TanksPhase.Playing && rig.serverState.stage === stage && stayers.every(client => playingCoop(client, stage)),
        "the run goes on for the players who stayed");
    expect(coopSessionOf(leaver.world).notice === undefined && coopSessionOf(leaver.world).stage === TanksCoopStage.Idle, "leaving on purpose shows no notice");
}

function coopTableOf(client: CoopClient): number[] {
    return highScoreTableOf(client.progress().coopHighScores, NORMAL).map(entry => entry.score);
}

async function checkGameOver(rig: CoopRig, players: readonly CoopClient[], leaver: CoopClient, config: TanksConfig): Promise<void> {
    log("--- the bots win: GAME OVER, written to each client's co-op records");
    for (const client of players) client.world.resources.get(SaveData).remove(RUN_OPTIONS_DOCUMENT);
    const bot = botTanksIn(rig.server.world)[FIRST_ENTRY].entity;
    setKills(rig.server.world, bot, Math.round(config.stages[SECOND_STAGE].botKillsToWin * (1 + config.coop.botKillsToWinPerExtraPlayer)));
    const over = await rig.runUntil(() => rig.serverState.phase === TanksPhase.GameOver && players.every(client => client.state.phase === TanksPhase.GameOver
        && client.text().includes("G A M E   O V E R") && client.sounds.playsOf(GAME_OVER_STING).length === ONE));
    const score = rig.serverState.score;
    expect(over && players.every(client => client.text().includes(`score ${score}`)), `both players see GAME OVER with the team's score ${score} and hear the game-over sting`);
    for (const client of players) client.tap(Key.Escape);
    await rig.run(SETTLE_TICKS);
    expect(players.every(client => !client.text().includes("RESUME") && client.text().includes("G A M E   O V E R")), "Esc on GAME OVER opens no pause menu over it");
    for (const client of players) client.tap(Key.Up);
    await rig.run(SETTLE_TICKS);
    for (const client of players) await client.world.resources.get(SaveData).flush();
    const recorded = await rig.runUntil(() => players.every(client => coopTableOf(client)[FIRST_ENTRY] === score));
    expect(recorded && players.every(client => client.store.texts.has(COOP_HIGH_SCORES_DOCUMENT.key) && !client.store.texts.has(HIGH_SCORES_DOCUMENT.key)
        && highScoreTableOf(client.progress().highScores, NORMAL).length === NONE),
    "each client writes the run to its own co-op records table and leaves the solo table alone");
    expect(players.every(client => client.store.texts.get(RUN_OPTIONS_DOCUMENT.key)?.includes(NORMAL) === true), "and saves the difficulty chosen on its own title with the record");
    expect(await rig.runUntil(() => players.every(client => client.text().includes("CO-OP RECORD"))), "the results show the new co-op record");
    expect(coopTableOf(leaver).length === NONE, "the player who left records nothing");
    expect(rig.server.world.resources.tryGet(TanksProgress) === undefined && rig.server.world.resources.tryGet(SaveData) === undefined, "the server writes no records");
}

async function checkRetryAndVictory(rig: CoopRig, players: readonly CoopClient[], config: TanksConfig): Promise<void> {
    log("--- RETRY restarts the team's run, and the last stage's clear is a VICTORY");
    const retrier = players[FIRST_ENTRY];
    await rig.runUntil(() => retrier.text().includes("RETRY"));
    retrier.tap(Key.Enter);
    const restarted = await rig.runUntil(() => players.every(client => playingCoop(client, FIRST_STAGE)) && rig.serverState.score === NONE, 2 * MAX_WAIT_TICKS);
    expect(restarted && rig.serverState.teamSize === TWO_PLAYERS, "one player's RETRY restarts the co-op run at stage 1 for everyone");
    const lastStage = config.stages.length - 1;
    rig.serverState.stage = lastStage;
    const target = Math.round(config.stages[lastStage].killsToWin * (1 + config.coop.killsToWinPerExtraPlayer));
    await rig.runUntil(() => players.every(client => client.state.stage === lastStage));
    setKills(rig.server.world, tankOf(rig.server.world, FIRST_PLAYER)!.entity, target);
    const won = await rig.runUntil(() => rig.serverState.phase === TanksPhase.Victory && players.every(client => client.state.phase === TanksPhase.Victory
        && client.text().includes("V I C T O R Y")), 2 * MAX_WAIT_TICKS);
    const score = rig.serverState.score;
    expect(won, `clearing stage ${lastStage + 1} of ${config.stages.length} shows VICTORY on both players`);
    const recorded = await rig.runUntil(() => players.every(client => coopTableOf(client).includes(score)));
    expect(recorded, `the victory's score ${score} lands in both co-op tables (${players.map(client => coopTableOf(client).join("/")).join(", ")})`);
}

async function checkHostLeaves(rig: CoopRig, players: readonly CoopClient[]): Promise<void> {
    log("--- the host leaving ends the game for everyone");
    rig.stopServer();
    const told = await rig.runUntil(() => players.every(client => client.onTitle() && client.text().includes("DISCONNECTED") && client.text().includes("The host ended the game.")));
    expect(told, "every player returns to the title and is told the host ended the game");
    await rig.runUntil(() => players.every(client => focusedCoopActionIn(client.world) === TanksCoopAction.Ok));
    for (const client of players) client.tap(Key.Enter);
    const dismissed = await rig.runUntil(() => players.every(client => coopSessionOf(client.world).notice === undefined && !client.text().includes("DISCONNECTED")));
    expect(dismissed && players.every(client => client.onTitle() && client.state.mode === TanksMode.Solo), "ENTER dismisses the notice and leaves a working solo title");
}

async function focusAction(rig: CoopRig, client: CoopClient, action: TanksMenuAction): Promise<boolean> {
    await rig.runUntil(() => focusedActionIn(client.world) !== undefined);
    for (let press = 0; press < MENU_BUTTONS && focusedActionIn(client.world) !== action; press++) {
        client.tap(Key.Down);
        await rig.run(ONE_TICK);
    }
    return focusedActionIn(client.world) === action;
}

async function checkCoopRecordsView(rig: CoopRig, client: CoopClient): Promise<void> {
    log("--- RECORDS switches between the solo, co-op, survival and co-op survival tables");
    const best = coopTableOf(client)[FIRST_ENTRY];
    await focusAction(rig, client, TanksMenuAction.Records);
    client.tap(Key.Enter);
    const opened = await rig.runUntil(() => client.text().includes("R E C O R D S") && client.text().includes("no runs yet") && client.text().includes(" CO-OP "));
    expect(opened, "RECORDS opens on the empty solo table with a CO-OP switch");
    await focusAction(rig, client, TanksMenuAction.RecordsTable);
    client.tap(Key.Enter);
    const switched = await rig.runUntil(() => client.text().includes(`CO-OP  < ${NORMAL} >`) && client.text().includes(String(best)) && client.text().includes(" SURVIVAL "));
    expect(switched, `the CO-OP switch shows the co-op table with the team's best score ${best}`);
    client.tap(Key.Enter);
    const survival = await rig.runUntil(() => client.text().includes(`SURVIVAL  < ${NORMAL} >`) && client.text().includes("no runs yet") && client.text().includes(" CO-OP SURVIVAL "));
    expect(survival, "SURVIVAL shows the empty survival table");
    client.tap(Key.Enter);
    const coopSurvival = await rig.runUntil(() => client.text().includes(`CO-OP SURVIVAL  < ${NORMAL} >`) && client.text().includes("no runs yet") && client.text().includes(" SOLO "));
    expect(coopSurvival, "CO-OP SURVIVAL shows the empty co-op survival table");
    client.tap(Key.Enter);
    const back = await rig.runUntil(() => client.text().includes(`< ${NORMAL} >`) && !client.text().includes("CO-OP  <") && !client.text().includes("SURVIVAL  <") && client.text().includes("no runs yet"));
    expect(back, "SOLO switches back to the solo table");
    client.tap(Key.Escape);
    await rig.runUntil(() => !client.text().includes("R E C O R D S"));
}

async function checkCoopCampaign(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const rig = new CoopRig(network, await startTanksServer(network, ServerMode.Coop));
    const config = rig.server.world.resources.get(TanksConfig);
    const [first, second] = await checkJoinAndTeam(rig, config);
    await checkNoFriendlyFire(rig, first);
    await checkShotAtMovingBot(rig, config, first, second);
    await checkStageClear(rig, config, first, second);
    await checkOnlinePause(rig, first);
    const third = await checkMidStageJoin(rig, config);
    await checkPlayerLeaves(rig, second, [first, third]);
    await checkGameOver(rig, [first, third], second, config);
    await checkRetryAndVictory(rig, [first, third], config);
    await checkHostLeaves(rig, [first, third]);
    await checkCoopRecordsView(rig, first);
    expect(countIn(first.world, TanksScoreboard) === NONE, "the scoreboard ghost is gone after leaving");
    for (const client of rig.clients) client.world.stop();
}

function setFirstStageTargets(world: World, kills: number): void {
    const stage = world.resources.get(TanksConfig).stages[FIRST_STAGE];
    stage.killsToWin = stage.botKillsToWin = kills;
}

async function checkFourPlayerHud(): Promise<void> {
    log("--- four players' co-op HUD top row fits 80 columns with large scores");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const rig = new CoopRig(network, await startTanksServer(network, ServerMode.Coop)), server = rig.server.world, state = rig.serverState;
    const players: CoopClient[] = [];
    for (let player = FIRST_PLAYER; player <= FOUR_PLAYERS; player++) players.push(await rig.join(`player ${player}`));
    const joined = await rig.runUntil(() => players.every(client => playingCoop(client, FIRST_STAGE) && playerTanksIn(client.world).length === FOUR_PLAYERS));
    holdBotsStill(server);
    state.teamSize = FOUR_PLAYERS;
    for (const world of [server, ...players.map(client => client.world)]) setFirstStageTargets(world, WIDE_STAGE_TARGET_KILLS);
    for (const tank of playerTanksIn(server)) setKills(server, tank.entity, WIDE_PLAYER_KILLS);
    await rig.runUntil(() => state.stageKills === FOUR_PLAYERS * WIDE_PLAYER_KILLS);
    const config = server.resources.get(TanksConfig), teamTarget = playerKillsToWinOf(server), botTarget = botTeamKillsToWinOf(server);
    setKills(server, botTanksIn(server)[FIRST_ENTRY].entity, botTarget - ONE);
    state.score = WIDE_SCORE;
    const stage = formatHudText(config.hud.stageFormat, {stage: FIRST_STAGE + ONE, stages: config.stages.length});
    const bots = formatHudText(config.hud.livesFormat, {lives: ONE});
    const goal = formatHudText(config.coop.hud.goalFormat, {kills: state.stageKills, target: teamTarget, score: WIDE_SCORE});
    const partsOf = (client: CoopClient) => [stage, ...coopScoreSlots(config, FOUR_PLAYERS, client.ownTank()?.player ?? NO_PLAYER, WIDE_PLAYER_KILLS), bots, goal];
    const shown = await rig.runUntil(() => players.every(client => showsInOrder(client.row(TOP_ROW), partsOf(client))));
    expect(joined && shown, `every player's 80-column top row shows the stage, four score slots, the team's last life and the team's goal: "${players[FIRST_ENTRY].row(TOP_ROW).trim()}"`);
    for (const client of rig.clients) client.world.stop();
    server.stop();
}

async function checkVersus(): Promise<void> {
    log("--- the host's VERSUS choice runs the free-for-all");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const rig = new CoopRig(network, await startTanksServer(network, ServerMode.Coop));
    const config = rig.server.world.resources.get(TanksConfig);
    const host = await startClient("versus host", network);
    rig.clients.push(host);
    const session = coopSessionOf(host.world);
    session.stage = TanksCoopStage.Connecting;
    session.role = TanksCoopRole.Hosting;
    session.hostMode = ModeChoice.Versus;
    host.client.connect(rig.server.url);
    const friend = await rig.join("versus friend");
    const arena = config.arenas[config.freeForAll.arenas[0]];
    const joined = await rig.runUntil(() => [host, friend].every(client => client.client.state === NetworkClientState.Connected && client.state.mode === TanksMode.Versus
        && playerTanksIn(client.world).length === TWO_PLAYERS && client.ownTank()?.predicted === true));
    expect(joined && rig.serverState.mode === TanksMode.Versus && botTanksIn(rig.server.world).length === NONE
        && rig.server.world.resources.get(SceneLoader).active()?.path === arena.scene,
    "the host's VERSUS choice on a co-op server starts the free-for-all with no bots");
    expect([FIRST_PLAYER, SECOND_PLAYER].every(player => tankOf(rig.server.world, player)?.team === player), "every versus player is its own side");
    const hud = await rig.runUntil(() => host.row(TOP_ROW).includes(`first to ${config.freeForAll.killsToWin}`) && !host.row(TOP_ROW).includes("STAGE"));
    expect(hud, `the versus HUD shows the free-for-all goal: "${host.row(TOP_ROW).trim()}"`);
    setKills(rig.server.world, tankOf(rig.server.world, FIRST_PLAYER)!.entity, config.freeForAll.killsToWin);
    const won = await rig.runUntil(() => [host, friend].every(client => winnerIn(client.world) === FIRST_PLAYER && client.text().includes(`PLAYER ${FIRST_PLAYER} WINS`)));
    expect(won, "both players see the first player win the round");
    const reset = await rig.runUntil(() => [host, friend].every(client => winnerIn(client.world) === NO_PLAYER) && tankOf(rig.server.world, FIRST_PLAYER)?.kills === NONE);
    expect(reset && rig.serverState.mode === TanksMode.Versus, "the round resets and the match stays versus");
    const late = await rig.join("late versus player");
    const lateJoined = await rig.runUntil(() => late.ownTank()?.predicted === true && playerTanksIn(rig.server.world).length === THREE_PLAYERS);
    expect(lateJoined && tankOf(rig.server.world, THIRD_PLAYER)?.team === THIRD_PLAYER, "a late player joins the versus match with its own tank");
    for (const client of rig.clients) client.world.stop();
    rig.server.world.stop();
}

async function main(): Promise<void> {
    await checkCoopCampaign();
    await checkVersus();
    await checkFourPlayerHud();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(warnings.length === 0, `no network warnings logged${warnings.length > 0 ? ": " + warnings.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks co-op integration failures`);
        process.exit(1);
    }
    log("tanks co-op integration test OK");
    process.exit(0);
}

void main();
