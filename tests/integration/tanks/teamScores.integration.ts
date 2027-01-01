import {coopSessionOf} from "../../../src/engine/coop";
import {isCoopMenuOpen} from "../../../src/engine/coop/menu";
import {NOT_OFFERED, SEAT} from "../../../src/engine/coop/quickPlay/matchTestRig";
import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {Leaderboards, leaderboardSettingsOf, leaderboardsOf, LeaderboardPlayers} from "../../../src/engine/leaderboards";
import {heldReply, json, pageOf, row, unreachable} from "../../../src/engine/leaderboards/leaderboardTestRig";
import type {Reply} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {NetworkClient, NetworkServer} from "../../../src/engine/network";
import type {NetworkTransportHandlers} from "../../../src/engine/network";
import type {TeamScoreReport} from "../../../src/engine/platform";
import {SaveData} from "../../../src/engine/saveData";
import {TextColor} from "../../../src/engine/rendering";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {UiText} from "../../../src/engine/ui";
import {ServerMode, TanksConfig, TanksPhase, TanksRun, TanksRunOptions, TanksState} from "../../../demo/tanks/generated/resources";
import {BOT_TEAM, TankRound} from "../../../demo/tanks/scripts/components";
import {HostedMode, requestTeamRetry} from "../../../demo/tanks/scripts/online/teamRequests";
import {highScoreTableOf} from "../../../demo/tanks/scripts/progress/highScores";
import {RecordTable, tanksProgressOf} from "../../../demo/tanks/scripts/progress/progress";
import {waveNumberOf} from "../../../demo/tanks/scripts/survival/survivalWaves";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {titleMenuOf} from "../../../demo/tanks/scripts/ui/title/titleMenu";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {shownEntities, shownTexts, siteThatKeepsScores, SiteWithMatches} from "../../support/onlineScores";
import {KILLS, MAX_WAIT_FRAMES, NORMAL, PLAYER, startTanks, TERMINAL_LAYOUT} from "../../support/tanks/onlineTanks";
import type {TanksGame} from "../../support/tanks/onlineTanks";
import {startTanksServer} from "../../support/tanks/tanksServer";
import type {TanksServer} from "../../support/tanks/tanksServer";
import {expectClearOnPhone} from "../../support/phonePanels";
import {PHONE_SCREENS, UPRIGHT_PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen, ScreenWindow} from "../../support/phoneScreens";
import {fitsScreen, overflowText, panelArea, panelShown, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import type {ScreenUnits} from "../../support/uiPanels";

const NO_PROBLEMS = "";
const NETWORK_SEED = 20261230;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const FRAME_MS = 1000 / 60;
const LONG_AFTER_FRAMES = 300;
const REST_FRAMES = 15;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const TEN_ROWS = 10;
const FIRST_STAGE_NUMBER = 1;
const LATE_WAVE = 3;
const NO_LIVES = 0;
const NO_POINTS = 0;
const NO_NAME = "";
const RUN_SCORE = 4321;
const TEAM_COUNT = 118;
const OWN_PLACE = 34;
const TOP_CAMPAIGN_SCORE = 7500000;
const UNLOCKED_DIFFICULTY = "HARD";
const TOP_SURVIVAL_SCORE = 50000000;
const MOST_CAMPAIGN = {stage: 8, kills: 30000};
const MOST_SURVIVAL = {wave: 1000, kills: 40000};
const MOST_SURVIVAL_ALONE = {wave: 1000, kills: 16000};
const OWN_LONG_NAME = "MWMWMWMWMWMW";
const LONG_NAMES = ["WWWWWWWWWWWW", "WWWWWWWWWWWA", "WWWWWWWWWWWB", "WWWWWWWWWWWC"];
const LONG_TEAM = LONG_NAMES.join(", ");
const OWN_LONG_TEAM = [OWN_LONG_NAME, ...LONG_NAMES.slice(1)].join(", ");
const SHORT_NAME_PARTS = 4;
const RECORDS_PANEL = "recordsPanel";
const RESULTS_PANEL = "resultsPanel";
const RESULT_LINE = "resultsOnline";
const RESULT_BUTTON = "resultsEnterName";
const ROW_NAMES = "onlineRecordName";
const TABLE_BUTTON = "recordsTable";
const DIFFICULTY = "recordsDifficulty";
const PLATES: readonly string[] = ["plate", "focusPlate"];
const PLATE_RIM: ScreenUnits = {columns: 1, rows: 1};
const NO_RIM: ScreenUnits = {columns: 0, rows: 0};

const WINDOWS: readonly (readonly [label: string, size: ScreenWindow])[] = [
    ["1280x720", {widthPx: 1280, heightPx: 720}], ["1920x1080", {widthPx: 1920, heightPx: 1080}],
    ["a phone at 844x390", {widthPx: 1688, heightPx: 780}], ["a phone at 390x844", {widthPx: 780, heightPx: 1688}],
];

recordConsole();

interface Match {
    readonly network: MemoryNetwork;
    readonly server: TanksServer;
    readonly reports: readonly TeamScoreReport[];
    readonly state: TanksState;
    readonly players: TanksGame[];
}

interface MatchPlayer {
    readonly game: TanksGame;
    readonly site: SiteWithMatches;
}

async function startMatch(serverMode: ServerMode): Promise<Match> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), reports: TeamScoreReport[] = [];
    const server = await startTanksServer(network, serverMode, {reportTeamScore: report => reports.push(report)});
    return {network, server, reports, state: server.world.resources.get(TanksState), players: []};
}

