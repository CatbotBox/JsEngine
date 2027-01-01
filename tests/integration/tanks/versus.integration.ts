import {PixelRenderSettings} from "../../../src/backends/pixels";
import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity, World} from "../../../src/engine/core";
import {GamepadButton, Input, Key, NO_MODIFIERS, PointerKind} from "../../../src/engine/input";
import {ACTION_NOT_HELD, ActionInput, GhostOwner, NetworkClient, NetworkClientState, NetworkStats, PredictedGhost} from "../../../src/engine/network";
import {SceneLoader} from "../../../src/engine/scene";
import {LocalPosition} from "../../../src/engine/translation";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {formatHudText} from "../../../src/engine/ui";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, startPixelsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {connectTouchControls, PHONE_SCREENS, PhonePixelPresenter} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {TerminalScreen} from "../../support/terminalScreen";
import {cutTexts, panelArea, panelShown, problemsBesideCoveredEdges, uncoveredArea} from "../../support/uiPanels";
import {movePointer, wrongButtonsUnderFinger} from "../../support/uiPointer";
import {projectPlatform} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {BACK_SOUND, CONFIRM_SOUND, MenuSoundTracker, MOVE_SOUND} from "../../support/tanks/menuSoundTracker";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {startTanksServer} from "../../support/tanks/tanksServer";
import type {TanksServer} from "../../support/tanks/tanksServer";
import {expect, finishTest, log, NETWORK_WARNINGS, recordConsole} from "../../support/integrationReport";
import {TANKS_HINTS} from "../../support/tanks/controlHints";
import {ServerMode, TanksConfig, TanksMode, TanksState} from "../../../demo/tanks/generated/resources";
import type {ArenaConfig, TankSpawnPoint} from "../../../demo/tanks/generated/resources";
import {isAlive, NO_PLAYER, Shell, Tank, TankRound} from "../../../demo/tanks/scripts/components";
import {TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {noiseKeyOf} from "../../../demo/tanks/scripts/seededNoise";
import {TanksMenuAction, TanksMenuButton} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {VersusKill, VersusMatch, VersusPhase, VersusStanding} from "../../../demo/tanks/scripts/versus/versusComponents";
import {TanksVersus} from "../../../demo/tanks/scripts/versus/versusState";

const NETWORK_SEED = 20261211;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_TICKS = TICKS_PER_SECOND;
const MAX_WAIT_TICKS = 12 * TICKS_PER_SECOND;
const ONE_TICK = 1;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const THIRD_SLOT = 3;
const FOURTH_SLOT = 4;
const FIRST_ROUND = 0;
const SECOND_ROUND = 1;
const FIRST_SPAWN_POINT = 0;
const SECOND_SPAWN_POINT = 1;
const MATCH_ROUNDS = 3;
const MATCH_ROUND_WINS = 2;
const EAST = 0;
const WEST = 8;
const NORTH = 12;
const CROSSING_SHOOTER_X = -28;
const CROSSING_ROW_Y = -12;
const CROSSING_TARGET_X = -6;
const CROSSING_START_Y = -5;
const CROSSING_FIRE_Y = -9.5;
const DUEL_ROW_Y = -17.5;
const DUEL_SHOOTER_X = 25;
const DUEL_TARGET_X = -5;
const TOP_ROW = 0;
const NEW_LINE = "\n";
const NO_MENU_SOUNDS = "";
const PAD = 0;
const PAD_ID = "scripted pad";
const STANDARD_MAPPING = true;
const PRESSED = true;
const RELEASED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const NO_KEYS: readonly Key[] = [];
const BOTS_FOR_ONE_PLAYER = 2;
const RANKING_TO_NOTE_ROWS = 2;
const FIRST_RANK_ROW = "1  P1";
const SECOND_RANK_ROW = "2  P2";
const NEXT_ROUND_NOTE = "next: ROUND 2/3";
const FILLED_PARTICIPANTS = 3;
const FULL_ARENA = 4;
const WIDE_KILLS_TO_WIN = 99;
const WIDE_KILLS = 98;
const HIGHEST_COUNT = 999;
const MATCH_OVER_PANEL = "matchOverPanel";
const PLATE_RIM_ROWS = 1;
const ROW_UNITS = 2;
const FRAME_TOLERANCE_ROWS = 0.01;
const ROW_DIGITS = 2;
const SCREEN_CORNER = {x: 0, y: 0};
const STAGE_CLEAR_STING = "musicStageClear.ogg";
const GAME_OVER_STING = "musicGameOver.ogg";
const ROUND_WON = "roundWon.wav";
const ROUND_LOST = "roundLost.wav";

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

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
    readonly spawnX: number;
    readonly spawnY: number;
    readonly predicted: boolean;
}

