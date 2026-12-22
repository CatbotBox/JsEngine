import {App, createSystems, EntityQuery, NetworkRoles, PlaySessions} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {AudioMixer, MASTER_BUS_INDEX} from "../../../src/engine/audio";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, networkLinkSettingsOf, NetworkServer} from "../../../src/engine/network";
import {SceneLoader} from "../../../src/engine/scene";
import type {SchemaEntry} from "../../../src/engine/scene";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryNetwork, memoryNetworkUrl} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import type {PlayedSound} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {ServerMode, TanksConfig, TanksPhase} from "../../../demo/tanks/generated/config";
import type {TanksMusicConfig} from "../../../demo/tanks/generated/config";
import {NO_PLAYER, Tank} from "../../../demo/tanks/scripts/components";
import {TITLE_SCENE_FILE} from "../../../demo/tanks/scripts/flow/runPhases";
import {MUSIC_BUS_NAME} from "../../../src/engine/audio/music";
import {EFFECTS_BUS} from "../../../demo/tanks/scripts/audio/tankSoundPlayer";

const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const EXTRA_FRAMES = 2;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const STAGE_CLEAR_FRAMES = 6 * FRAMES_PER_SECOND;
const PHASE_CHANGE_FRAMES = 10;
const FIRE_FRAMES = 10;
const FIRST_STAGE = 0;
const SECOND_STAGE = 1;
const SILENT = 0;
const FULL_VOLUME = 1;
const HALF = 0.5;
const GAIN_TOLERANCE = 1e-9;
const FADE_STEP_TOLERANCE = 1;
const ONE_PLAY = 1;
const TWO_PLAYS = 2;
const NO_PLAYS = 0;
const CHANGED_MASTER_VOLUME = 0.8;
const CHANGED_MUSIC_VOLUME = 0.25;
const CHANGED_EFFECTS_VOLUME = 0.6;
const NETWORK_SEED = 20261210;
const ANY_FREE_PORT = 0;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const MAX_ONLINE_TICKS = 10 * FRAMES_PER_SECOND;
const FIRST_PLAYER = 1;

const TITLE = "musicTitle.wav";
const BATTLE = "musicBattle.wav";
const BATTLE_INTENSE = "musicBattleIntense.wav";
const STAGE_CLEAR_STING = "musicStageClear.wav";
const GAME_OVER_STING = "musicGameOver.wav";
const MUSIC_FILES = [TITLE, BATTLE, BATTLE_INTENSE, STAGE_CLEAR_STING, GAME_OVER_STING];
const FIRE_SOUND = "fire.wav";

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
recorder.warn = () => undefined;
recorder.log = () => undefined;
consoleOverride.removeConsoleEventListener(originalConsole);
consoleOverride.addConsoleEventListener(recorder);

function closeTo(value: number, expected: number): boolean {
    return Math.abs(value - expected) < GAIN_TOLERANCE;
}

function framesOf(ms: number): number {
    return Math.ceil(ms / FRAME_MS) + EXTRA_FRAMES;
}

function rising(gains: readonly number[]): boolean {
    return gains.every((gain, index) => index === 0 || gain >= gains[index - 1]);
}

function falling(gains: readonly number[]): boolean {
    return gains.every((gain, index) => index === 0 || gain <= gains[index - 1]);
}

function fadedOut(gains: readonly number[], fadeMs: number): boolean {
    return falling(gains.slice(gains.indexOf(Math.max(...gains)))) && gains[gains.length - 1] <= FRAME_MS / fadeMs + GAIN_TOLERANCE;
}

function lastOf(plays: readonly PlayedSound[]): PlayedSound | undefined {
    return plays[plays.length - 1];
}

function fadeSteps(gains: readonly number[], target: number): number {
    return gains.findIndex(gain => closeTo(gain, target));
}

class MusicRun {
    public readonly sounds = new TankSoundLog();

    public constructor(public readonly world: World, public readonly driver: TanksDriver) {
    }

    public get music(): TanksMusicConfig {
        return this.driver.config.music;
    }

    public musicPlayCount(): number {
        return MUSIC_FILES.reduce((count, file) => count + this.sounds.playsOf(file).length, NO_PLAYS);
    }

    public first(file: string): PlayedSound | undefined {
        return this.sounds.playsOf(file)[0];
    }

