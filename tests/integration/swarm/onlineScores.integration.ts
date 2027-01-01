import {isCoopMenuOpen} from "../../../src/engine/coop/menu";
import {App} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {changeSetting} from "../../../src/engine/gameSettings";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {isBoardId, LeaderboardPlayers, leaderboardsOf, LeaderboardSettings} from "../../../src/engine/leaderboards";
import {ScriptedSite} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {NetworkClient, NetworkClientState} from "../../../src/engine/network";
import type {PlatformSite} from "../../../src/engine/platform/platform";
import {MemorySaveDataStore, SaveData} from "../../../src/engine/saveData";
import {SceneLoader} from "../../../src/engine/scene";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {seededSwarmFiles} from "../../support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {shownEntities} from "../../support/onlineScores";
import {startSwarmServerWorld} from "../../support/swarm/coopWorlds";
import type {SwarmServerWorld} from "../../support/swarm/coopWorlds";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/resources";
import {SwarmRunRequests, TITLE_SCENE_FILE} from "../../../demo/swarm/scripts/flow/runTransitions";
import {HighScoreMode, highScoreTable} from "../../../demo/swarm/scripts/progress/highScores";
import {SwarmProgress} from "../../../demo/swarm/scripts/progress/progress";
import {leaderboardOf} from "../../../demo/swarm/scripts/progress/scoreBoards";

const SEED = 20261113;
const NETWORK_SEED = 20261227;
const FRAME_MS = 1000 / 60;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const SETTLE_FRAMES = 5;
const TITLE_FRAMES = 300;
const MAX_WAIT_FRAMES = 600;
const SITE_FOLDER = "https://games.example/play/swarm/";
const NORMAL_SCORES = "https://games.example/play/__online/swarm/scores/solo/NORMAL";
const EASY_SCORES = "https://games.example/play/__online/swarm/scores/solo/EASY";
const PLAYER = "ADA";
const NORMAL = "NORMAL";
const EASY_DIFFICULTY = 2;
const KEYS_TO_CHOOSE_EASY = [Key.W, Key.A, Key.S];
const FIRST_SCORE = 4321;
const LOWER_SCORE = 1200;
const NO_SCORE = 0;
const WAVE = 7;
const FIRST_WAVE = 1;
const LAST_LIFE = 1;
const LIVES_FIELD = "ship.startLives";
const FIRE_RATE_FIELD = "weapon.fireRateShotsPerSecond";
const CHANGED_LIVES = 5;
const FASTER = 2;
const ONLINE_DOCUMENT = "onlineScores";
const ONLINE_RESULTS = ["gameOverOnline", "nameButton"];

recordConsole();

interface SentPost {
    readonly url: string;
    readonly body: unknown;
}

class SwarmGame {
    public readonly input: Input;
    private readonly advances: (() => void)[] = [];

    public constructor(public readonly world: DebugWorld, public readonly site: ScriptedSite, public readonly store: MemorySaveDataStore) {
        this.input = world.resources.getOrCreate(Input);
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }

    public get posts(): SentPost[] {
        return this.site.requests.filter(({method}) => method === "POST").map(({url, body}) => ({url, body}));
    }

    public localScores(mode: HighScoreMode): number[] {
        return highScoreTable(this.world.resources.get(SwarmProgress).highScores, mode, NORMAL).map(({score}) => score);
    }

    public alsoAdvance(advance: () => void): void {
        this.advances.push(advance);
    }

    public async step(frames: number = SETTLE_FRAMES): Promise<void> {
        for (let frame = 0; frame < frames; frame++) {
            for (const advance of this.advances) advance();
            this.world.step(FRAME_MS);
            await pendingWorkSettled();
        }
    }

    public async runUntil(done: () => boolean): Promise<boolean> {
        for (let frame = 0; frame < MAX_WAIT_FRAMES && !done(); frame++) await this.step(1);
        return done();
    }

    public async tap(key: Key): Promise<void> {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        await this.step();
    }

    public async play(key: Key = Key.Enter): Promise<boolean> {
        await this.tap(key);
        return this.runUntil(() => this.state.phase === SwarmPhase.Playing);
    }

    public async loseWith(score: number, wave: number): Promise<void> {
        this.state.score = score;
        this.state.wave = wave;
        this.state.phase = SwarmPhase.GameOver;
        await this.step();
        await leaderboardsOf(this.world).settled();
    }

    public onTitle(): boolean {
        return this.state.phase === SwarmPhase.Title && this.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE;
    }

    public async quitToTitle(): Promise<boolean> {
        this.world.resources.getOrCreate(SwarmRunRequests).returnToTitle = true;
        const back = await this.runUntil(() => this.onTitle());
        await this.step();
        return back;
    }
}