function tanksIn(world: World): TankView[] {
    const tanks: TankView[] = [];
    const query = new EntityQuery(world, [Tank, GhostOwner, LocalPosition]);
    query.stream({read: {tank: Tank, owner: GhostOwner, position: LocalPosition}, optional: {predicted: PredictedGhost}}, {includeEntity: true}).forEach(({entity, tank, owner, position, predicted}) => tanks.push({
        entity, owner: owner.connectionId, player: tank.playerNumber, team: tank.team, x: position.x, y: position.y, kills: tank.kills, alive: isAlive(tank),
        protectedUntilTick: tank.protectedUntilTick, spawnX: tank.spawnXUnits, spawnY: tank.spawnYUnits, predicted: predicted !== undefined,
    }));
    query.dispose();
    return tanks.sort((a, b) => a.team - b.team);
}

function tankOfSlot(world: World, slot: number): TankView | undefined {
    return tanksIn(world).find(tank => tank.team === slot);
}

function botTanksIn(world: World): TankView[] {
    return tanksIn(world).filter(tank => tank.player === NO_PLAYER);
}

function countIn(world: World, type: typeof Shell | typeof TankRound | typeof VersusKill): number {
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

interface StandingView {
    readonly slot: number;
    readonly bot: boolean;
    readonly wins: number;
    readonly kills: number;
    readonly deaths: number;
    readonly shots: number;
    readonly hits: number;
}

function standingsIn(world: World): StandingView[] {
    const standings: StandingView[] = [];
    const query = new EntityQuery(world, [VersusStanding]);
    query.stream({read: {standing: VersusStanding}}).forEach(({standing}) => standings.push({
        slot: standing.slot, bot: standing.bot, wins: standing.wins, kills: standing.kills, deaths: standing.deaths, shots: standing.shots, hits: standing.hits,
    }));
    query.dispose();
    return standings.sort((a, b) => a.slot - b.slot);
}

function standingOf(world: World, slot: number): StandingView | undefined {
    return standingsIn(world).find(standing => standing.slot === slot);
}

function matchIn(world: World): {phase: number; round: number; rematchReady: number; rematchVoters: number} | undefined {
    let found: {phase: number; round: number; rematchReady: number; rematchVoters: number} | undefined;
    const query = new EntityQuery(world, [VersusMatch]);
    query.stream({read: {match: VersusMatch}}).forEach(({match}) => {
        found = {phase: match.phase, round: match.round, rematchReady: match.rematchReady, rematchVoters: match.rematchVoters};
    });
    query.dispose();
    return found;
}

function serverPhase(server: TanksServer): number {
    return server.world.resources.get(TanksVersus).phase;
}

function placeTank(world: World, slot: number, x: number, y: number, heading: number): void {
    const query = new EntityQuery(world, [Tank, LocalPosition]);
    query.stream({write: {tank: Tank, position: LocalPosition}}).forEach(({tank, position}) => {
        if (tank.team !== slot) return;
        position.x = x;
        position.y = y;
        tank.heading = heading;
    });
    query.dispose();
}

function setKills(world: World, slot: number, kills: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}).forEach(({tank}) => {
        if (tank.team === slot) tank.kills = kills;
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

function isVulnerable(world: World, slot: number): boolean {
    const tank = tankOfSlot(world, slot);
    return tank !== undefined && tank.alive && world.time.tickCount >= tank.protectedUntilTick;
}

function farthestPointFrom(points: readonly TankSpawnPoint[], x: number, y: number): TankSpawnPoint {
    return [...points].sort((a, b) => Math.hypot(b.xUnits - x, b.yUnits - y) - Math.hypot(a.xUnits - x, a.yUnits - y))[FIRST_SPAWN_POINT];
}

function menuShows(world: World, action: TanksMenuAction): boolean {
    let found = false;
    const query = new EntityQuery(world, [TanksMenuButton]);
    query.stream({read: {button: TanksMenuButton}}).forEach(({button}) => {
        found ||= button.action === action;
    });
    query.dispose();
    return found;
}

function arenaOfRound(config: TanksConfig, round: number): ArenaConfig {
    const arenas = config.freeForAll.arenas;
    return config.arenas[arenas[round % arenas.length]];
}

class VersusClient {
    public readonly screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    public readonly sounds = new TankSoundLog();
    private held = new Set<Key>();

    public constructor(public readonly label: string, public readonly world: DebugWorld, public readonly client: NetworkClient, private readonly terminal: MemoryTerminal) {
        this.sounds.install(world);
    }

    public get config(): TanksConfig {
        return this.world.resources.get(TanksConfig);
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

    public tap(key: Key): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public connectPad(): void {
        this.world.resources.getOrCreate(Input).enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    }

    public tapPad(button: GamepadButton): void {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: PRESSED, value: FULL_PRESS});
        input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: RELEASED, value: NO_PRESS});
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

    public scene(): string | undefined {
        return this.world.resources.get(SceneLoader).active()?.path;
    }

    public playing(): boolean {
        return this.client.state === NetworkClientState.Connected && this.world.resources.get(TanksState).mode === TanksMode.Versus && this.ownTank()?.predicted === true;
    }
}

