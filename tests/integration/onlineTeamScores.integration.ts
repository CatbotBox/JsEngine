import {join} from "path";
import {leaderboardPath} from "../../src/engine/leaderboards";
import type {LeaderboardPage} from "../../src/engine/leaderboards";
import {writeBuiltGame} from "../../src/toolchain/testing/builtGame";
import {expect, finishTest, NETWORK_WARNINGS, recordConsole} from "../support/integrationReport";
import type {MatchVisitorSocket} from "../support/matchVisitor";
import {HOSTED_TEAM_SCORE, SCRIPTED_TEAM_BOARD, SCRIPTED_TEAM_GROUP, ScriptedBehaviour, ScriptedCommand, writeScriptedGame} from "../support/scriptedMatchServer";
import {ServedSite} from "../support/servedSite";
import {inTemporaryFolder} from "../support/temporaryFolder";
import {waitUntil} from "../support/waiting";

const FOLDER_PREFIX = "jsengine-online-team-scores-";
const SCRIPTED = "scripted";
const HOSTED = "hosted";
const LOOPBACK = "127.0.0.1";
const TOGETHER = "together";
const ALONE = "alone";
const SOON_MS = 5_000;
const ASK_INTERVAL_MS = 200;
const HOSTED_REPORTS_MS = 9_000;
const TEST_DEADLINE_MS = 90_000;
const EXPIRED_TEST_EXIT_CODE = 1;
const TEAM_SCORE = 70;
const LONE_SCORE = 90;
const WAVE = 3;
const {CountPlayers, ReportTeamScore} = ScriptedCommand;

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

function boardAddress(site: ServedSite, game: string): string {
    return `http://${LOOPBACK}:${site.port}/${leaderboardPath(game, SCRIPTED_TEAM_BOARD)}`;
}

async function teamsOf(site: ServedSite, game: string, playerName: string): Promise<LeaderboardPage> {
    return await (await fetch(`${boardAddress(site, game)}?name=${playerName}`)).json() as LeaderboardPage;
}

function linesOf({rows}: LeaderboardPage): string {
    return rows.map(({place, name, score, details}) => `${place} ${name} ${score} wave ${details.wave}`).join("; ");
}

async function firstTeams(site: ServedSite, game: string, playerName: string, deadlineMs: number): Promise<LeaderboardPage> {
    let page = await teamsOf(site, game, playerName);
    await waitUntil(async () => {
        page = await teamsOf(site, game, playerName);
        return page.count > 0;
    }, deadlineMs, {pollIntervalMs: ASK_INTERVAL_MS});
    return page;
}

async function player(site: ServedSite, game: string, mode: string, name?: string): Promise<MatchVisitorSocket> {
    return (await site.visitor().play(game, SOON_MS, {mode, name})).socket;
}

async function checkTeamOfMatch(site: ServedSite): Promise<void> {
    const alone = await player(site, SCRIPTED, ALONE, "Ida");
    alone.send(ReportTeamScore, LONE_SCORE, WAVE);
    await alone.answerTo(SOON_MS, CountPlayers);
    const mia = await player(site, SCRIPTED, TOGETHER, "<Mia>"), others = [await player(site, SCRIPTED, TOGETHER), await player(site, SCRIPTED, TOGETHER, "Tom")];
    mia.send(ReportTeamScore, TEAM_SCORE, WAVE);
    const page = await firstTeams(site, SCRIPTED, "tom", SOON_MS);
    expect(linesOf(page) === `1 Mia, Tom ${TEAM_SCORE} wave ${WAVE}`, `a match's score has one row with the names of its players, without the one who has none (${linesOf(page)})`);
    expect(page.own?.place === 1 && (await teamsOf(site, SCRIPTED, "Ida")).own === undefined, "it is the own row of its players, and a player alone has none");
    for (const socket of [alone, mia, ...others]) socket.leave();
}

async function checkPostsOfPages(site: ServedSite): Promise<void> {
    const body = JSON.stringify({name: "Eve, Mia", score: 200, details: {wave: WAVE}}), {status} = await fetch(boardAddress(site, SCRIPTED), {method: "POST", headers: {"Content-Type": "application/json"}, body});
    expect(status === 404 && (await teamsOf(site, SCRIPTED, "Eve")).count === 1, `a page can't post to the team's board (${status})`);
}

async function checkHostedGame(site: ServedSite): Promise<void> {
    const players = [await player(site, HOSTED, TOGETHER, "Boris"), await player(site, HOSTED, TOGETHER, "Alma")], page = await firstTeams(site, HOSTED, "alma", HOSTED_REPORTS_MS);
    expect(linesOf(page) === `1 Boris, Alma ${HOSTED_TEAM_SCORE.score} wave ${HOSTED_TEAM_SCORE.details.wave}`, `reportTeamScore in the server of a real game reaches the list (${linesOf(page)})`);
    for (const socket of players) socket.leave();
}

async function checkRestart(site: ServedSite): Promise<void> {
    await site.stop("SIGTERM");
    const again = await ServedSite.start(site.folder), pages = [await teamsOf(again, SCRIPTED, "Mia"), await teamsOf(again, HOSTED, "Boris")];
    expect(pages.every(({count, own}) => count === 1 && own?.place === 1), `the rows are still there after a restart of the site (${pages.map(linesOf).join("; ")})`);
    await again.stop("SIGTERM");
    const printed = site.output + again.output;
    expect(!["Mia", "Tom", "Ida", "Eve", "Boris", "Alma"].some(name => printed.includes(name)), "and the site printed no name");
}

async function main(folder: string): Promise<void> {
    const siteFolder = join(folder, "site");
    for (const [game, behaviour] of [[SCRIPTED, ScriptedBehaviour.Playing], [HOSTED, ScriptedBehaviour.Hosted]] as const) {
        writeScriptedGame(siteFolder, game, behaviour);
        writeBuiltGame(siteFolder, game, [SCRIPTED_TEAM_GROUP]);
    }
    const site = await ServedSite.start(siteFolder);
    await Promise.all([checkTeamOfMatch(site).then(() => checkPostsOfPages(site)), checkHostedGame(site)]);
    await checkRestart(site);
    finishTest("online team scores");
}

setTimeout(() => {
    console.error("FAIL the online team scores test ran out of time");
    process.exit(EXPIRED_TEST_EXIT_CODE);
}, TEST_DEADLINE_MS).unref();
void inTemporaryFolder(FOLDER_PREFIX, main);
