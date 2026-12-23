import {App, EntityQuery} from "../../../src/engine/core";
import type {Entity, World} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {GhostOwner, NetworkClient, NetworkClientState} from "../../../src/engine/network";
import {LocalPosition} from "../../../src/engine/translation";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {ServerMode, TanksPhase} from "../../../demo/tanks/generated/config";
import {DESTROYED, isAlive, NO_PLAYER, Tank} from "../../../demo/tanks/scripts/components";
import {TankBot} from "../../../demo/tanks/scripts/bots/tankBot";
import {FlyingPiece} from "../../../demo/tanks/scripts/look/lookComponents";
import {HitStop} from "../../../demo/tanks/scripts/fx/hitStop";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const ONLINE_TERMINAL_SIZE = {columns: 100, rows: 30};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const NETWORK_SEED = 20261223;
const SETTLE_FRAMES = 5;
const MAX_WAIT_FRAMES = 10 * FRAMES_PER_SECOND;
const WRECK_FRAMES = 100;
const FLIGHT_FRAMES = 20;
const HELD_FRAMES = 30;
const PIECES = 9;
const MOST_HEARD = 4;
const LEAST_HEARD = 2;
const NONE = 0;
const ONE = 1;
const LANDING = "pieceLanding.wav";
const BANG = "tankExplosion.wav";
const NEVER_RESPAWNS = 1e6;

recordConsole();

interface PieceSighting {
    readonly x: number;
    readonly y: number;
    readonly landed: boolean;
}

interface WreckFrame {
    readonly pieces: ReadonlyMap<Entity, PieceSighting>;
    readonly landings: number;
    readonly heard: number;
    readonly bangs: number;
}

function piecesIn(world: World): Map<Entity, PieceSighting> {
    const pieces = new Map<Entity, PieceSighting>(), query = new EntityQuery(world, [FlyingPiece, LocalPosition]);
    query.stream({read: {piece: FlyingPiece, position: LocalPosition}}, {includeEntity: true}).forEach(({entity, piece, position}) => {
        pieces.set(entity, {x: position.x, y: position.y, landed: piece.landed});
    });
    query.dispose();
    return pieces;
}

function destroyTanks(world: World, chosen: (tank: Readonly<Tank>, owner: number) => boolean, most: number = Infinity): number {
    let destroyed = NONE;
    const query = new EntityQuery(world, [Tank, GhostOwner]);
    query.stream({read: {owner: GhostOwner}, write: {tank: Tank}}).forEach(({owner, tank}) => {
        if (destroyed >= most || !isAlive(tank) || !chosen(tank, owner.connectionId)) return;
        tank.hitPoints = DESTROYED;
        tank.respawnTick = NEVER_RESPAWNS;
        destroyed++;
    });
    query.dispose();
    return destroyed;
}

function isBot({playerNumber}: Readonly<Tank>): boolean {
    return playerNumber === NO_PLAYER;
}

class WreckWatch {
    public readonly frames: WreckFrame[] = [];
    private last: ReadonlyMap<Entity, PieceSighting>;
    private heardBefore: number;
    private bangsBefore: number;

    public constructor(private readonly world: World, private readonly sounds: TankSoundLog, private readonly step: () => Promise<void>) {
        this.last = piecesIn(world);
        this.heardBefore = sounds.playsOf(LANDING).length;
        this.bangsBefore = sounds.playsOf(BANG).length;
    }

    public async run(frames: number): Promise<readonly WreckFrame[]> {
        const from = this.frames.length;
        for (let frame = 0; frame < frames; frame++) {
            await this.step();
            const pieces = piecesIn(this.world), heard = this.sounds.playsOf(LANDING).length, bangs = this.sounds.playsOf(BANG).length;
            const landings = [...pieces].filter(([entity, {landed}]) => landed && this.last.get(entity)?.landed !== true).length;
            this.frames.push({pieces, landings, heard: heard - this.heardBefore, bangs: bangs - this.bangsBefore});
            this.last = pieces;
            this.heardBefore = heard;
            this.bangsBefore = bangs;
        }
        return this.frames.slice(from);
    }
}

function total(frames: readonly WreckFrame[], count: "landings" | "heard" | "bangs"): number {
    return frames.reduce((sum, frame) => sum + frame[count], NONE);
}

function framesLate(frames: readonly WreckFrame[]): number {
    let latest = NONE;
    frames.forEach((frame, index) => {
        if (frame.heard === NONE) return;
        let landedAt = index;
        while (landedAt >= NONE && frames[landedAt].landings === NONE) landedAt--;
        latest = Math.max(latest, landedAt < NONE ? Infinity : index - landedAt);
    });
    return latest;
}

function restingPiecesStay(frames: readonly WreckFrame[]): boolean {
    return frames.every((frame, index) => index === NONE || [...frames[index - ONE].pieces].every(([entity, before]) => {
        const now = frame.pieces.get(entity);
        return !before.landed || now === undefined || now.x === before.x && now.y === before.y;
    }));
}

function isStill(before: ReadonlyMap<Entity, PieceSighting>, after: ReadonlyMap<Entity, PieceSighting>): boolean {
    return before.size > NONE && [...before].every(([entity, {x, y}]) => after.get(entity)?.x === x && after.get(entity)?.y === y);
}