class VersusRig {
    public readonly clients: VersusClient[] = [];

    public constructor(public readonly network: MemoryNetwork, public readonly server: TanksServer) {
    }

    public get config(): TanksConfig {
        return this.server.world.resources.get(TanksConfig);
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network.advance(TICK_MS);
            this.server.world.step(TICK_MS);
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

    public async joined(label: string, configure: (config: TanksConfig) => void): Promise<VersusClient> {
        const client = await this.join(label, configure);
        await this.runUntil(() => client.client.state === NetworkClientState.Connected);
        return client;
    }

    public async join(label: string, configure: (config: TanksConfig) => void, phoneOrTerminal?: PhoneScreen): Promise<VersusClient> {
        const world = new App({platform: projectPlatform()}).createDebugWorld();
        const client = world.resources.insert(new NetworkClient(this.network.clientTransport, this.network.now));
        await insertSaveData(world);
        const terminal = new MemoryTerminal(TERMINAL_SIZE);
        if (phoneOrTerminal === undefined) await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
        else await startPixelsDemo(world, new PhonePixelPresenter(phoneOrTerminal, phoneOrTerminal.covered), TANKS_PROJECT);
        configure(world.resources.get(TanksConfig));
        const joined = new VersusClient(label, world, client, terminal);
        this.clients.push(joined);
        client.connect(this.server.url);
        return joined;
    }


    public stop(): void {
        for (const client of this.clients) client.world.stop();
        this.server.world.stop();
    }
}

async function startRig(configure: (config: TanksConfig) => void): Promise<VersusRig> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startTanksServer(network, ServerMode.Versus);
    configure(server.world.resources.get(TanksConfig));
    return new VersusRig(network, server);
}

function shortMatch(config: TanksConfig): void {
    config.freeForAll.rounds = MATCH_ROUNDS;
    config.freeForAll.roundWinsToWin = MATCH_ROUND_WINS;
}

async function shoot(rig: VersusRig, shooter: VersusClient): Promise<boolean> {
    shooter.hold([Key.Space]);
    const fired = await rig.runUntil(() => countIn(shooter.world, Shell) > NONE);
    shooter.hold(NO_KEYS);
    return fired;
}