async function addPlayer(match: Match, playerName: string, window?: ScreenWindow): Promise<MatchPlayer> {
    const {network, server, players} = match, site = new SiteWithMatches(siteThatKeepsScores()), leads = players.length === NONE;
    const afterStep = (): void => {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
        for (const {world} of players.slice(ONE)) world.step(FRAME_MS);
    };
    const clientTransport = {connect: (_url: string, handlers: NetworkTransportHandlers) => network.clientTransport.connect(server.url, handlers)};
    const game = await startTanks({site, network, clientTransport, playerName, window, afterStep: leads ? afterStep : undefined});
    players.push(game);
    return {game, site};
}

async function joinByQuickPlay({game, site}: MatchPlayer, {players, state}: Match, mode: string): Promise<void> {
    site.seat = json({...SEAT, mode});
    game.world.resources.get(TanksRunOptions).run = mode === HostedMode.Survival ? TanksRun.Survival : TanksRun.Campaign;
    await game.choose(TanksMenuAction.Coop);
    await game.press(Key.Enter);
    const [lead] = players, joined = (): boolean => !isCoopMenuOpen(game.world) && game.state.phase === TanksPhase.Playing && game.driver.ownTank() !== undefined;
    expect(await lead.driver.runUntil(joined, MAX_WAIT_FRAMES) && state.phase === TanksPhase.Playing, `player ${players.indexOf(game) + ONE} plays in the match`);
}

function stop({server, players}: Match): void {
    for (const {world} of players) world.stop();
    server.world.stop();
}

function endWithBotsWinning({server: {world}, state}: Match, score: number): void {
    Object.assign(state, {score, kills: KILLS});
    new EntityQuery(world, [TankRound]).stream({write: {round: TankRound}}).forEach(({round}) => {
        round.winnerPlayer = BOT_TEAM;
    });
}

async function teamRunEnds(match: Match, phase: TanksPhase): Promise<boolean> {
    const [lead] = match.players, over = await lead.driver.runUntil(() => match.players.every(({state}) => state.phase === phase), MAX_WAIT_FRAMES);
    for (const game of match.players) await game.settle();
    return over;
}

function shown(world: DebugWorld, name: string): string {
    return shownTexts(world, name).join().trim();
}

function listRequests({scores}: SiteWithMatches): readonly string[] {
    return scores.lines.filter(line => line.startsWith("GET") && line.includes("/scores/")).map(line => line.split("/scores/")[ONE].split("?")[NONE]);
}

function reportText(reports: readonly TeamScoreReport[]): string {
    return JSON.stringify(reports);
}