    public latest(file: string): PlayedSound | undefined {
        return lastOf(this.sounds.playsOf(file));
    }

    public gainOf(play: PlayedSound): number {
        return this.sounds.lastGainOf(play);
    }
}

async function startRun(): Promise<MusicRun> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    await insertSaveData(world);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    return new MusicRun(world, new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)));
}

async function checkTitleMusic(run: MusicRun): Promise<PlayedSound | undefined> {
    await run.driver.step(SETTLE_FRAMES);
    run.sounds.install(run.world);
    await run.driver.step();
    const title = run.first(TITLE);
    expect(title !== undefined && title.loop && title.gain === SILENT && title.bus !== MASTER_BUS_INDEX && run.musicPlayCount() === ONE_PLAY,
        `the title screen plays no music until an audio host is there, then starts one looping title track from silence on its own bus (${run.musicPlayCount()} music plays)`);
    if (title === undefined) return undefined;
    await run.driver.step(framesOf(run.music.crossfadeMs));
    const gains = run.sounds.gainsSetOn(title.voice), steps = fadeSteps(gains, FULL_VOLUME), expectedSteps = Math.ceil(run.music.crossfadeMs / FRAME_MS);
    expect(closeTo(run.gainOf(title), FULL_VOLUME) && rising(gains) && Math.abs(steps - expectedSteps) <= FADE_STEP_TOLERANCE,
        `the title track crossfades in over ${run.music.crossfadeMs} ms (${steps} frames to full volume, expected ${expectedSteps})`);
    return title;
}

async function checkBusVolumes(run: MusicRun, musicBus: number): Promise<number | undefined> {
    const config = run.driver.config, mixer = run.world.resources.get(AudioMixer);
    const busVolume = (name: string) => mixer.buses.find(bus => bus.name === name)?.volume;
    expect(mixer.volume === config.masterVolume && busVolume(MUSIC_BUS_NAME) === config.music.volume && busVolume(EFFECTS_BUS) === config.sounds.volume,
        `the mixer starts at the configured volumes (master ${mixer.volume}, music ${busVolume(MUSIC_BUS_NAME)}, sfx ${busVolume(EFFECTS_BUS)})`);
    const masterVolume = config.masterVolume, musicVolume = config.music.volume, effectsVolume = config.sounds.volume;
    const sentBefore = run.sounds.busGainCount();
    config.masterVolume = CHANGED_MASTER_VOLUME;
    config.music.volume = CHANGED_MUSIC_VOLUME;
    config.sounds.volume = CHANGED_EFFECTS_VOLUME;
    await run.driver.step();
    const sent = run.sounds.busGainsSince(sentBefore);
    const effects = sent.find(gain => gain.bus !== MASTER_BUS_INDEX && gain.bus !== musicBus);
    expect(sent.some(gain => gain.bus === MASTER_BUS_INDEX && closeTo(gain.gain, CHANGED_MASTER_VOLUME)) && sent.some(gain => gain.bus === musicBus && closeTo(gain.gain, CHANGED_MUSIC_VOLUME))
        && effects !== undefined && closeTo(effects.gain, CHANGED_EFFECTS_VOLUME),
    `changing the master, music and sound volumes in config sends each bus its new gain (${JSON.stringify(sent)})`);
    const restoredBefore = run.sounds.busGainCount();
    config.masterVolume = masterVolume;
    config.music.volume = musicVolume;
    config.sounds.volume = effectsVolume;
    await run.driver.step();
    expect(run.sounds.busGainsSince(restoredBefore).length > NO_PLAYS, "restoring the volumes sends the buses their gains again");
    return effects?.bus;
}

async function checkBattleMusic(run: MusicRun, title: PlayedSound): Promise<PlayedSound | undefined> {
    const driver = run.driver;
    driver.tap(Key.Enter);
    const started = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    const battle = run.first(BATTLE);
    expect(started && battle !== undefined && battle.loop && battle.bus === title.bus && !run.sounds.isStopped(title.voice),
        "starting a run starts the looping battle track on the music bus while the title track is still fading out");
    if (battle === undefined) return undefined;
    await driver.step(framesOf(run.music.crossfadeMs));
    expect(run.sounds.isStopped(title.voice) && fadedOut(run.sounds.gainsSetOn(title.voice), run.music.crossfadeMs), "the title track fades out to silence and stops");
    expect(closeTo(run.gainOf(battle), FULL_VOLUME) && rising(run.sounds.gainsSetOn(battle.voice)), `the battle track fades in to full volume (${run.gainOf(battle)})`);
    return battle;
}