async function startSwarm(site: PlatformSite | undefined, network?: MemoryNetwork): Promise<SwarmGame> {
    const host = nodePlatform(), store = new MemorySaveDataStore();
    const world = new App({platform: new MemoryPlatform({fileSource: seededSwarmFiles(host.files, SEED), inflate: host.inflate, site})}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    if (network !== undefined) world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), SWARM_PROJECT);
    const game = new SwarmGame(world, site instanceof ScriptedSite ? site : new ScriptedSite(SITE_FOLDER), store);
    await game.step();
    if (site !== undefined) leaderboardsOf(world).rename(PLAYER);
    await game.step();
    return game;
}

function startOnSite(network?: MemoryNetwork): Promise<SwarmGame> {
    return startSwarm(new ScriptedSite(SITE_FOLDER), network);
}

function sentOnce(game: SwarmGame, ...expected: readonly SentPost[]): boolean {
    return JSON.stringify(game.posts) === JSON.stringify(expected);
}

function scorePost(score: number, wave: number, url: string = NORMAL_SCORES): SentPost {
    return {url, body: {name: PLAYER, score, details: {wave}}};
}

async function checkBoards(): Promise<void> {
    log("--- the boards are the difficulties, alone and as a team");
    const game = await startOnSite(), groups = game.world.resources.get(LeaderboardSettings).groups;
    const names = game.world.resources.get(SwarmConfig).difficulties.map(({name}) => name);
    const modes = Object.values(HighScoreMode), teamGroup = leaderboardOf(HighScoreMode.Coop, NORMAL).group;
    expect(groups.map(({id}) => id).join() === modes.map(mode => leaderboardOf(mode, NORMAL).group).join(), `the groups are ${groups.map(({id}) => id).join(" and ")}`);
    expect(groups.every(({boards}) => [...boards].sort().join() === [...names].sort().join()), `both have a board for each of ${names.join(", ")} and no other`);
    expect(names.every(isBoardId), "every difficulty name is a usable board id");
    expect(groups.every(({id, players}) => (players === LeaderboardPlayers.Team) === (id === teamGroup)), "only the co-op group is for teams");
    game.world.stop();
}

async function checkSoloRuns(): Promise<void> {
    log("--- a finished solo run is sent once, and so is the next one");
    const game = await startOnSite();
    await game.step(TITLE_FRAMES);
    expect(game.posts.length === 0, "nothing is sent from the title and the ships that fly behind it");
    expect(await game.play(), "Enter starts a run");
    expect(game.posts.length === 0, "a run under way is not sent");
    await game.loseWith(FIRST_SCORE, WAVE);
    await game.step(TITLE_FRAMES);
    expect(sentOnce(game, scorePost(FIRST_SCORE, WAVE)), `game over sends the score and wave once (${JSON.stringify(game.posts)})`);
    expect(await game.play(Key.R), "R starts the next run from game over");
    await game.loseWith(LOWER_SCORE, FIRST_WAVE);
    expect(sentOnce(game, scorePost(FIRST_SCORE, WAVE), scorePost(LOWER_SCORE, FIRST_WAVE)), "it sends its own, lower score");
    expect(game.localScores(HighScoreMode.Solo).join() === [FIRST_SCORE, LOWER_SCORE].join(), "the table on this device holds both");
    expect(await game.play(Key.R), "R starts a third run");
    await game.loseWith(NO_SCORE, FIRST_WAVE);
    expect(game.posts.length === 2, "a run without points is not sent");
    await game.quitToTitle();
    for (const key of KEYS_TO_CHOOSE_EASY) await game.tap(key);
    expect(await game.play() && game.state.difficulty === EASY_DIFFICULTY, "a run on EASY starts from the title");
    await game.loseWith(LOWER_SCORE, FIRST_WAVE);
    expect(JSON.stringify(game.posts.at(-1)) === JSON.stringify(scorePost(LOWER_SCORE, FIRST_WAVE, EASY_SCORES)), `its score goes to the EASY board (${JSON.stringify(game.posts.at(-1))})`);
    game.world.stop();
}

async function checkUnfinishedRuns(): Promise<void> {
    log("--- unfinished runs are not sent");
    const game = await startOnSite();
    expect(await game.play(), "a run starts");
    game.state.score = FIRST_SCORE;
    expect(await game.quitToTitle() && game.posts.length === 0, "quitting to the title sends nothing");
    expect(await game.play(), "another run starts");
    game.state.score = FIRST_SCORE;
    game.world.resources.getOrCreate(SwarmRunRequests).restart = true;
    expect(await game.runUntil(() => game.state.phase === SwarmPhase.Playing && game.state.score === NO_SCORE) && game.posts.length === 0, "restarting a run sends nothing");
    await game.loseWith(LOWER_SCORE, WAVE);
    expect(sentOnce(game, scorePost(LOWER_SCORE, WAVE)), "the restarted run is sent when it ends");
    game.world.stop();
}