async function checkMovingShotAndFeed(rig: VersusRig, first: VersusClient, second: VersusClient): Promise<void> {
    log("--- shooting a moving opponent: no misprediction, and the kill feed tells everyone");
    const server = rig.server.world;
    placeTank(server, FIRST_PLAYER, CROSSING_SHOOTER_X, CROSSING_ROW_Y, EAST);
    placeTank(server, SECOND_PLAYER, CROSSING_TARGET_X, CROSSING_START_Y, NORTH);
    const placed = await rig.runUntil(() => isVulnerable(server, SECOND_PLAYER) && [first, second].every(client => {
        const shooter = tankOfSlot(client.world, FIRST_PLAYER), target = tankOfSlot(client.world, SECOND_PLAYER);
        return shooter?.x === CROSSING_SHOOTER_X && shooter.y === CROSSING_ROW_Y && target?.x === CROSSING_TARGET_X && target.y === CROSSING_START_Y;
    }));
    await rig.run(SETTLE_TICKS);
    second.hold([Key.W]);
    await rig.runUntil(() => (tankOfSlot(first.world, SECOND_PLAYER)?.y ?? CROSSING_START_Y) <= CROSSING_FIRE_Y);
    const before = first.mispredictions();
    const fired = await shoot(rig, first);
    const destroyed = await rig.runUntil(() => tankOfSlot(server, SECOND_PLAYER)?.alive === false);
    second.hold(NO_KEYS);
    const credited = await rig.runUntil(() => first.ownTank()?.kills === ONE && countIn(first.world, Shell) === NONE);
    await rig.run(SETTLE_TICKS);
    expect(placed && fired && destroyed && credited, "the first player's shell destroys the second player driving across its path");
    expect(first.mispredictions() === before, `hitting the moving opponent costs the shooter no misprediction (${before} -> ${first.mispredictions()})`);
    const line = formatHudText(rig.config.freeForAll.hud.killFeedFormat, {killer: "P1", victim: "P2"});
    const fed = await rig.runUntil(() => [first, second].every(client => client.text().includes(line)));
    expect(fed && countIn(server, VersusKill) === ONE, `both players see the kill feed line "${line}"`);
    const gone = await rig.runUntil(() => [first, second].every(client => !client.text().includes(line)));
    expect(gone && countIn(server, VersusKill) === NONE, "the kill feed line goes away after a few seconds");
    const shooter = standingOf(server, FIRST_PLAYER), victim = standingOf(server, SECOND_PLAYER);
    expect(shooter?.kills === ONE && shooter.shots === ONE && shooter.hits === ONE && victim?.deaths === ONE,
        `the standings count the kill, the shot, the hit and the death (${JSON.stringify(shooter)}, ${JSON.stringify(victim)})`);
}

async function checkFarthestSpawn(rig: VersusRig, first: VersusClient, second: VersusClient): Promise<void> {
    log("--- a destroyed tank respawns at the spawn point farthest from its enemies");
    const server = rig.server.world, points = arenaOfRound(rig.config, FIRST_ROUND).spawnPoints;
    await rig.runUntil(() => isVulnerable(server, SECOND_PLAYER));
    placeTank(server, FIRST_PLAYER, DUEL_SHOOTER_X, DUEL_ROW_Y, WEST);
    placeTank(server, SECOND_PLAYER, DUEL_TARGET_X, DUEL_ROW_Y, EAST);
    const placed = await rig.runUntil(() => [first, second].every(client => tankOfSlot(client.world, FIRST_PLAYER)?.x === DUEL_SHOOTER_X && tankOfSlot(client.world, SECOND_PLAYER)?.x === DUEL_TARGET_X));
    await rig.run(SETTLE_TICKS);
    const expected = farthestPointFrom(points, DUEL_SHOOTER_X, DUEL_ROW_Y), slotPoint = points[SECOND_SPAWN_POINT];
    const fired = await shoot(rig, first);
    const destroyed = await rig.runUntil(() => tankOfSlot(server, SECOND_PLAYER)?.alive === false);
    const chosen = tankOfSlot(server, SECOND_PLAYER);
    expect(placed && fired && destroyed && chosen?.spawnX === expected.xUnits && chosen.spawnY === expected.yUnits && (expected.xUnits !== slotPoint.xUnits || expected.yUnits !== slotPoint.yUnits),
        `with the shooter at (${DUEL_SHOOTER_X}, ${DUEL_ROW_Y}) the victim respawns at the farthest point (${expected.xUnits}, ${expected.yUnits}), not its own (${slotPoint.xUnits}, ${slotPoint.yUnits}): chose (${chosen?.spawnX}, ${chosen?.spawnY})`);
    await rig.runUntil(() => second.ownTank()?.alive === false);
    const before = second.mispredictions();
    const respawned = await rig.runUntil(() => second.ownTank()?.alive === true && second.ownTank()?.x === expected.xUnits && second.ownTank()?.y === expected.yUnits);
    await rig.run(SETTLE_TICKS);
    expect(respawned && second.mispredictions() === before, `the victim predicts its respawn there without a misprediction (${before} -> ${second.mispredictions()})`);
}