async function checkEffectsBus(run: MusicRun, musicBus: number, effectsBus: number | undefined): Promise<void> {
    run.driver.hold([Key.Space]);
    await run.driver.step(FIRE_FRAMES);
    run.driver.hold([]);
    const fire = run.first(FIRE_SOUND);
    expect(fire !== undefined && fire.bus === effectsBus && fire.bus !== musicBus && fire.bus !== MASTER_BUS_INDEX,
        `tank sound effects play on the sfx bus that sounds.volume drives (fire on bus ${fire?.bus}, sfx bus ${effectsBus}, music bus ${musicBus})`);
}

async function checkPauseDucking(run: MusicRun, battle: PlayedSound): Promise<void> {
    const music = run.music;
    run.driver.tap(Key.Escape);
    await run.driver.step(framesOf(music.pauseDuckMs));
    expect(run.driver.state.paused && closeTo(run.gainOf(battle), music.pausedVolume) && !run.sounds.isStopped(battle.voice),
        `pausing ducks the battle track to ${music.pausedVolume} (${run.gainOf(battle)})`);
    run.driver.tap(Key.Escape);
    await run.driver.step(framesOf(music.pauseDuckMs));
    expect(!run.driver.state.paused && closeTo(run.gainOf(battle), FULL_VOLUME), `resuming brings the battle track back to full volume (${run.gainOf(battle)})`);
}

async function checkIntensity(run: MusicRun, battle: PlayedSound): Promise<PlayedSound | undefined> {
    const driver = run.driver, music = run.music, killsToWin = driver.config.stages[driver.state.stage].killsToWin;
    driver.setPlayerKills(killsToWin - music.intensityKillsFromWin);
    await driver.step(framesOf(music.crossfadeMs));
    const intense = run.first(BATTLE_INTENSE);
    expect(driver.state.phase === TanksPhase.Playing && intense !== undefined && intense.loop && intense.bus === battle.bus && closeTo(run.gainOf(intense), FULL_VOLUME)
        && run.sounds.isStopped(battle.voice),
    `one kill from winning the stage crossfades the battle track into the intense battle track (${killsToWin - music.intensityKillsFromWin}/${killsToWin} kills)`);
    return intense;
}

async function checkStageClear(run: MusicRun, intense: PlayedSound): Promise<void> {
    const driver = run.driver, music = run.music, state = driver.state;
    driver.setPlayerKills(driver.config.stages[FIRST_STAGE].killsToWin);
    const cleared = await driver.runUntil(() => state.phase === TanksPhase.StageClear, PHASE_CHANGE_FRAMES);
    await driver.step(framesOf(music.stingDuckMs));
    const stings = run.sounds.playsOf(STAGE_CLEAR_STING), sting = stings[0];
    expect(cleared && stings.length === ONE_PLAY && !sting.loop && sting.bus === intense.bus && closeTo(sting.gain, music.stingVolume),
        `clearing the stage plays the stage-clear sting once on the music bus (${stings.length} plays)`);
    expect(closeTo(run.gainOf(intense), music.stingDuckVolume) && !run.sounds.isStopped(intense.voice) && run.sounds.playsOf(BATTLE).length === ONE_PLAY,
        `the battle music keeps its track and ducks to ${music.stingDuckVolume} under the sting (${run.gainOf(intense)})`);
    const advanced = await driver.runUntil(() => state.phase === TanksPhase.Playing && state.stage === SECOND_STAGE && driver.ownTank() !== undefined, STAGE_CLEAR_FRAMES);
    await driver.step(framesOf(music.crossfadeMs));
    const battles = run.sounds.playsOf(BATTLE), battle = lastOf(battles);
    expect(advanced && battles.length === TWO_PLAYS && battle !== undefined && closeTo(run.gainOf(battle), FULL_VOLUME) && run.sounds.isStopped(intense.voice),
        "the next stage crossfades from the intense track back to the battle track at full volume");
}