async function checkServerReports(): Promise<void> {
    log("--- the server reports a co-op run once, in the tick in which it ends");
    const match = await startMatch(ServerMode.Coop), {server, reports, state} = match, {game} = await addPlayer(match, PLAYER), {driver} = game, expected: TeamScoreReport[] = [];
    const matches = (label: string): void => expect(reportText(reports) === reportText(expected), `${label} (${reportText(reports.slice(-ONE))})`);
    game.world.resources.get(NetworkClient).connect(server.url);
    expect(await game.playing() && reports.length === NONE, "a run under way is not reported");
    endWithBotsWinning(match, RUN_SCORE);
    const reportedInTick = await driver.runUntil(() => state.phase === TanksPhase.GameOver || reports.length > NONE, MAX_WAIT_FRAMES);
    expected.push({group: "coop", board: NORMAL, score: RUN_SCORE, details: {stage: FIRST_STAGE_NUMBER, kills: KILLS}});
    expect(reportedInTick && state.phase === TanksPhase.GameOver && game.state.phase === TanksPhase.Playing, "the run is over on the server, and the page can't know yet");
    matches("the report is already made");
    await driver.step(LONG_AFTER_FRAMES);
    matches("while the results stand, nothing more is reported");

    requestTeamRetry(game.world);
    expect(await driver.runUntil(() => state.phase === TanksPhase.Playing, MAX_WAIT_FRAMES), "the team plays again");
    endWithBotsWinning(match, NO_POINTS);
    expect(await teamRunEnds(match, TanksPhase.GameOver), "a run without points ends");
    matches("it is not reported, as in solo");

    requestTeamRetry(game.world);
    expect(await driver.runUntil(() => state.phase === TanksPhase.Playing, MAX_WAIT_FRAMES), "a third run starts");
    const lastStage = driver.config.stages.length;
    Object.assign(state, {stage: lastStage - ONE, phase: TanksPhase.StageClear, phaseTimeMs: driver.config.flow.stageClearMs, score: RUN_SCORE, kills: KILLS});
    expect(await teamRunEnds(match, TanksPhase.Victory), "it clears the last stage");
    expected.push({group: "coop", board: NORMAL, score: RUN_SCORE, details: {stage: lastStage, kills: KILLS}});
    matches("a victory is reported with the last stage");
    expect(server.world.resources.tryGet(Leaderboards) === undefined && server.world.resources.tryGet(SaveData) === undefined, "the server has no save data and no lists of its own");
    stop(match);
}

async function checkSurvivalReport(): Promise<void> {
    log("--- a survival run goes to the survival board with its wave, and versus goes nowhere");
    const survival = await startMatch(ServerMode.Survival), {game} = await addPlayer(survival, PLAYER);
    game.world.resources.get(NetworkClient).connect(survival.server.url);
    expect(await game.playing() && survival.state.survival, "a survival run starts");
    Object.assign(survival.state, {wave: LATE_WAVE, score: RUN_SCORE, kills: KILLS, lives: NO_LIVES});
    expect(await teamRunEnds(survival, TanksPhase.GameOver), "the last life is lost");
    expect(reportText(survival.reports) === reportText([{group: "coop-survival", board: NORMAL, score: RUN_SCORE, details: {wave: waveNumberOf(LATE_WAVE), kills: KILLS}}]), `the wave is the one the players saw (${reportText(survival.reports)})`);
    stop(survival);

    const versus = await startMatch(ServerMode.Versus), player = await addPlayer(versus, PLAYER);
    player.game.world.resources.get(NetworkClient).connect(versus.server.url);
    expect(await player.game.driver.runUntil(() => player.game.driver.ownTank() !== undefined, MAX_WAIT_FRAMES), "a versus match runs");
    versus.state.score = RUN_SCORE;
    endWithBotsWinning(versus, RUN_SCORE);
    await player.game.driver.step(LONG_AFTER_FRAMES);
    expect(versus.reports.length === NONE, "it reports nothing");
    stop(versus);
}