async function firstTickShowing(rig: VersusRig, client: VersusClient, line: string): Promise<string> {
    await rig.runUntil(() => client.text().includes(line));
    return client.text();
}

function rankedWithoutGaps(text: string, lineAfterRanking: string): boolean {
    const firstRow = text.indexOf(FIRST_RANK_ROW), secondRow = text.indexOf(SECOND_RANK_ROW), nextLine = text.indexOf(lineAfterRanking);
    return firstRow >= NONE && secondRow > firstRow && nextLine > secondRow && text.slice(secondRow, nextLine).split(NEW_LINE).length - ONE === RANKING_TO_NOTE_ROWS;
}

async function checkRoundWin(rig: VersusRig, first: VersusClient, second: VersusClient): Promise<void> {
    log("--- a round win shows the ranking, then the next round starts on the next arena");
    const server = rig.server.world, hud = rig.config.freeForAll.hud;
    setKills(server, FIRST_PLAYER, rig.config.freeForAll.killsToWin);
    const heading = formatHudText(hud.roundWinFormat, {winner: "PLAYER 1", round: FIRST_ROUND + ONE});
    const text = await firstTickShowing(rig, first, heading), ranked = text.includes("100%") && rankedWithoutGaps(text, NEXT_ROUND_NOTE);
    expect(ranked, "on the first tick the panel shows, the ranking puts P1 (a win, two kills, 100% accuracy) above P2 and has no rows for absent participants");
    if (!ranked) log(text);
    const shown = await rig.runUntil(() => [first, second].every(client => winnerIn(client.world) === FIRST_PLAYER && client.text().includes(heading) && client.text().includes(hud.rankHeader)));
    expect(shown && serverPhase(rig.server) === VersusPhase.Results, `both players see "${heading}" over the ranking`);
    await rig.run(SETTLE_TICKS);
    const settled = rankedWithoutGaps(first.text(), NEXT_ROUND_NOTE);
    expect(settled, "and the ranking stays the same afterwards");
    if (!settled) log(first.text());
    expect(standingOf(server, FIRST_PLAYER)?.wins === ONE && standingOf(server, SECOND_PLAYER)?.wins === NONE, "the round win is counted for P1");
    const stung = await rig.runUntil(() => first.sounds.playsOf(STAGE_CLEAR_STING).length === ONE && second.sounds.playsOf(GAME_OVER_STING).length === ONE);
    expect(stung && first.sounds.playsOf(ROUND_WON).length === ONE && second.sounds.playsOf(ROUND_LOST).length === ONE
        && first.sounds.playsOf(GAME_OVER_STING).length === NONE && second.sounds.playsOf(STAGE_CLEAR_STING).length === NONE,
    "the winner hears the win jingle and sting, the loser the losing ones");
    const nextArena = arenaOfRound(rig.config, SECOND_ROUND), counted = await rig.runUntil(() => [first, second].every(client => client.scene() === nextArena.scene
        && matchIn(client.world)?.phase === VersusPhase.Countdown && matchIn(client.world)?.round === SECOND_ROUND));
    expect(counted && serverPhase(rig.server) === VersusPhase.Countdown && tanksIn(server).length === NONE, `the next round counts down on ${nextArena.name} with an empty arena`);
    const points = nextArena.spawnPoints, mispredictions = first.mispredictions();
    const started = await rig.runUntil(() => [first, second].every(client => client.playing()) && tankOfSlot(first.world, FIRST_PLAYER)?.x === points[FIRST_SPAWN_POINT].xUnits
        && tankOfSlot(first.world, SECOND_PLAYER)?.x === points[SECOND_SPAWN_POINT].xUnits && first.ownTank()?.kills === NONE);
    await rig.run(SETTLE_TICKS);
    expect(started && serverPhase(rig.server) === VersusPhase.Round && first.mispredictions() === mispredictions, "round 2 spawns both players at their own spawn points with no kills");
    const goal = formatHudText(hud.goalFormat, {round: SECOND_ROUND + ONE, rounds: MATCH_ROUNDS, kills: rig.config.freeForAll.killsToWin});
    expect([first, second].every(client => client.row(TOP_ROW).includes(goal)), `the HUD shows "${goal}"`);
}

