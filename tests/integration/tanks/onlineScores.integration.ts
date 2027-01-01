import {isBoardId, LeaderboardPlayers, leaderboardsOf, LeaderboardSettings} from "../../../src/engine/leaderboards";
import {ScriptedSite} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {NetworkClient, NetworkClientState, NetworkServer} from "../../../src/engine/network";
import {SaveData} from "../../../src/engine/saveData";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {KILLS, MAX_WAIT_FRAMES, NORMAL, PLAYER, SITE_FOLDER, startTanks} from "../../support/tanks/onlineTanks";
import type {SentPost, TanksGame} from "../../support/tanks/onlineTanks";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {ServerMode, TanksConfig, TanksPhase, TanksRun, TanksState} from "../../../demo/tanks/generated/resources";
import {FIRST_STAGE, runRequestsOf} from "../../../demo/tanks/scripts/flow/runTransitions";
import {RECORD_TABLES, RecordTable} from "../../../demo/tanks/scripts/progress/progress";
import {leaderboardOf} from "../../../demo/tanks/scripts/progress/recordBoards";
import {survivalArenaAt, waveNumberOf} from "../../../demo/tanks/scripts/survival/survivalWaves";

const NETWORK_SEED = 20261227;
const FRAMES_PER_SECOND = 60;
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const TITLE_FRAMES = 5 * FRAMES_PER_SECOND;
const SCORES = "https://games.example/play/__online/tanks/scores";
const CAMPAIGN_NORMAL = `${SCORES}/campaign/NORMAL`;
const SURVIVAL_NORMAL = `${SCORES}/survival/NORMAL`;
const FIRST_SCORE = 4321;
const LOWER_SCORE = 1200;
const NO_SCORE = 0;
const LATE_STAGE = 2;
const LATE_WAVE = 3;
const ONE_STAGE = 1;
const ONLINE_DOCUMENT = "onlineScores";

recordConsole();

function sent(game: TanksGame, ...expected: readonly SentPost[]): boolean {
    return JSON.stringify(game.posts) === JSON.stringify(expected);
}

function campaignPost(score: number, stage: number, kills: number): SentPost {
    return {url: CAMPAIGN_NORMAL, body: {name: PLAYER, score, details: {stage, kills}}};
}

function survivalPost(score: number, wave: number, kills: number): SentPost {
    return {url: SURVIVAL_NORMAL, body: {name: PLAYER, score, details: {wave, kills}}};
}

async function checkBoards(game: TanksGame): Promise<void> {
    log("--- the boards are the difficulties, for the campaign and for survival, alone and as a team");
    const {groups} = game.world.resources.get(LeaderboardSettings), {difficulties, stages, records} = game.world.resources.get(TanksConfig), names = difficulties.map(({name}) => name);
    expect(groups.map(({id}) => id).sort().join() === RECORD_TABLES.map(table => leaderboardOf(table, NORMAL).group).sort().join(), `the groups are ${groups.map(({id}) => id).join(" and ")}`);
    expect(groups.every(({boards}) => [...boards].sort().join() === [...names].sort().join()), `each has a board for each of ${names.join(", ")} and no other`);
    expect(names.every(isBoardId), "every difficulty name is a usable board id");
    expect(groups.every(({min}) => min === records.minRecordedScore), "the lowest score online is the lowest the tables on this device keep");
    const reachedBounds = (table: RecordTable, detail: string): number | undefined => groups.find(({id}) => id === leaderboardOf(table, NORMAL).group)?.details.find(({id}) => id === detail)?.max;
    expect([RecordTable.Solo, RecordTable.Coop].every(table => reachedBounds(table, "stage") === stages.length), "a campaign score can't be past the last stage");
    expect([RecordTable.Survival, RecordTable.CoopSurvival].every(table => reachedBounds(table, "wave") !== undefined), "a survival score has its wave");
    const teamGroups = [RecordTable.Coop, RecordTable.CoopSurvival].map(table => leaderboardOf(table, NORMAL).group);
    expect(groups.every(({id, players}) => (players === LeaderboardPlayers.Team) === teamGroups.includes(id)), "only the co-op groups are for teams");
}

async function checkCampaign(game: TanksGame): Promise<void> {
    log("--- a finished campaign run is sent once, on defeat and on victory");
    await game.driver.step(TITLE_FRAMES);
    expect(game.posts.length === 0, "nothing is sent from the title and the tanks that fight behind it");
    expect(await game.play(TanksRun.Campaign) && game.posts.length === 0, "a run under way is not sent");
    expect(await game.lose(FIRST_SCORE), "the bots win the first stage");
    await game.driver.step(TITLE_FRAMES);
    const defeat = campaignPost(FIRST_SCORE, FIRST_STAGE + ONE_STAGE, KILLS);
    expect(sent(game, defeat), `GAME OVER sends the score, stage and kills once (${JSON.stringify(game.posts)})`);
    expect(await game.retry() && await game.lose(LOWER_SCORE), "RETRY on the results starts another run, which ends too");
    const second = campaignPost(LOWER_SCORE, FIRST_STAGE + ONE_STAGE, KILLS);
    expect(sent(game, defeat, second), "it sends its own, lower score");
    expect(game.localScores(RecordTable.Solo).join() === [FIRST_SCORE, LOWER_SCORE].join(), "the table on this device holds both");
    expect(await game.retry() && await game.lose(NO_SCORE) && game.posts.length === 2, "a run without points is not sent");
    const lastStage = game.driver.config.stages.length;
    expect(await game.quitToTitle() && await game.play(TanksRun.Campaign, lastStage - ONE_STAGE) && await game.winLastStage(), "a run on the last stage ends in victory");
    expect(sent(game, defeat, second, campaignPost(game.state.score, lastStage, game.state.kills)) && game.state.score > NO_SCORE, `VICTORY sends ${game.state.score} points on stage ${lastStage}`);
    await game.quitToTitle();
}