async function checkTeamResult(): Promise<void> {
    log("--- the results of a match with two players say the team's place, and ask the list once");
    const match = await startMatch(ServerMode.Versus), first = await addPlayer(match, PLAYER);
    await joinByQuickPlay(first, match, HostedMode.Coop);
    const second = await addPlayer(match, NO_NAME), {world} = first.game, board = `coop/${NORMAL}`, own = row(TWO, `Tom, ${PLAYER}`, RUN_SCORE, {stage: ONE, kills: KILLS});
    await joinByQuickPlay(second, match, HostedMode.Coop);
    const {reply, release} = heldReply(), listed: Reply = json(pageOf(TEAM_COUNT, [row(ONE, "Kit, Lou", TOP_CAMPAIGN_SCORE, MOST_CAMPAIGN), own], own));
    first.site.scores.list = reply;
    const asked = listRequests(first.site).length;
    endWithBotsWinning(match, RUN_SCORE);
    expect(await first.game.driver.runUntil(() => match.players.every(game => panelShown(game.world, RESULTS_PANEL)), MAX_WAIT_FRAMES), "both see the results");
    await first.game.driver.step(REST_FRAMES);
    expect(shown(world, RESULT_LINE) === leaderboardSettingsOf(world).loading, `until the site answers the line says so (${shown(world, RESULT_LINE)})`);
    release(listed);
    await first.game.settle();
    await second.game.settle();
    expect(shown(world, RESULT_LINE) === `online best team: 2nd of ${TEAM_COUNT}` && shown(world, RESULT_BUTTON) === NO_NAME, `then the team's place (${shown(world, RESULT_LINE)})`);
    await first.game.driver.step(LONG_AFTER_FRAMES);
    expect(listRequests(first.site).slice(asked).join() === board && first.site.scores.posts.length === NONE, `the page asked for ${board} once and sent nothing (${listRequests(first.site).slice(asked).join()})`);
    expect(highScoreTableOf(tanksProgressOf(world).coopHighScores, NORMAL).length === ONE, "the score is in the co-op table of this device too");

    const other = second.game.world, settings = leaderboardSettingsOf(other);
    expect(shown(other, RESULT_LINE) === NO_NAME && shown(other, RESULT_BUTTON) === settings.teamNeedsName && second.game.driver.focusedAction() === TanksMenuAction.Retry, `a player without a name is asked for one (${shown(other, RESULT_BUTTON)})`);
    second.game.driver.tap(Key.Up);
    await first.game.settle();
    second.game.driver.tap(Key.Enter);
    await first.game.settle();
    for (const letter of "Tom") second.game.driver.input.enqueue({type: "text", text: letter});
    await first.game.settle();
    second.game.driver.tap(Key.Enter);
    await first.game.settle();
    await second.game.settle();
    expect(leaderboardsOf(other).playerName === "Tom" && shown(other, RESULT_BUTTON) === NO_NAME && second.game.driver.focusedAction() === TanksMenuAction.Retry, "with a name the button is gone, and RETRY has the focus");

    requestTeamRetry(world);
    expect(await first.game.driver.runUntil(() => match.players.every(({state}) => state.phase === TanksPhase.Playing), MAX_WAIT_FRAMES) && tanksProgressOf(world).runBoard === undefined, "the team plays again");
    first.site.scores.list = unreachable;
    endWithBotsWinning(match, RUN_SCORE);
    expect(await teamRunEnds(match, TanksPhase.GameOver) && shown(world, RESULT_LINE) === settings.unreachable, `without the site the line says that (${shown(world, RESULT_LINE)})`);
    requestTeamRetry(world);
    expect(await first.game.driver.runUntil(() => match.players.every(({state}) => state.phase === TanksPhase.Playing), MAX_WAIT_FRAMES), "one more run starts");
    endWithBotsWinning(match, NO_POINTS);
    expect(await teamRunEnds(match, TanksPhase.GameOver) && shown(world, RESULT_LINE) === NO_NAME, "a run without points says nothing");
    stop(match);
}

