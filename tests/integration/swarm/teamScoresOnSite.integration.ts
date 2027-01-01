import {cpSync, writeFileSync} from "fs";
import {join} from "path";
import {coopSessionOf, CoopStage} from "../../../src/engine/coop";
import {Key} from "../../../src/engine/input";
import {leaderboardsOf} from "../../../src/engine/leaderboards";
import {WebSocketClientTransport} from "../../../src/engine/network";
import type {WebSocketConstructor} from "../../../src/engine/network";
import type {PlatformSite} from "../../../src/engine/platform/platform";
import {nodePlatform} from "../../../src/hosts/terminal";
import {buildGameServers} from "../../../src/toolchain/build/gameServerBuild";
import {matchServersOf} from "../../../src/toolchain/build/gameServerScripts";
import {SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import {SWARM_PROJECT} from "../../support/demoProjects";
import {skippedWithoutProjectBuilds} from "../../support/integrationReport";
import {shownEntities, shownTexts, takePlayerName} from "../../support/onlineScores";
import {ServedSite} from "../../support/servedSite";
import {startOnlineTerminal} from "../../support/swarm/onlineGame";
import type {OnlineSwarm} from "../../support/swarm/onlineGame";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {HARD_DIFFICULTY, NO_KEYS} from "../../support/swarm/testConstants";
import {inTemporaryFolder} from "../../support/temporaryFolder";
import {waitUntil} from "../../support/waiting";

const TEST = "swarm team scores on a real site";
const GAME = "swarm";
const PAGE_FILE = "index.html";
const FOLDER_PREFIX = "jsengine-swarm-team-scores-";
const LOOPBACK = "127.0.0.1";
const TERMINAL = {columns: 80, rows: 24};
const NOTHING_AFTER_STEP = (): void => undefined;
const FRAME_PAUSE_MS = 12;
const ONE_FRAME = 1;
const JOIN_DEADLINE_MS = 20_000;
const RUN_DEADLINE_MS = 90_000;
const LOAD_DEADLINE_MS = 5_000;
const TEST_DEADLINE_MS = 240_000;
const EXPIRED_TEST_EXIT_CODE = 1;
const NO_POINTS = 0;
const FIRE_KEYS: readonly Key[] = [Key.Right, Key.Down, Key.Left, Key.Up];
const FRAMES_PER_DIRECTION = 20;
const RESULT_LINE = "gameOverOnline";

const {now} = nodePlatform();

function pageSiteOf({port}: ServedSite): PlatformSite {
    const origin = `http://${LOOPBACK}:${port}`;
    return {
        folderUrl: `${origin}/${GAME}/`,
        request: (url, init) => fetch(url, {...init, headers: {...init?.headers as Record<string, string>, Origin: origin}}),
    };
}

function socketsOf({port}: ServedSite): WebSocketConstructor {
    return class extends WebSocket {
        public constructor(url: string) {
            super(url, {headers: {Origin: `http://${LOOPBACK}:${port}`}} as unknown as string[]);
        }
    };
}

async function openPage(site: ServedSite, playerName: string): Promise<OnlineSwarm> {
    const network = {clientTransport: new WebSocketClientTransport(socketsOf(site)), now}, game = await startOnlineTerminal(pageSiteOf(site), TERMINAL, {network, afterStep: NOTHING_AFTER_STEP});
    await waitUntil(() => leaderboardsOf(game.world).offered, LOAD_DEADLINE_MS, {step: () => game.step(ONE_FRAME)});
    await takePlayerName(game.world, playerName);
    return game;
}

function untilInAll(games: readonly OnlineSwarm[], done: () => boolean, deadlineMs: number): Promise<boolean> {
    return waitUntil(done, deadlineMs, {pollIntervalMs: FRAME_PAUSE_MS, step: () => Promise.all(games.map(game => game.step(ONE_FRAME)))});
}

async function joinMatch(game: OnlineSwarm, others: readonly OnlineSwarm[]): Promise<boolean> {
    await game.press(Key.C);
    await game.step();
    game.world.resources.get(SwarmRunOptions).difficulty = HARD_DIFFICULTY;
    await game.press(Key.Enter);
    return untilInAll([game, ...others], () => coopSessionOf(game.world).stage === CoopStage.Connected && game.driver.state.phase === SwarmPhase.Playing, JOIN_DEADLINE_MS);
}

function shootAroundUntilFirstPoints({driver}: OnlineSwarm, frame: number): void {
    driver.hold(driver.state.score === NO_POINTS ? [FIRE_KEYS[Math.floor(frame / FRAMES_PER_DIRECTION) % FIRE_KEYS.length]] : NO_KEYS);
}

async function playToTheEnd(games: readonly OnlineSwarm[]): Promise<boolean> {
    let frame = 0;
    return waitUntil(() => games.every(({driver}) => driver.state.phase === SwarmPhase.GameOver), RUN_DEADLINE_MS, {
        pollIntervalMs: FRAME_PAUSE_MS,
        step: () => {
            frame++;
            for (const game of games) shootAroundUntilFirstPoints(game, frame);
            return Promise.all(games.map(game => game.step(ONE_FRAME)));
        },
    });
}

async function teamsSeenBy(game: OnlineSwarm): Promise<string> {
    await game.press(Key.H, Key.D, Key.Enter);
    await game.tapOn("highScoresMode");
    await game.tapOn("highScoresDifficulty");
    await untilInAll([game], () => shownEntities(game.world, "onlineScoreName").length + shownEntities(game.world, "highScoresMessage").length > 0 && game.textOf("highScoresMessageStatus") !== "loading...", LOAD_DEADLINE_MS);
    return shownTexts(game.world, "onlineScoreName").join(" | ");
}

async function checkTeam(site: ServedSite): Promise<void> {
    log("--- two players in a match put their team on the list that a third page shows");
    const mia = await openPage(site, "Mia"), tom = await openPage(site, "Tom"), team = [mia, tom];
    expect(await joinMatch(mia, []) && await joinMatch(tom, [mia]), "both play in one match");
    expect(await playToTheEnd(team), "the swarm ends their run");
    const {score, wave} = mia.driver.state;
    expect(await untilInAll(team, () => team.every(game => game.textOf(RESULT_LINE).startsWith("online: your best team is 1st of 1")), LOAD_DEADLINE_MS), `both see the team's place (${team.map(game => game.textOf(RESULT_LINE)).join(" | ")})`);
    const visitor = await openPage(site, "Ida"), names = await teamsSeenBy(visitor);
    expect(names === "Mia, Tom" && visitor.textOf("onlineScoreValue") === String(score) && visitor.textOf("onlineScoreWave") === `W${wave}`, `one row has both names, ${score} points and wave ${wave} (${names}, ${visitor.textOf("onlineScoreValue")}, ${visitor.textOf("onlineScoreWave")})`);
    for (const {world} of [...team, visitor]) world.stop();
}

async function checkPlayerAlone(site: ServedSite): Promise<void> {
    log("--- one player alone in a match leaves no row");
    const ida = await openPage(site, "Ida");
    expect(await joinMatch(ida, []) && await playToTheEnd([ida]), "a run of one player ends in a match");
    expect(ida.driver.state.score > NO_POINTS && !ida.shows(RESULT_LINE), "game over has no line about it");
    const visitor = await openPage(site, "Tom"), names = await teamsSeenBy(visitor);
    expect(names === "" && visitor.textOf("highScoresMessageStatus") === "no scores yet: be the first", `the list is empty (${names}, ${visitor.textOf("highScoresMessageStatus")})`);
    for (const {world} of [ida, visitor]) world.stop();
}

async function siteWithSwarm(folder: string): Promise<ServedSite> {
    const site = join(folder, "site");
    cpSync(SWARM_PROJECT.directory, join(site, GAME), {recursive: true});
    writeFileSync(join(site, GAME, PAGE_FILE), `the page of ${GAME}`);
    await buildGameServers(SWARM_PROJECT.directory, matchServersOf(site));
    return ServedSite.start(site);
}

async function main(folder: string): Promise<void> {
    const sites = [await siteWithSwarm(join(folder, "team")), await siteWithSwarm(join(folder, "alone"))];
    await Promise.all([checkTeam(sites[0]), checkPlayerAlone(sites[1])]);
    for (const site of sites) await site.stop("SIGTERM");
    finishSwarmTest(TEST);
}

if (!skippedWithoutProjectBuilds()) {
    setTimeout(() => {
        console.error(`FAIL ${TEST} ran out of time`);
        process.exit(EXPIRED_TEST_EXIT_CODE);
    }, TEST_DEADLINE_MS).unref();
    void inTemporaryFolder(FOLDER_PREFIX, main);
}