async function checkUnfinishedRuns(game: TanksGame): Promise<void> {
    log("--- an unfinished run is not sent");
    const before = game.posts.length;
    expect(await game.play(TanksRun.Campaign, LATE_STAGE), "a run starts");
    game.state.score = FIRST_SCORE;
    expect(await game.quitToTitle() && game.posts.length === before, "quitting to the title sends nothing");
}

async function checkSurvival(game: TanksGame): Promise<void> {
    log("--- a survival run goes to the survival boards with the wave the player saw");
    const before = game.posts;
    expect(await game.play(TanksRun.Survival), "a survival run starts");
    game.state.wave = LATE_WAVE;
    runRequestsOf(game.world).restartStage = true;
    const arena = game.driver.config.arenas[survivalArenaAt(game.driver.config.survival, LATE_WAVE).arena];
    await game.driver.step();
    expect(await game.driver.runUntil(() => game.state.phase === TanksPhase.Playing && game.driver.activeScene() === arena.scene, MAX_WAIT_FRAMES), `it reaches wave ${waveNumberOf(LATE_WAVE)}`);
    await game.settle();
    expect(game.driver.screenText().includes(`WAVE ${waveNumberOf(LATE_WAVE)}`), `the HUD says WAVE ${waveNumberOf(LATE_WAVE)}`);
    expect(await game.lose(FIRST_SCORE), "the last life is lost");
    expect(sent(game, ...before, survivalPost(FIRST_SCORE, waveNumberOf(LATE_WAVE), KILLS)), `the score is sent with wave ${waveNumberOf(LATE_WAVE)} (${JSON.stringify(game.posts.at(-1))})`);
    await game.quitToTitle();
}

async function checkCoopRuns(): Promise<void> {
    log("--- runs in a session are not sent, nor is one whose connection was lost");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), server = await startTanksServer(network, ServerMode.Coop);
    const game = await startTanks({
        site: new ScriptedSite(SITE_FOLDER),
        network,
        afterStep: () => {
            network.advance(FRAME_MS);
            server.world.step(FRAME_MS);
        },
    });
    const client = game.world.resources.get(NetworkClient), serverState = server.world.resources.get(TanksState);
    client.connect(server.url);
    expect(await game.playing(), "a player joins a server's co-op run");
    serverState.score = FIRST_SCORE;
    serverState.phase = TanksPhase.GameOver;
    expect(await game.driver.runUntil(() => game.state.phase === TanksPhase.GameOver, MAX_WAIT_FRAMES), "the team's run ends");
    await game.settle();
    expect(game.posts.length === 0 && game.localScores(RecordTable.Coop).join() === String(FIRST_SCORE), "its score stays in the co-op table on this device");
    serverState.phase = TanksPhase.Playing;
    expect(await game.driver.runUntil(() => game.state.phase === TanksPhase.Playing, MAX_WAIT_FRAMES), "the team plays on");
    server.world.resources.get(NetworkServer).close();
    expect(await game.onTitle() && client.state === NetworkClientState.Disconnected && game.posts.length === 0, "losing the server shows the title and sends nothing");
    expect(await game.play(TanksRun.Campaign) && await game.lose(LOWER_SCORE), "a solo run is played afterwards");
    expect(sent(game, campaignPost(LOWER_SCORE, FIRST_STAGE + ONE_STAGE, KILLS)), "and is sent");
    game.world.stop();
    server.world.stop();
}

async function checkWithoutSite(): Promise<void> {
    log("--- without a site nothing changes");
    const game = await startTanks({});
    expect(await game.play(TanksRun.Campaign) && await game.lose(FIRST_SCORE), "a run ends");
    await game.world.resources.get(SaveData).flush();
    expect(game.localScores(RecordTable.Solo).join() === String(FIRST_SCORE) && !leaderboardsOf(game.world).offered && ![...game.store.texts.keys()].includes(ONLINE_DOCUMENT),
        "the score is in this device's table and no online scores are kept");
    game.world.stop();
}

async function main(): Promise<void> {
    const game = await startTanks({site: new ScriptedSite(SITE_FOLDER)});
    await checkBoards(game);
    await checkCampaign(game);
    await checkUnfinishedRuns(game);
    await checkSurvival(game);
    game.world.stop();
    await checkCoopRuns();
    await checkWithoutSite();
    finishTest("tanks online scores integration test");
}

void main();