async function checkOtherResults(): Promise<void> {
    log("--- one player alone in a match, and two in a game joined by address, see no line");
    const alone = await startMatch(ServerMode.Versus), single = await addPlayer(alone, PLAYER);
    await joinByQuickPlay(single, alone, HostedMode.Coop);
    endWithBotsWinning(alone, RUN_SCORE);
    expect(await teamRunEnds(alone, TanksPhase.GameOver) && panelShown(single.game.world, RESULTS_PANEL), "a run of one player ends in a match");
    expect(shown(single.game.world, RESULT_LINE) === NO_NAME && listRequests(single.site).length === NONE, "without a line, and the list is not asked");
    stop(alone);

    const hosted = await startMatch(ServerMode.Coop), players = [await addPlayer(hosted, PLAYER), await addPlayer(hosted, NO_NAME)];
    for (const {game} of players) game.world.resources.get(NetworkClient).connect(hosted.server.url);
    expect(await players[NONE].game.driver.runUntil(() => players.every(({game}) => game.state.phase === TanksPhase.Playing && game.driver.ownTank() !== undefined), MAX_WAIT_FRAMES)
        && hosted.server.world.resources.get(NetworkServer).connectionCount === TWO && coopSessionOf(players[NONE].game.world).matchCode === NO_NAME, "two players play by address");
    endWithBotsWinning(hosted, RUN_SCORE);
    expect(await teamRunEnds(hosted, TanksPhase.GameOver) && players.every(({game: {world}}) => panelShown(world, RESULTS_PANEL)), "their run ends");
    expect(players.every(({game: {world}, site}) => shown(world, RESULT_LINE) === NO_NAME && shown(world, RESULT_BUTTON) === NO_NAME && listRequests(site).length === NONE), "without a line, a button or a request");
    stop(hosted);
}

function fullTeams(survival: boolean): Reply {
    const details = survival ? MOST_SURVIVAL : MOST_CAMPAIGN, topScore = survival ? TOP_SURVIVAL_SCORE : TOP_CAMPAIGN_SCORE, ownRow = row(OWN_PLACE, OWN_LONG_TEAM, topScore - TEN_ROWS, details);
    return json(pageOf(TEAM_COUNT, Array.from({length: TEN_ROWS}, (_, index) => row(index + ONE, index === ONE ? "Mia, Tom" : LONG_TEAM, topScore - index, details)), ownRow));
}

async function openOnline(site: SiteWithMatches, window?: ScreenWindow): Promise<TanksGame> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), game = await startTanks({site, window, network, playerName: OWN_LONG_NAME});
    expect(await game.choose(TanksMenuAction.Records) && panelShown(game.world, RECORDS_PANEL) && await game.choose(TanksMenuAction.ShowOnlineRecords), "RECORDS opens, and ONLINE is chosen");
    return game;
}

async function nextTable(game: TanksGame): Promise<void> {
    await game.choose(TanksMenuAction.RecordsTable);
    await game.driver.step(REST_FRAMES);
    await game.settle();
}

function tableButtonOf({world}: TanksGame): string {
    return shownTexts(world, TABLE_BUTTON).at(-ONE)?.trim() ?? NO_NAME;
}

async function checkRecords(): Promise<void> {
    log("--- ONLINE has a list for each of the four tables, with the names of the teams");
    const site = new SiteWithMatches(siteThatKeepsScores()), game = await openOnline(site), {world, driver} = game, width = panelArea(world, RECORDS_PANEL).width;
    expect(listRequests(site).join() === `campaign/${NORMAL}` && shown(world, DIFFICULTY) === "< NORMAL >" && tableButtonOf(game) === "CO-OP", `the first is the solo campaign, and its button leads to co-op (${tableButtonOf(game)})`);
    site.scores.list = fullTeams(false);
    await nextTable(game);
    expect(listRequests(site).at(-ONE) === `coop/${NORMAL}` && shown(world, DIFFICULTY) === "CO-OP  < NORMAL >" && titleMenuOf(world).recordTable === RecordTable.Coop, `co-op asks for its own list (${listRequests(site).at(-ONE)})`);
    const names = shownTexts(world, ROW_NAMES), {highlightRgb} = driver.config.records;
    expect(names.length === ONE + TEN_ROWS + ONE && names[NONE] === "TEAM" && names[TWO] === "Mia, Tom", `the teams stand under TEAM (${names.slice(NONE, TWO + ONE).join(" | ")})`);
    expect(names[ONE] === "WWWWWW…, WWWWWW…, WWWWWW…, WWWWWW…" && names[ONE].split(", ").length === SHORT_NAME_PARTS && names.every(name => driver.screenText().includes(name)), `of four long names each shows its start, and the terminal cuts nothing off (${names[ONE]}; ${names.filter(name => !driver.screenText().includes(name)).join(" | ")})`);
    const colors = shownEntities(world, ROW_NAMES).map(entity => world.entityManager.getComponent<UiText>(entity, UiText)?.foreground);
    expect(colors.filter(color => color === TextColor.packedRgb(highlightRgb)).length === ONE && colors.at(-ONE) === TextColor.packedRgb(highlightRgb), "only the player's own team is gold");
    site.scores.list = json(pageOf(ONE, [row(ONE, "Mia", RUN_SCORE, MOST_SURVIVAL_ALONE)]));
    await nextTable(game);
    expect(listRequests(site).at(-ONE) === `survival/${NORMAL}` && shownTexts(world, ROW_NAMES)[NONE] === "NAME" && tableButtonOf(game) === "CO-OP SURVIVAL", "survival follows, with players again");
    site.scores.list = fullTeams(true);
    await nextTable(game);
    expect(listRequests(site).at(-ONE) === `coop-survival/${NORMAL}` && shown(world, DIFFICULTY).startsWith("CO-OP SURVIVAL") && shownTexts(world, "onlineRecordReached")[NONE] === "WAVE", "then co-op survival, with its waves");
    expect(panelArea(world, RECORDS_PANEL).width === width, "the panel keeps its width from table to table");
    await game.choose(TanksMenuAction.ShowDeviceRecords);
    expect(titleMenuOf(world).recordTable === RecordTable.CoopSurvival && shown(world, DIFFICULTY).startsWith("CO-OP SURVIVAL") && panelArea(world, RECORDS_PANEL).width === width, "THIS DEVICE shows the same table");
    world.stop();
}