async function checkMatchOverAndRematch(rig: VersusRig, first: VersusClient, second: VersusClient): Promise<void> {
    log("--- the match point win ends the match; both voting REMATCH starts a new one");
    const server = rig.server.world, hud = rig.config.freeForAll.hud;
    second.tap(Key.Escape);
    expect(await rig.runUntil(() => menuShows(second.world, TanksMenuAction.Resume)), "Esc during a round opens the pause menu");
    setKills(server, FIRST_PLAYER, rig.config.freeForAll.killsToWin);
    const firstSight = await firstTickShowing(rig, first, hud.matchOverHeading), noVotes = formatHudText(hud.rematchFormat, {ready: NONE, voters: TWO});
    const overRanked = rankedWithoutGaps(firstSight, noVotes);
    expect(overRanked, "on the first tick MATCH OVER shows, its ranking lists both players with no blank rows");
    if (!overRanked) log(firstSight);
    const winner = formatHudText(hud.matchWinFormat, {winner: "PLAYER 1"});
    const over = await rig.runUntil(() => [first, second].every(client => client.text().includes(hud.matchOverHeading) && client.text().includes(winner)
        && menuShows(client.world, TanksMenuAction.Retry) && menuShows(client.world, TanksMenuAction.QuitToTitle)));
    expect(over && serverPhase(rig.server) === VersusPhase.MatchOver, `the second round win ends the match: both see "${winner}" with REMATCH and TITLE`);
    await rig.run(SETTLE_TICKS);
    expect(!menuShows(second.world, TanksMenuAction.Resume), "MATCH OVER closes a pause menu left open");
    const panel = first.text(), hint = TANKS_HINTS.matchOver.keys;
    const fits = ["REMATCH", "TITLE", hint, hud.rankHeader].every(line => panel.includes(line));
    expect(fits, "the MATCH OVER panel fits 80x24 with its ranking, both buttons and the hint");
    if (!fits) log(panel);
    const menuSounds = new MenuSoundTracker(first.sounds), opened = menuSounds.takeHeard();
    const heard: string[] = [];
    first.connectPad();
    for (const button of [GamepadButton.DPadDown, GamepadButton.DPadUp, GamepadButton.East, GamepadButton.DPadUp]) {
        first.tapPad(button);
        await rig.run(SETTLE_TICKS);
        heard.push(menuSounds.takeHeard());
    }
    expect(opened === NO_MENU_SOUNDS && heard.join() === [MOVE_SOUND, MOVE_SOUND, BACK_SOUND, MOVE_SOUND].join(),
        `MATCH OVER opens in silence, the d-pad makes the move sound and East to TITLE the back sound (${heard.join()})`);
    first.tapPad(GamepadButton.Start);
    await rig.run(SETTLE_TICKS);
    first.tap(Key.Escape);
    await rig.run(SETTLE_TICKS);
    const backSounds = menuSounds.takeHeard();
    expect(!menuShows(first.world, TanksMenuAction.Resume) && backSounds === BACK_SOUND && first.text().includes(hud.matchOverHeading), `Start and Esc on MATCH OVER open no pause menu, and Esc moves to TITLE (${backSounds})`);
    first.tapPad(GamepadButton.DPadUp);
    await rig.run(SETTLE_TICKS);
    menuSounds.takeHeard();
    first.tap(Key.Enter);
    const halfReady = formatHudText(hud.rematchFormat, {ready: ONE, voters: TWO});
    const voted = await rig.runUntil(() => [first, second].every(client => client.text().includes(halfReady)));
    expect(voted && serverPhase(rig.server) === VersusPhase.MatchOver, `one REMATCH vote is not enough: both see "${halfReady}"`);
    expect(menuSounds.takeHeard() === CONFIRM_SOUND, "REMATCH makes the confirm sound once");
    second.tap(Key.Enter);
    const firstArena = arenaOfRound(rig.config, FIRST_ROUND);
    const rematched = await rig.runUntil(() => [first, second].every(client => matchIn(client.world)?.round === FIRST_ROUND && client.scene() === firstArena.scene
        && !client.text().includes(hud.matchOverHeading)));
    expect(rematched && standingsIn(server).every(standing => standing.wins === NONE && standing.kills === NONE && standing.deaths === NONE && standing.shots === NONE),
        `both votes start a new match on ${firstArena.name} with the standings cleared`);
    const playing = await rig.runUntil(() => [first, second].every(client => client.playing()) && serverPhase(rig.server) === VersusPhase.Round);
    expect(playing, "the rematch's first round starts after the countdown");
}