async function checkCustomRuns(): Promise<void> {
    log("--- runs on changed settings are not sent");
    const game = await startOnSite(), shippedLives = game.world.resources.get(SwarmConfig).ship.startLives;
    changeSetting(game.world, LIVES_FIELD, CHANGED_LIVES);
    expect(await game.play() && game.state.customRun, "a run with other start lives is a custom run");
    await game.loseWith(FIRST_SCORE, WAVE);
    expect(game.posts.length === 0, "it is not sent");
    changeSetting(game.world, LIVES_FIELD, shippedLives);
    expect(await game.play(Key.R) && !game.state.customRun, "with the shipped lives the next run is not custom");
    await game.tap(Key.Escape);
    const fireRate = game.world.resources.get(SwarmConfig).weapon.fireRateShotsPerSecond;
    changeSetting(game.world, FIRE_RATE_FIELD, fireRate * FASTER);
    await game.step();
    expect(game.state.paused && !game.state.customRun, "the pause menu's settings can speed up the guns during a run");
    changeSetting(game.world, FIRE_RATE_FIELD, fireRate);
    await game.tap(Key.Escape);
    expect(!game.state.paused, "the run goes on");
    await game.loseWith(FIRST_SCORE, WAVE);
    expect(game.posts.length === 0 && game.localScores(HighScoreMode.Solo).join() === String(FIRST_SCORE), "that run stays on this device, even with the setting changed back");
    expect(await game.play(Key.R), "the next run starts");
    await game.loseWith(LOWER_SCORE, WAVE);
    expect(sentOnce(game, scorePost(LOWER_SCORE, WAVE)), "and is sent");
    game.world.stop();
}

async function joinedGame(network: MemoryNetwork, server: SwarmServerWorld): Promise<SwarmGame> {
    const game = await startOnSite(network);
    game.alsoAdvance(() => {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
    });
    game.world.resources.get(NetworkClient).connect(server.url);
    expect(await game.runUntil(() => game.state.phase === SwarmPhase.Playing), "a player joins a server's run");
    return game;
}

async function checkCoopRuns(): Promise<void> {
    log("--- runs in a session are not sent, nor is one whose connection was lost");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), server = await startSwarmServerWorld(network);
    const game = await joinedGame(network, server), serverState = server.world.resources.get(SwarmState);
    serverState.score = FIRST_SCORE;
    serverState.lives = LAST_LIFE;
    serverState.phase = SwarmPhase.GameOver;
    expect(await game.runUntil(() => game.state.phase === SwarmPhase.GameOver), "the team's run ends");
    await game.step();
    expect(game.posts.length === 0 && game.localScores(HighScoreMode.Coop).join() === String(FIRST_SCORE), "its score stays in the co-op table on this device");
    expect(ONLINE_RESULTS.every(name => shownEntities(game.world, name).length === 0), "game over says nothing about online scores");
    await game.tap(Key.R);
    expect(await game.runUntil(() => game.state.phase === SwarmPhase.Playing), "the team plays again");
    serverState.score = FIRST_SCORE;
    await game.step();
    server.server.close();
    const client = game.world.resources.get(NetworkClient);
    expect(await game.runUntil(() => client.state === NetworkClientState.Disconnected && game.onTitle()) && game.posts.length === 0, "losing the server shows the title and sends nothing");
    expect(await game.runUntil(() => isCoopMenuOpen(game.world)), "a notice says the connection is gone");
    await game.step();
    await game.tap(Key.Escape);
    expect(await game.play(), "a solo run starts afterwards");
    await game.loseWith(LOWER_SCORE, WAVE);
    expect(sentOnce(game, scorePost(LOWER_SCORE, WAVE)), "and is sent");
    game.world.stop();
    server.world.stop();
}

async function checkWithoutSite(): Promise<void> {
    log("--- without a site nothing changes");
    const game = await startSwarm(undefined);
    expect(await game.play(), "a run starts");
    await game.loseWith(FIRST_SCORE, WAVE);
    await game.world.resources.get(SaveData).flush();
    expect(game.localScores(HighScoreMode.Solo).join() === String(FIRST_SCORE) && !leaderboardsOf(game.world).offered && ![...game.store.texts.keys()].includes(ONLINE_DOCUMENT),
        "the score is in this device's table and no online scores are kept");
    game.world.stop();
}

async function main(): Promise<void> {
    await checkBoards();
    await checkSoloRuns();
    await checkUnfinishedRuns();
    await checkCustomRuns();
    await checkCoopRuns();
    await checkWithoutSite();
    finishTest("swarm online scores integration test");
}

void main();