async function checkWithoutMatches(): Promise<void> {
    log("--- a site with scores and no matches keeps the two lists for players");
    const site = new SiteWithMatches(siteThatKeepsScores());
    site.offer = NOT_OFFERED;
    const game = await openOnline(site), {world} = game, teamGroups = leaderboardSettingsOf(world).groups.filter(({players}) => players === LeaderboardPlayers.Team).map(({id}) => id);
    for (let table = NONE; table < SHORT_NAME_PARTS; table++) await nextTable(game);
    expect(teamGroups.length === TWO && !listRequests(site).some(request => teamGroups.includes(request.split("/")[NONE])), `no team list is asked for (${listRequests(site).join(", ")})`);
    world.stop();
}

function expectFits({world}: TanksGame, screen: ScreenUnits, label: string): void {
    const problems = problemsBesideCoveredEdges(world, RECORDS_PANEL, screen), outside = partsOutside(world, RECORDS_PANEL, screen).filter(({name}) => !PLATES.includes(name)), rim = shownEntities(world, "plate").length > NONE ? PLATE_RIM : NO_RIM;
    const {x, y, width, height} = panelArea(world, RECORDS_PANEL), framed = {x: x - rim.columns, y: y - rim.rows, width: width + rim.columns * TWO, height: height + rim.rows * TWO};
    expect(outside.length === NONE && problems === NO_PROBLEMS && fitsScreen(framed, screen.columns, screen.rows), `${label} fits ${screen.columns.toFixed(ONE)}x${screen.rows.toFixed(ONE)} with its frame (columns ${framed.x.toFixed(TWO)} to ${(framed.x + framed.width).toFixed(TWO)}; ${overflowText(outside)}; ${problems})`);
}

async function checkFit(label: string, window: ScreenWindow | undefined): Promise<void> {
    log(`--- the longest teams fit ${label}`);
    const site = new SiteWithMatches(siteThatKeepsScores()), game = await openOnline(site, window), screen = window === undefined ? TERMINAL_LAYOUT : game.screenUnits(window);
    site.scores.list = fullTeams(false);
    await nextTable(game);
    expect(shownTexts(game.world, ROW_NAMES).length === ONE + TEN_ROWS + ONE, "the co-op list is full");
    expectFits(game, screen, "co-op");
    await nextTable(game);
    expectFits(game, screen, "survival, with its long button");
    site.scores.list = fullTeams(true);
    await nextTable(game);
    expectFits(game, screen, "co-op survival");
    game.world.stop();
}