async function checkMatch(): Promise<void> {
    log("--- two players play a versus match");
    const rig = await startRig(shortMatch);
    const first = await rig.joined("first player", shortMatch), second = await rig.joined("second player", shortMatch);
    const joined = await rig.runUntil(() => [first, second].every(client => client.playing()) && serverPhase(rig.server) === VersusPhase.Round);
    expect(joined && botTanksIn(rig.server.world).length === NONE && first.ownTank()?.player === FIRST_PLAYER && second.ownTank()?.player === SECOND_PLAYER,
        "two players fill the match without bots, as P1 and P2");
    await checkMovingShotAndFeed(rig, first, second);
    await checkFarthestSpawn(rig, first, second);
    await checkRoundWin(rig, first, second);
    await checkMatchOverAndRematch(rig, first, second);
    rig.stop();
}

function botNoiseKeysIn(world: World): {slot: number; key: number}[] {
    const keys: {slot: number; key: number}[] = [];
    const query = new EntityQuery(world, [TankBot, Tank]);
    query.stream({read: {bot: TankBot, tank: Tank}}).forEach(({bot, tank}) => keys.push({slot: tank.team, key: bot.noiseKey}));
    query.dispose();
    return keys;
}

async function checkBots(): Promise<void> {
    log("--- bots fill empty slots and leave as players join");
    const fill = (config: TanksConfig): void => {
        config.freeForAll.minParticipants = FILLED_PARTICIPANTS;
    };
    const rig = await startRig(fill), server = rig.server.world;
    const first = await rig.joined("lone player", fill);
    const filled = await rig.runUntil(() => first.playing() && botTanksIn(server).length === BOTS_FOR_ONE_PLAYER && botTanksIn(first.world).length === BOTS_FOR_ONE_PLAYER);
    const bots = botTanksIn(server);
    expect(filled && bots.every(bot => bot.owner < NONE) && new Set(bots.map(bot => bot.owner)).size === BOTS_FOR_ONE_PLAYER && bots.map(bot => bot.team).join() === `${SECOND_PLAYER},${THIRD_SLOT}`,
        `a lone player gets two bots, each its own side with its own owner (${bots.map(bot => `team ${bot.team} owner ${bot.owner}`).join(", ")})`);
    const round = matchIn(server)?.round ?? FIRST_ROUND, keys = botNoiseKeysIn(server);
    expect(keys.length === BOTS_FOR_ONE_PLAYER && keys.every(({slot, key}) => key === noiseKeyOf(round, slot)), "each bot rolls its noise from the round and its slot, not from its entity handle");
    const row = await rig.runUntil(() => ["[P1 0]", "B2 0", "B3 0"].every(entry => first.row(TOP_ROW).includes(entry)));
    expect(row, `the HUD lists the player and both bots: "${first.row(TOP_ROW).trim()}"`);
    const second = await rig.joined("joining player", fill);
    const replaced = await rig.runUntil(() => second.playing() && botTanksIn(server).length === ONE && standingsIn(server).filter(standing => standing.bot).length === ONE);
    expect(replaced && second.ownTank()?.player === SECOND_PLAYER && tankOfSlot(server, THIRD_SLOT)?.player === NO_PLAYER, "a joining player takes a bot's slot as P2 and one bot stays");
    second.client.disconnect();
    const refilled = await rig.runUntil(() => botTanksIn(server).length === BOTS_FOR_ONE_PLAYER && standingsIn(server).filter(standing => standing.bot).length === BOTS_FOR_ONE_PLAYER);
    expect(refilled, "when the player leaves, a bot takes its slot again");
    first.client.disconnect();
    const emptied = await rig.runUntil(() => tanksIn(server).length === NONE && standingsIn(server).length === NONE && serverPhase(rig.server) === VersusPhase.Waiting);
    expect(emptied, "an empty server drops its bots and waits");
    rig.stop();
}