async function checkGameOver(run: MusicRun): Promise<void> {
    const driver = run.driver, music = run.music, state = driver.state, battle = run.latest(BATTLE)!;
    driver.setBotKills(driver.config.stages[SECOND_STAGE].botKillsToWin);
    const over = await driver.runUntil(() => state.phase === TanksPhase.GameOver, PHASE_CHANGE_FRAMES);
    await driver.step(Math.round(music.gameOverFadeMs * HALF / FRAME_MS));
    const stings = run.sounds.playsOf(GAME_OVER_STING), halfway = run.gainOf(battle);
    expect(over && stings.length === ONE_PLAY && !stings[0].loop && stings[0].bus === battle.bus,
        `the bots winning the run plays the game-over sting once on the music bus (${stings.length} plays)`);
    expect(halfway > SILENT && halfway < FULL_VOLUME && !run.sounds.isStopped(battle.voice), `game over fades the battle track out over ${music.gameOverFadeMs} ms (${halfway} halfway)`);
    await driver.step(framesOf(music.gameOverFadeMs * HALF));
    const playsBefore = run.musicPlayCount();
    await driver.step(SETTLE_FRAMES);
    expect(run.sounds.isStopped(battle.voice) && fadedOut(run.sounds.gainsSetOn(battle.voice), music.gameOverFadeMs) && run.musicPlayCount() === playsBefore && run.sounds.playsOf(GAME_OVER_STING).length === ONE_PLAY,
        "the battle track stops and the game over screen starts no other music");
}

async function checkVictory(run: MusicRun): Promise<void> {
    const driver = run.driver, music = run.music, state = driver.state, lastStage = driver.config.stages.length - 1;
    driver.tap(Key.Enter);
    const retried = await driver.runUntil(() => state.phase === TanksPhase.Playing && state.stage === SECOND_STAGE && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    await driver.step(framesOf(music.crossfadeMs));
    const battle = run.latest(BATTLE);
    expect(retried && run.sounds.playsOf(BATTLE).length === TWO_PLAYS + ONE_PLAY && battle !== undefined && closeTo(run.gainOf(battle), FULL_VOLUME),
        "RETRY starts the battle track again from the game over silence");
    const stingsBefore = run.sounds.playsOf(STAGE_CLEAR_STING).length;
    driver.setPlayerKills(driver.config.stages[SECOND_STAGE].killsToWin);
    await driver.runUntil(() => state.phase === TanksPhase.StageClear, PHASE_CHANGE_FRAMES);
    state.stage = lastStage;
    const won = await driver.runUntil(() => state.phase === TanksPhase.Victory, STAGE_CLEAR_FRAMES);
    await driver.step(framesOf(music.gameOverFadeMs));
    expect(won && run.sounds.playsOf(STAGE_CLEAR_STING).length === stingsBefore + ONE_PLAY && battle !== undefined && run.sounds.isStopped(battle.voice),
        "clearing the last stage plays the stage-clear sting once into the victory screen, where the battle track fades out and stops");
    const titlesBefore = run.sounds.playsOf(TITLE).length;
    driver.tap(Key.Escape);
    await driver.step();
    driver.tap(Key.Escape);
    const back = await driver.runUntil(() => state.phase === TanksPhase.Title, MAX_SCENE_FRAMES);
    await driver.step(framesOf(music.crossfadeMs));
    const title = run.latest(TITLE);
    expect(back && run.sounds.playsOf(TITLE).length === titlesBefore + ONE_PLAY && title !== undefined && closeTo(run.gainOf(title), FULL_VOLUME),
        "returning to the title screen fades the title track back in");
}

async function checkPlaySessionReset(run: MusicRun): Promise<void> {
    const titlesBefore = run.sounds.playsOf(TITLE).length;
    run.world.resources.getOrCreate(PlaySessions).end();
    await run.driver.step(SETTLE_FRAMES);
    const title = run.latest(TITLE);
    expect(run.sounds.playsOf(TITLE).length === titlesBefore + ONE_PLAY && title !== undefined && title.gain === SILENT,
        "ending a play session forgets the playing voices and starts the title track again from silence");
}

class OnlineMatch {
    public constructor(private readonly network: MemoryNetwork, public readonly server: World, public readonly client: World) {
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_ONLINE_TICKS): Promise<boolean> {
        for (let tick = 0; tick < maxTicks && !done(); tick++) await this.run(ONE_PLAY);
        return done();
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.network.advance(FRAME_MS);
            this.server.step(FRAME_MS);
            this.client.step(FRAME_MS);
            await pendingWorkSettled();
        }
    }
}