function expectWreck(name: string, frames: readonly WreckFrame[], wrecks: number): void {
    const landings = total(frames, "landings"), heard = total(frames, "heard"), late = framesLate(frames);
    const bangAt = frames.findIndex(({bangs}) => bangs > NONE), firstPiecesAt = frames.findIndex(({pieces}) => pieces.size > NONE), firstLandingAt = frames.findIndex(frame => frame.landings > NONE), firstHeardAt = frames.findIndex(frame => frame.heard > NONE);
    log(`${name}: bang in frame ${bangAt}, landings in frames ${frames.flatMap((frame, index) => frame.landings > NONE ? [index] : []).join(", ")}, heard in ${frames.flatMap((frame, index) => frame.heard > NONE ? [index] : []).join(", ")}`);
    expect(landings === wrecks * PIECES, `${name}: every blown piece lands (${landings} of ${wrecks * PIECES})`);
    expect(bangAt >= NONE && Math.abs(bangAt - firstPiecesAt) <= ONE && bangAt < firstLandingAt, `${name}: the bang comes with the pieces flying off (frames ${bangAt} and ${firstPiecesAt}), before the first landing (${firstLandingAt})`);
    expect(late === NONE && firstHeardAt === firstLandingAt, `${name}: each clink is heard in the frame a piece lands (at most ${late} frames late), from the first landing on`);
    expect(heard >= LEAST_HEARD && heard <= MOST_HEARD, `${name}: ${LEAST_HEARD} to ${MOST_HEARD} landings are heard (${heard})`);
    expect(restingPiecesStay(frames), `${name}: a landed piece stays where it came down`);
}

async function startSolo(sounds: TankSoundLog): Promise<TanksDriver> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world);
    sounds.install(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const driver = new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows));
    await driver.step(SETTLE_FRAMES);
    driver.tap(Key.Enter);
    const playing = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.bots().length >= ONE, MAX_WAIT_FRAMES);
    await driver.step(SETTLE_FRAMES);
    expect(playing, "PLAY starts a stage with bots");
    return driver;
}

async function checkSolo(): Promise<void> {
    const sounds = new TankSoundLog(), driver = await startSolo(sounds), watch = new WreckWatch(driver.world, sounds, () => driver.step());
    destroyTanks(driver.world, isBot, ONE);
    expectWreck("one wreck in the terminal", await watch.run(WRECK_FRAMES), ONE);
    const together = destroyTanks(driver.world, () => true);
    expect(together > ONE, `several tanks are destroyed in one frame (${together})`);
    expectWreck(`${together} tanks at once`, await watch.run(WRECK_FRAMES), together);
}

async function checkHeldTime(): Promise<void> {
    const sounds = new TankSoundLog(), driver = await startSolo(sounds), world = driver.world, watch = new WreckWatch(world, sounds, () => driver.step());
    destroyTanks(world, isBot, ONE);
    await watch.run(FLIGHT_FRAMES);

    world.resources.getOrCreate(HitStop).start(HELD_FRAMES);
    await watch.run(ONE);
    const atHitStop = piecesIn(world), duringHitStop = await watch.run(HELD_FRAMES - ONE);
    expect(isStill(atHitStop, piecesIn(world)) && total(duringHitStop, "heard") === NONE, "a hit stop holds the pieces in the air and no landing is heard");

    driver.tap(Key.Escape);
    await watch.run(ONE);
    const atPause = piecesIn(world), paused = driver.state.paused, duringPause = await watch.run(HELD_FRAMES);
    expect(paused && isStill(atPause, piecesIn(world)) && total(duringPause, "heard") === NONE, "a pause holds the pieces in the air and no landing is heard");
    driver.tap(Key.Escape);
    await watch.run(WRECK_FRAMES);
    expectWreck("a wreck held by a hit stop and a pause", watch.frames, ONE);
}

async function checkGuest(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS}), server = await startTanksServer(network, ServerMode.Coop);
    const world = new App({platform: projectPlatform()}).createDebugWorld(), client = world.resources.insert(new NetworkClient(network.clientTransport, network.now)), sounds = new TankSoundLog();
    await insertSaveData(world);
    sounds.install(world);
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(ONLINE_TERMINAL_SIZE)), TANKS_PROJECT);
    const step = async (): Promise<void> => {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
        world.step(FRAME_MS);
        await pendingWorkSettled();
    };
    client.connect(server.url);
    const seesBots = (): boolean => {
        const query = new EntityQuery(world, [Tank]);
        let bots = NONE;
        query.stream({read: {tank: Tank}}).forEach(({tank}) => {
            if (isBot(tank) && isAlive(tank)) bots++;
        });
        query.dispose();
        return bots > NONE;
    };
    let ready = false;
    for (let frame = 0; frame < MAX_WAIT_FRAMES && !ready; frame++) {
        await step();
        ready = client.state === NetworkClientState.Connected && seesBots();
    }
    const query = new EntityQuery(server.world, [TankBot]), bots: Entity[] = [];
    query.stream({read: {bot: TankBot}}, {includeEntity: true}).forEach(({entity}) => bots.push(entity));
    query.dispose();
    for (const bot of bots) server.world.entityManager.removeComponent(bot, TankBot);
    expect(ready, "a guest joins a team run and sees its bots");
    for (let frame = 0; frame < SETTLE_FRAMES; frame++) await step();
    const watch = new WreckWatch(world, sounds, step);
    destroyTanks(server.world, isBot, ONE);
    expectWreck("a wreck on the guest's screen", await watch.run(WRECK_FRAMES), ONE);
}

async function main(): Promise<void> {
    await checkSolo();
    await checkHeldTime();
    await checkGuest();
    finishTest("tanks wreck pieces integration test");
}

void main();