async function checkHudFit(): Promise<void> {
    log("--- the top row fits 80x24 with four participants");
    const full = (config: TanksConfig): void => {
        config.freeForAll.minParticipants = FULL_ARENA;
        config.freeForAll.killsToWin = WIDE_KILLS_TO_WIN;
    };
    const rig = await startRig(full), server = rig.server.world;
    const first = await rig.joined("first player", full), second = await rig.joined("second player", full);
    const four = await rig.runUntil(() => [first, second].every(client => client.playing()) && tanksIn(first.world).length === FULL_ARENA);
    holdBotsStill(server);
    for (const slot of [FIRST_PLAYER, SECOND_PLAYER, THIRD_SLOT, FOURTH_SLOT]) setKills(server, slot, WIDE_KILLS);
    const hud = rig.config.freeForAll.hud, goal = formatHudText(hud.goalFormat, {round: FIRST_ROUND + ONE, rounds: rig.config.freeForAll.rounds, kills: WIDE_KILLS_TO_WIN});
    const entries = [`[*P1 ${WIDE_KILLS}]`, `*P2 ${WIDE_KILLS}`, `*B3 ${WIDE_KILLS}`, `*B4 ${WIDE_KILLS}`, goal];
    const fits = await rig.runUntil(() => entries.every(entry => first.row(TOP_ROW).includes(entry)));
    expect(four && fits && first.row(TOP_ROW).length <= TERMINAL_SIZE.columns, `the widest four-participant top row fits on one 80-column line, leaders marked: "${first.row(TOP_ROW).trimEnd()}"`);
    rig.stop();
}

function fillStandings(world: World): void {
    const query = new EntityQuery(world, [VersusStanding]);
    query.stream({write: {standing: VersusStanding}}).forEach(({standing}) => {
        Object.assign(standing, {kills: HIGHEST_COUNT, deaths: HIGHEST_COUNT, shots: HIGHEST_COUNT, hits: HIGHEST_COUNT});
    });
    query.dispose();
}

async function checkMatchOverOnPhone(phone: PhoneScreen): Promise<void> {
    log(`--- MATCH OVER with four participants on ${phone.label}`);
    const oneRound = (config: TanksConfig): void => {
        Object.assign(config.freeForAll, {minParticipants: FULL_ARENA, rounds: ONE, roundWinsToWin: ONE});
    };
    const rig = await startRig(oneRound), server = rig.server.world, client = await rig.join("a phone", oneRound, phone), {world} = client;
    if (phone.hasTouchControls) connectTouchControls(world);
    expect(await rig.runUntil(() => client.playing() && tanksIn(server).length === FULL_ARENA), "a player and three bots play");
    holdBotsStill(server);
    fillStandings(server);
    setKills(server, FIRST_PLAYER, rig.config.freeForAll.killsToWin);
    expect(await rig.runUntil(() => panelShown(world, MATCH_OVER_PANEL)), "winning the only round ends the match");
    movePointer(world, SCREEN_CORNER, PointerKind.Touch);
    await rig.run(SETTLE_TICKS);
    expect(standingsIn(world).length === FULL_ARENA, "the ranking lists all four");
    const pixelsPerColumn = world.resources.get(PixelRenderSettings).pixelsPerScreenUnitX, screen = {columns: phone.widthPx / pixelsPerColumn, rows: phone.heightPx / pixelsPerColumn / ROW_UNITS};
    const area = panelArea(world, MATCH_OVER_PANEL), free = uncoveredArea(world, screen), problems = problemsBesideCoveredEdges(world, MATCH_OVER_PANEL, screen), cut = cutTexts(world, MATCH_OVER_PANEL);
    const above = area.y - PLATE_RIM_ROWS - free.y, below = free.y + free.height - area.y - area.height - PLATE_RIM_ROWS;
    expect(problems.length === NONE && Math.min(above, below) >= -FRAME_TOLERANCE_ROWS, `it stays clear of the covered edges with its frame (${above.toFixed(ROW_DIGITS)} rows left above, ${below.toFixed(ROW_DIGITS)} below; ${problems})`);
    expect(cut.length === NONE, `every text is whole (${cut.join("; ")})`);
    const wrong = await wrongButtonsUnderFinger(world, MATCH_OVER_PANEL, () => rig.run(ONE_TICK));
    expect(wrong.length === NONE, `a finger presses the button it is on (${wrong.join("; ")})`);
    rig.stop();
}

async function main(): Promise<void> {
    await checkMatch();
    await checkBots();
    await checkHudFit();
    for (const phone of PHONE_SCREENS) await checkMatchOverOnPhone(phone);
    finishTest("tanks versus integration test");
}

void main();