function setServerKills(world: World, player: number, kills: number): void {
    const query = new EntityQuery(world, [Tank]);
    query.stream({write: {tank: Tank}}).forEach(({tank}) => {
        if (tank.playerNumber === player) tank.kills = kills;
    });
    query.dispose();
}

function playerTankCount(world: World): number {
    let count = 0;
    const query = new EntityQuery(world, [Tank]);
    query.stream({read: {tank: Tank}}).forEach(({tank}) => {
        if (tank.playerNumber !== NO_PLAYER) count++;
    });
    query.dispose();
    return count;
}

async function checkOnlineMusic(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS});
    const server = new App({platform: projectPlatform()}).createWorld();
    createSystems(server, NETWORK_SYSTEMS, NetworkRoles.Server);
    await TANKS_PROJECT.startProject(server, {directory: TANKS_PROJECT.directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS});
    server.resources.get(TanksConfig).online.serverMode = ServerMode.Versus;
    const listener = server.resources.getOrCreate(NetworkServer).listen(network.serverTransport, ANY_FREE_PORT, networkLinkSettingsOf(server), network.now);
    const client = new App({platform: projectPlatform()}).createDebugWorld();
    const networkClient = client.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await startCellsDemo(client, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), TANKS_PROJECT);
    const sounds = new TankSoundLog(), match = new OnlineMatch(network, server, client);
    sounds.install(client);
    await match.run(SETTLE_FRAMES);
    const titleBeforeJoining = client.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE && sounds.playsOf(TITLE).length === ONE_PLAY && sounds.playsOf(BATTLE).length === NO_PLAYS;
    networkClient.connect(memoryNetworkUrl(listener.port));
    const joined = await match.runUntil(() => networkClient.state === NetworkClientState.Connected && playerTankCount(client) === ONE_PLAY && sounds.playsOf(BATTLE).length === ONE_PLAY);
    const config = client.resources.get(TanksConfig), music = config.music, killsToWin = config.freeForAll.killsToWin;
    expect(titleBeforeJoining && joined && sounds.playsOf(TITLE).length === ONE_PLAY,
        "an online client plays the title track before joining and the battle track once the server's arena is up");
    setServerKills(server, FIRST_PLAYER, killsToWin - music.intensityKillsFromWin);
    const intensified = await match.runUntil(() => sounds.playsOf(BATTLE_INTENSE).length === ONE_PLAY);
    expect(intensified, "a player one kill from winning the online round brings in the intense battle track");
    setServerKills(server, FIRST_PLAYER, killsToWin);
    const stung = await match.runUntil(() => sounds.playsOf(STAGE_CLEAR_STING).length === ONE_PLAY);
    expect(stung && sounds.playsOf(GAME_OVER_STING).length === NO_PLAYS, "winning the online round plays the stage-clear sting for the winner");
    const reset = await match.runUntil(() => sounds.playsOf(BATTLE).length === TWO_PLAYS);
    expect(reset, "the next online round brings the battle track back");
    client.stop();
    server.stop();
}

async function main(): Promise<void> {
    log("--- tanks music follows the run");
    const run = await startRun();
    const title = await checkTitleMusic(run);
    if (title !== undefined) {
        const effectsBus = await checkBusVolumes(run, title.bus);
        const battle = await checkBattleMusic(run, title);
        if (battle !== undefined) {
            await checkEffectsBus(run, title.bus, effectsBus);
            await checkPauseDucking(run, battle);
            const intense = await checkIntensity(run, battle);
            if (intense !== undefined) await checkStageClear(run, intense);
            await checkGameOver(run);
            await checkVictory(run);
            await checkPlaySessionReset(run);
        }
    }
    run.world.stop();

    log("--- tanks music follows the online match");
    await checkOnlineMusic();

    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    if (failures > 0) {
        console.error(`${failures} tanks music integration failures`);
        process.exit(1);
    }
    log("tanks music integration test OK");
    process.exit(0);
}

void main();