async function endsOnPhone(match: Match, phase: TanksPhase): Promise<boolean> {
    const [{world}] = match.players, {state} = match, survival = state.survival, {stages} = world.resources.get(TanksConfig);
    Object.assign(state, survival ? {...MOST_SURVIVAL, score: TOP_SURVIVAL_SCORE, lives: NO_LIVES} : {stage: stages.length - ONE, kills: MOST_CAMPAIGN.kills, score: TOP_CAMPAIGN_SCORE, phase});
    const over = await teamRunEnds(match, phase), progress = tanksProgressOf(world);
    progress.unlockedThisRun.push(UNLOCKED_DIFFICULTY);
    progress.revision++;
    await match.players[NONE].settle();
    return over;
}

async function checkPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the longest teams stay clear of the covered edges of ${phone.label}`);
    const clearIn = (game: TanksGame, panel: string, what: string): Promise<void> => expectClearOnPhone({world: game.world, panel, phone, screen: game.screenUnits(phone), rim: PLATE_RIM, step: () => game.driver.step()}, what);
    const site = new SiteWithMatches(siteThatKeepsScores()), list = await openOnline(site, phone);
    if (phone.hasTouchControls) list.driver.connectTouchControls();
    for (const [table, survival] of [["co-op", false], ["survival", false], ["co-op survival", true]] as const) {
        site.scores.list = fullTeams(survival);
        await nextTable(list);
        await clearIn(list, RECORDS_PANEL, `the online list for ${table}`);
    }
    site.scores.list = unreachable;
    await list.choose(TanksMenuAction.ShowOnlineRecords);
    await clearIn(list, RECORDS_PANEL, "the old online list");
    await list.choose(TanksMenuAction.ShowDeviceRecords);
    await clearIn(list, RECORDS_PANEL, "the co-op survival scores of this device");
    list.world.stop();

    for (const [mode, phases] of [[HostedMode.Coop, [TanksPhase.GameOver, TanksPhase.Victory]], [HostedMode.Survival, [TanksPhase.GameOver]]] as const) {
        for (const phase of phases) {
            const match = await startMatch(ServerMode.Versus), first = await addPlayer(match, NO_NAME, phone), {game} = first, {world} = game;
            if (phone.hasTouchControls) game.driver.connectTouchControls();
            await joinByQuickPlay(first, match, mode);
            await joinByQuickPlay(await addPlayer(match, PLAYER), match, mode);
            first.site.scores.list = fullTeams(mode === HostedMode.Survival);
            expect(await endsOnPhone(match, phase) && shown(world, RESULT_BUTTON) !== NO_NAME, `the results of ${mode} ask for a name`);
            await clearIn(game, RESULTS_PANEL, `the ${phase} of ${mode} with the name button`);
            leaderboardsOf(world).rename(OWN_LONG_NAME);
            leaderboardsOf(world).refresh(tanksProgressOf(world).runBoard!);
            await game.settle();
            expect(shown(world, RESULT_LINE).startsWith("online best team: 34th"), `then they say the team's place (${shown(world, RESULT_LINE)})`);
            await clearIn(game, RESULTS_PANEL, `the ${phase} of ${mode} with the team's place`);
            stop(match);
        }
    }

    const hosted = await startMatch(ServerMode.Coop), {game} = await addPlayer(hosted, PLAYER, phone);
    if (phone.hasTouchControls) game.driver.connectTouchControls();
    game.world.resources.get(NetworkClient).connect(hosted.server.url);
    expect(await game.playing() && await endsOnPhone(hosted, TanksPhase.Victory) && shown(game.world, RESULT_LINE) === NO_NAME && shown(game.world, RESULT_BUTTON) === NO_NAME, "a victory by address has neither");
    await clearIn(game, RESULTS_PANEL, "the victory without an online line");
    stop(hosted);
}

async function main(): Promise<void> {
    await checkServerReports();
    await checkSurvivalReport();
    await checkTeamResult();
    await checkOtherResults();
    await checkRecords();
    await checkWithoutMatches();
    await checkFit("the smallest terminal", undefined);
    for (const [label, size] of WINDOWS) await checkFit(label, size);
    for (const phone of PHONE_SCREENS) await checkFit(phone.label, phone);
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) await checkPhone(phone);
    finishTest("tanks team scores integration test");
}

void main();
