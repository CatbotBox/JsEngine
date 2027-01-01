import {coopSessionOf} from "../../../src/engine/coop";
import {isCoopMenuOpen} from "../../../src/engine/coop/menu";
import {NOT_OFFERED, SEAT} from "../../../src/engine/coop/quickPlay/matchTestRig";
import {EntityQuery} from "../../../src/engine/core";
import {Key, PointerKind} from "../../../src/engine/input";
import {Leaderboards, leaderboardSettingsOf, leaderboardsOf} from "../../../src/engine/leaderboards";
import {heldReply, json, pageOf, row, unreachable} from "../../../src/engine/leaderboards/leaderboardTestRig";
import type {Reply} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {NetworkClient} from "../../../src/engine/network";
import type {NetworkTransportHandlers} from "../../../src/engine/network";
import type {TeamScoreReport} from "../../../src/engine/platform";
import {SaveData} from "../../../src/engine/saveData";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {LocalPosition} from "../../../src/engine/translation";
import {UiBox} from "../../../src/engine/ui";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../demo/swarm/generated/resources";
import {Enemy} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {Ship} from "../../../demo/swarm/scripts/player/shipComponents";
import {HighScoreMode, highScoreTable} from "../../../demo/swarm/scripts/progress/highScores";
import {recordHighScore, swarmProgressOf} from "../../../demo/swarm/scripts/progress/progress";
import {shownEntities, shownTexts, siteThatKeepsScores, SiteWithMatches, takePlayerName} from "../../support/onlineScores";
import {expectClearOnPhone} from "../../support/phonePanels";
import {connectTouchControls, PHONE_SCREENS, UPRIGHT_PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen, ScreenWindow} from "../../support/phoneScreens";
import {fitsScreen, overflowText, panelArea, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import {startSwarmServerWorld} from "../../support/swarm/coopWorlds";
import type {SwarmServerWorld} from "../../support/swarm/coopWorlds";
import {GAME_OVER_PANEL, HIGH_SCORES_PANEL, HIGHEST_WAVE, startOnlineTerminal, startOnlineWindow} from "../../support/swarm/onlineGame";
import type {OnlineSwarm} from "../../support/swarm/onlineGame";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {EASY_DIFFICULTY, FRAME_MS, LAST_LIFE} from "../../support/swarm/testConstants";

const NO_PROBLEMS = "";
const SWARM_MODE = "";
const NETWORK_SEED = 20261230;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const TERMINAL = {columns: 80, rows: 24};
const MAX_WAIT_FRAMES = 900;
const LONG_AFTER_FRAMES = 120;
const REST_FRAMES = 20;
const CONFIRM_FRAMES = 60;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const FOUR_PLAYERS = 4;
const TEN_ROWS = 10;
const PLAYER = "Mia";
const NO_NAME = "";
const NORMAL = "NORMAL";
const RUN_SCORE = 4321;
const LOWER_SCORE = 1200;
const NO_POINTS = 0;
const WAVE = 7;
const TOP_TEAM_SCORE = 200_000_000;
const TEAM_COUNT = 118;
const OWN_PLACE = 34;
const LONG_NAMES = ["WWWWWWWWWWWW", "WWWWWWWWWWWM", "WWWWWWWWWWMW"];
const OWN_LONG_NAME = "MWMWMWMWMWMW";
const LONG_TEAM = [...LONG_NAMES, "WWWWWWWWWMWW"].join(", ");
const OWN_LONG_TEAM = [OWN_LONG_NAME, ...LONG_NAMES].join(", ");
const FITTED_LONG_TEAM = "WWWWWWWW…, WWWWWWWW…, WWWWWWWW…, WWWWWWWW…";
const RESULT_LINE = "gameOverOnline";
const NAME_BUTTON = "nameButton";
const ROW_NAMES = "onlineScoreName";
const MODE_BUTTON = "highScoresMode";
const SOLO_ONLY = "highScoresSoloOnly";
const LONGEST_SHIP = "INTERCEPTOR";
const BEST_COMBO = 999;
const MOST_KILLS = 99999;
const LONGEST_RUN_MS = 35999000;
const MANY_PICKS = 9;
const LONGEST_HINT = "clear wave 10 or later without a bomb";

const WINDOWS: readonly (readonly [label: string, size: ScreenWindow])[] = [
    ["1280x720", {widthPx: 1280, heightPx: 720}], ["1600x1000", {widthPx: 1600, heightPx: 1000}], ["1920x1080", {widthPx: 1920, heightPx: 1080}],
    ["a phone at 844x390", {widthPx: 844, heightPx: 390}], ["a phone at 390x844, two pixels a point", {widthPx: 780, heightPx: 1688}],
];

interface MatchPlayer {
    readonly game: OnlineSwarm;
    readonly site: SiteWithMatches;
}

function newSite(): SiteWithMatches {
    const site = new SiteWithMatches(siteThatKeepsScores());
    site.seat = json({...SEAT, mode: SWARM_MODE});
    return site;
}

class Match {
    public readonly reports: TeamScoreReport[] = [];
    public readonly players: MatchPlayer[] = [];
    public server!: SwarmServerWorld;
    private readonly network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS});

    public static async start(): Promise<Match> {
        const match = new Match();
        match.server = await startSwarmServerWorld(match.network, {reportTeamScore: report => match.reports.push(report)});
        return match;
    }

    public get state(): SwarmState {
        return this.server.world.resources.get(SwarmState);
    }

    public get lead(): OnlineSwarm {
        return this.players[NONE].game;
    }

    public async addPlayer(playerName: string, window?: ScreenWindow): Promise<MatchPlayer> {
        const site = newSite(), leads = this.players.length === NONE;
        const connection = {
            network: this.network,
            clientTransport: {connect: (_url: string, handlers: NetworkTransportHandlers) => this.network.clientTransport.connect(this.server.url, handlers)},
            afterStep: () => leads ? this.stepOthers() : undefined,
        };
        const game = window === undefined ? await startOnlineTerminal(site, TERMINAL, connection) : await startOnlineWindow(site, window, connection), player = {game, site};
        await takePlayerName(game.world, playerName);
        this.players.push(player);
        return player;
    }

    public async joinByQuickPlay({game}: MatchPlayer, difficulty?: number): Promise<void> {
        await game.press(Key.C);
        await game.step();
        if (difficulty !== undefined) game.world.resources.get(SwarmRunOptions).difficulty = difficulty;
        await game.press(Key.Enter);
        expect(await this.until(() => !isCoopMenuOpen(game.world) && game.driver.state.phase === SwarmPhase.Playing && this.shipCount() === this.players.length), `player ${this.players.length} plays in the match`);
    }

    public async joinByAddress({game}: MatchPlayer): Promise<void> {
        game.world.resources.get(NetworkClient).connect(this.server.url);
        expect(await this.until(() => game.driver.state.phase === SwarmPhase.Playing && this.shipCount() === this.players.length), `player ${this.players.length} joins by address`);
    }

    public async until(done: () => boolean): Promise<boolean> {
        for (let frame = 0; frame < MAX_WAIT_FRAMES && !done(); frame++) await this.lead.step(ONE);
        return done();
    }

    public async crashOnServer(score: number): Promise<boolean> {
        const crash = (): boolean => {
            if (this.state.phase === SwarmPhase.Playing) this.putEnemiesOnShips(score);
            return this.state.phase === SwarmPhase.GameOver;
        };
        return this.until(crash);
    }

    public async runEnds(score: number): Promise<boolean> {
        const over = await this.crashOnServer(score) && await this.until(() => this.players.every(({game}) => game.driver.state.phase === SwarmPhase.GameOver));
        await this.settle();
        await this.lead.step(CONFIRM_FRAMES);
        return over;
    }

    public async settle(): Promise<void> {
        for (const {game: {world}} of this.players) await leaderboardsOf(world).settled();
        await this.lead.step();
    }

    public async playAgain(): Promise<boolean> {
        await this.lead.press(Key.R);
        return this.until(() => this.state.phase === SwarmPhase.Playing && this.players.every(({game}) => game.driver.state.phase === SwarmPhase.Playing));
    }

    public stop(): void {
        for (const {game} of this.players) game.world.stop();
        this.server.world.stop();
    }

    private shipCount(): number {
        const query = new EntityQuery(this.server.world, [Ship]), count = query.entityCountIncludingDisabled();
        query.dispose();
        return count;
    }

    private putEnemiesOnShips(score: number): void {
        const ships = new EntityQuery(this.server.world, [Ship]), enemies = new EntityQuery(this.server.world, [Enemy, LocalPosition]);
        let xUnits = NONE, yUnits = NONE;
        if (enemies.hasEntity()) Object.assign(this.state, {score, wave: WAVE, lives: LAST_LIFE});
        ships.stream({write: {ship: Ship}}).forEach(({ship}) => {
            ship.invulnerableRemainingMs = NONE;
            ({xUnits, yUnits} = ship);
        });
        enemies.stream({write: {position: LocalPosition}}).forEach(({position}) => {
            position.x = xUnits;
            position.y = yUnits;
        });
        for (const query of [ships, enemies]) query.dispose();
    }

    private stepOthers(): void {
        this.network.advance(FRAME_MS);
        this.server.world.step(FRAME_MS);
        for (const {game} of this.players.slice(ONE)) game.driver.step();
    }
}

function listRequests({scores}: SiteWithMatches): readonly string[] {
    return scores.lines.filter(line => line.startsWith("GET") && line.includes("/scores/")).map(line => line.split("/scores/")[ONE].split("?")[NONE]);
}

function reportOf(score: number, board: string = NORMAL): TeamScoreReport {
    return {group: "coop", board, score, details: {wave: WAVE}};
}

async function checkServerReports(): Promise<void> {
    log("--- the server reports a run once, in the tick in which it ends");
    const match = await Match.start(), player = await match.addPlayer(PLAYER), {game} = player, expected: TeamScoreReport[] = [];
    const matches = (label: string): void => expect(JSON.stringify(match.reports) === JSON.stringify(expected), `${label} (${JSON.stringify(match.reports.slice(-ONE))})`);
    await match.joinByQuickPlay(player);
    matches("a run under way is not reported");
    expected.push(reportOf(RUN_SCORE));
    expect(await match.crashOnServer(RUN_SCORE) && game.driver.state.phase === SwarmPhase.Playing, "the last life is lost on the server, and the page can't know yet");
    matches("the report is already made");
    await game.step(LONG_AFTER_FRAMES);
    matches("while the results stand, nothing more is reported");
    expect(await match.playAgain() && await match.runEnds(LOWER_SCORE), "the next run ends");
    expected.push(reportOf(LOWER_SCORE));
    matches("it has its own report");
    expect(await match.playAgain() && await match.runEnds(NO_POINTS), "a run without points ends");
    matches("it is not reported, as in solo");
    expect(await match.playAgain(), "one more run starts");
    match.state.customRun = true;
    expect(await match.runEnds(RUN_SCORE), "a run with changed settings ends");
    matches("it is not reported either");
    const {resources} = match.server.world;
    expect(resources.tryGet(Leaderboards) === undefined && resources.tryGet(SaveData) === undefined, "the server has no save data and no lists of its own");
    match.stop();

    const easy = await Match.start(), beginner = await easy.addPlayer(PLAYER);
    await easy.joinByQuickPlay(beginner, EASY_DIFFICULTY);
    expect(await easy.runEnds(RUN_SCORE) && JSON.stringify(easy.reports) === JSON.stringify([reportOf(RUN_SCORE, "EASY")]), `a run on EASY goes to the EASY board (${JSON.stringify(easy.reports)})`);
    expect(!beginner.game.shows(RESULT_LINE) && !beginner.game.shows(NAME_BUTTON) && listRequests(beginner.site).length === NONE, "one player alone sees no line, and the list is not asked");
    easy.stop();
}

async function checkTeamResult(): Promise<void> {
    log("--- game over after a match with two players says the team's place, and asks the list once");
    const match = await Match.start(), first = await match.addPlayer(PLAYER);
    await match.joinByQuickPlay(first);
    const second = await match.addPlayer(NO_NAME), {game, site} = first, other = second.game, settings = leaderboardSettingsOf(game.world);
    await match.joinByQuickPlay(second);
    const {reply, release} = heldReply(), own = row(TWO, `Tom, ${PLAYER}`, RUN_SCORE, {wave: WAVE});
    site.scores.list = reply;
    expect(await match.crashOnServer(RUN_SCORE) && await match.until(() => match.players.every(player => player.game.shows(GAME_OVER_PANEL))), "both see game over");
    await game.step();
    expect(game.textOf(RESULT_LINE) === settings.loading, `until the site answers the line says so (${game.textOf(RESULT_LINE)})`);
    release(json(pageOf(TEAM_COUNT, [row(ONE, "Kit, Lou", TOP_TEAM_SCORE, {wave: WAVE}), own], own)));
    await match.settle();
    await game.step(CONFIRM_FRAMES);
    expect(game.textOf(RESULT_LINE) === `online: your best team is 2nd of ${TEAM_COUNT}` && !game.shows(NAME_BUTTON), `then the team's place (${game.textOf(RESULT_LINE)})`);
    expect(listRequests(site).join() === `coop/${NORMAL}` && site.scores.posts.length === NONE, `the page asked for the list once and sent nothing (${listRequests(site).join()})`);
    expect(highScoreTable(swarmProgressOf(game.world).highScores, HighScoreMode.Coop, NORMAL).length === ONE, "the score is in the co-op table of this device too");

    expect(!other.shows(RESULT_LINE) && other.textOf(NAME_BUTTON) === settings.teamNeedsName && other.focusedName === "retryButton", `a player without a name is asked for one (${other.textOf(NAME_BUTTON)})`);
    other.driver.tap(Key.W);
    await game.step();
    other.driver.tap(Key.Enter);
    await game.step();
    other.driver.input.enqueue({type: "text", text: "Tom"});
    await game.step();
    other.driver.tap(Key.Enter);
    await game.step();
    await match.settle();
    expect(leaderboardsOf(other.world).playerName === "Tom" && !other.shows(NAME_BUTTON) && other.focusedName === "retryButton", `with a name the button is gone, and RETRY has the focus (${other.focusedName})`);

    site.scores.list = unreachable;
    expect(await match.playAgain() && !game.shows(RESULT_LINE) && await match.runEnds(RUN_SCORE), "the team plays another run");
    expect(game.textOf(RESULT_LINE) === settings.unreachable, `without the site the line says that (${game.textOf(RESULT_LINE)})`);
    expect(await match.playAgain() && await match.runEnds(NO_POINTS) && !game.shows(RESULT_LINE), "a run without points says nothing");
    match.stop();
}

async function checkJoinedByAddress(): Promise<void> {
    log("--- two players in a game joined by address see no line");
    const match = await Match.start(), players = [await match.addPlayer(PLAYER)];
    await match.joinByAddress(players[NONE]);
    players.push(await match.addPlayer(NO_NAME));
    await match.joinByAddress(players[ONE]);
    expect(coopSessionOf(match.lead.world).matchCode === NO_NAME && await match.runEnds(RUN_SCORE), "their run ends");
    expect(players.every(({game, site}) => game.shows(GAME_OVER_PANEL) && !game.shows(RESULT_LINE) && !game.shows(NAME_BUTTON) && listRequests(site).length === NONE), "without a line, a button or a request");
    match.stop();
}

function fullTeams(): Reply {
    const details = {wave: HIGHEST_WAVE}, own = row(OWN_PLACE, OWN_LONG_TEAM, TOP_TEAM_SCORE - TEN_ROWS, details);
    return json(pageOf(TEAM_COUNT, Array.from({length: TEN_ROWS}, (_, index) => row(index + ONE, index === ONE ? "Zoë, Tom" : LONG_TEAM, TOP_TEAM_SCORE - index, details)), own));
}

async function openOnline(site: SiteWithMatches, window?: ScreenWindow): Promise<OnlineSwarm> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), connection = {network, afterStep: () => undefined};
    const game = window === undefined ? await startOnlineTerminal(site, TERMINAL, connection) : await startOnlineWindow(site, window, connection);
    await takePlayerName(game.world, OWN_LONG_NAME);
    await game.press(Key.H, Key.D, Key.Enter);
    await shownListLoaded(game);
    return game;
}

async function shownListLoaded(game: OnlineSwarm): Promise<void> {
    await game.step(REST_FRAMES);
    await leaderboardsOf(game.world).settled();
    await game.step();
}

async function switchMode(game: OnlineSwarm): Promise<void> {
    await game.tapOn(MODE_BUTTON);
    await shownListLoaded(game);
}

function highlighted(game: OnlineSwarm): readonly boolean[] {
    const {ownRowFill} = game.world.resources.get(SwarmConfig).menu.highScores;
    return shownEntities(game.world, "onlineScoreBar").map(bar => game.world.entityManager.getComponent<UiBox>(bar, UiBox)?.background === ownRowFill);
}

async function checkHighScores(): Promise<void> {
    log("--- ONLINE has a co-op list with the names of the teams");
    const site = newSite(), game = await openOnline(site), {width} = panelArea(game.world, HIGH_SCORES_PANEL);
    expect(listRequests(site).join() === `solo/${NORMAL}` && game.textOf(MODE_BUTTON) === "< SOLO >" && !game.shows(SOLO_ONLY), `ONLINE begins with the solo list and has the switch (${game.textOf(MODE_BUTTON)})`);
    await switchMode(game);
    expect(listRequests(site).at(-ONE) === `coop/${NORMAL}` && game.textOf(MODE_BUTTON) === "< CO-OP >" && game.textOf("highScoresMessageStatus") === "no scores yet: be the first", "co-op asks for its own list, and an empty one says so");
    site.scores.list = fullTeams();
    await game.tapOn("highScoresOnlineTab");
    await shownListLoaded(game);
    const names = shownTexts(game.world, ROW_NAMES);
    expect(names.length === TEN_ROWS + ONE && names[ONE] === "Zoë, Tom" && names[NONE] === FITTED_LONG_TEAM, `each of four long names shows its start (${names[NONE]})`);
    expect(names.every(name => game.screenText.includes(name)), `and the terminal cuts nothing off\n${game.screenText}`);
    expect(highlighted(game).filter(Boolean).length === ONE && highlighted(game).at(-ONE) === true && game.shows("onlineScoreGap"), "only the player's own team stands out, below a gap");
    const asked = listRequests(site).length;
    for (const press of [ONE, TWO, ONE]) await game.step(press).then(() => game.tapOn(MODE_BUTTON));
    await shownListLoaded(game);
    expect(listRequests(site).slice(asked).join() === `solo/${NORMAL}` && panelArea(game.world, HIGH_SCORES_PANEL).width === width, "switching quickly asks only for the list that is left standing, and the panel keeps its width");
    await switchMode(game);
    await game.tapOn("highScoresDifficulty");
    await shownListLoaded(game);
    expect(listRequests(site).at(-ONE) === "coop/HARD", `the difficulty changes the co-op list too (${listRequests(site).at(-ONE)})`);
    game.world.stop();
}

async function checkWithoutMatches(): Promise<void> {
    log("--- a site with scores and no matches keeps the solo list alone");
    const site = newSite();
    site.offer = NOT_OFFERED;
    const game = await openOnline(site);
    expect(game.shows(SOLO_ONLY) && !game.shows(MODE_BUTTON), "ONLINE says that only solo runs count");
    await game.tapOn("highScoresDeviceTab");
    await game.tapOn(MODE_BUTTON);
    expect(game.textOf(MODE_BUTTON) === "< CO-OP >", "THIS DEVICE shows its co-op scores");
    await game.tapOn("highScoresOnlineTab");
    await shownListLoaded(game);
    expect(game.shows(SOLO_ONLY) && listRequests(site).every(request => request.startsWith("solo/")), `ONLINE stays with solo after that (${listRequests(site).join(", ")})`);
    game.world.stop();
}

function expectFits(game: OnlineSwarm, panelName: string, what: string): void {
    const problems = problemsBesideCoveredEdges(game.world, panelName, game.size), outside = partsOutside(game.world, panelName, game.size), {columns, rows} = game.size;
    expect(shownEntities(game.world, panelName).length === ONE && outside.length === NONE && problems === NO_PROBLEMS && fitsScreen(panelArea(game.world, panelName), columns, rows), `${what} fits ${columns.toFixed(ONE)}x${rows.toFixed(ONE)} (${overflowText(outside)}; ${problems})`);
}

function fillLocalTable({world}: OnlineSwarm): void {
    const {tableSize} = world.resources.get(SwarmConfig).hud.highScores;
    for (let entry = NONE; entry < tableSize; entry++) {
        recordHighScore(world, HighScoreMode.Coop, NORMAL, {score: TOP_TEAM_SCORE - entry, wave: HIGHEST_WAVE, ship: LONGEST_SHIP, bestCombo: BEST_COMBO, date: "2026-12-01"}, tableSize);
    }
}

async function checkFit(label: string, window: ScreenWindow | undefined): Promise<void> {
    log(`--- the longest teams fit ${label}`);
    const site = newSite(), list = await openOnline(site, window);
    site.scores.list = fullTeams();
    await switchMode(list);
    const names = shownTexts(list.world, ROW_NAMES);
    expect(names.length === TEN_ROWS + ONE && names[NONE].split(", ").length === FOUR_PLAYERS && names[NONE].split(", ").every(name => name.length > ONE), `four long names stay apart (${names[NONE]})`);
    expectFits(list, HIGH_SCORES_PANEL, "the co-op list");
    site.scores.list = unreachable;
    await list.tapOn("highScoresOnlineTab");
    await shownListLoaded(list);
    expect(list.shows("highScoresStatus"), "without the site the old list stays, with a line that says so");
    expectFits(list, HIGH_SCORES_PANEL, "that list");
    list.world.stop();

    const match = await Match.start(), player = await match.addPlayer(NO_NAME, window), {game} = player;
    await match.joinByQuickPlay(player);
    await match.joinByQuickPlay(await match.addPlayer(PLAYER));
    fillLocalTable(game);
    player.site.scores.list = fullTeams();
    expect(await match.runEnds(TOP_TEAM_SCORE) && game.shows(NAME_BUTTON), "game over in a match has the name button");
    expectFits(game, GAME_OVER_PANEL, "game over with the name button");
    await takePlayerName(game.world, OWN_LONG_NAME);
    leaderboardsOf(game.world).refresh({group: "coop", board: NORMAL});
    await match.settle();
    expect(game.textOf(RESULT_LINE) === `online: your best team is ${OWN_PLACE}th of ${TEAM_COUNT}`, `then the team's place (${game.textOf(RESULT_LINE)})`);
    expectFits(game, GAME_OVER_PANEL, "game over with the team's place");
    match.stop();
}

function fillRun({state, players}: Match): void {
    const [{game}] = players, {augments, shipModels, difficulties} = game.world.resources.get(SwarmConfig);
    for (const {unlock} of [...shipModels, ...difficulties]) if (unlock.hint !== NO_NAME) unlock.hint = LONGEST_HINT;
    fillLocalTable(game);
    for (const run of [state, ...players.map(({game: {driver}}) => driver.state)]) {
        Object.assign(run, {augmentPicks: augments.list.map(() => MANY_PICKS), bestCombo: BEST_COMBO, kills: MOST_KILLS, runTimeMs: LONGEST_RUN_MS});
    }
}

async function checkPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the longest teams stay clear of the covered edges of ${phone.label}`);
    const site = newSite(), list = await openOnline(site, phone), {world} = list;
    const clearIn = (game: OnlineSwarm, panel: string, what: string): Promise<void> => expectClearOnPhone({world: game.world, panel, phone, screen: game.size, step: () => game.step(ONE)}, what);
    if (phone.hasTouchControls) connectTouchControls(world);
    fillLocalTable(list);
    site.scores.list = fullTeams();
    await switchMode(list);
    await clearIn(list, HIGH_SCORES_PANEL, "the co-op list");
    site.scores.list = unreachable;
    await list.tapOn("highScoresOnlineTab", PointerKind.Touch);
    await shownListLoaded(list);
    expect(list.shows("highScoresStatus"), "without the site the old list stays, with a line that says so");
    await clearIn(list, HIGH_SCORES_PANEL, "the old co-op list");
    await list.tapOn("highScoresDeviceTab", PointerKind.Touch);
    expect(list.textOf(MODE_BUTTON) === "< CO-OP >", "THIS DEVICE shows its co-op scores");
    await clearIn(list, HIGH_SCORES_PANEL, "the co-op scores of this device");
    world.stop();

    const match = await Match.start(), player = await match.addPlayer(NO_NAME, phone), {game} = player, over = (what: string): Promise<void> => clearIn(game, GAME_OVER_PANEL, `game over ${what}`);
    if (phone.hasTouchControls) connectTouchControls(game.world);
    await match.joinByQuickPlay(player);
    await match.joinByQuickPlay(await match.addPlayer(PLAYER));
    fillRun(match);
    player.site.scores.list = fullTeams();
    expect(await match.runEnds(TOP_TEAM_SCORE) && game.shows(NAME_BUTTON), "game over in a match has the name button");
    await over("with the name button");
    await takePlayerName(game.world, OWN_LONG_NAME);
    leaderboardsOf(game.world).refresh({group: "coop", board: NORMAL});
    await match.settle();
    expect(game.textOf(RESULT_LINE) === `online: your best team is ${OWN_PLACE}th of ${TEAM_COUNT}`, `then the team's place (${game.textOf(RESULT_LINE)})`);
    await over("with the team's place");
    match.stop();

    const hosted = await Match.start(), guest = await hosted.addPlayer(PLAYER, phone);
    if (phone.hasTouchControls) connectTouchControls(guest.game.world);
    await hosted.joinByAddress(guest);
    await hosted.joinByAddress(await hosted.addPlayer(NO_NAME));
    fillRun(hosted);
    expect(await hosted.runEnds(TOP_TEAM_SCORE) && !guest.game.shows(RESULT_LINE) && !guest.game.shows(NAME_BUTTON), "game over in a game joined by address has neither");
    await clearIn(guest.game, GAME_OVER_PANEL, "game over without an online line");
    hosted.stop();
}

async function main(): Promise<void> {
    await checkServerReports();
    await checkTeamResult();
    await checkJoinedByAddress();
    await checkHighScores();
    await checkWithoutMatches();
    await checkFit("the smallest terminal", undefined);
    for (const [label, size] of WINDOWS) await checkFit(label, size);
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) await checkFit(phone.label, phone);
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) await checkPhone(phone);
    finishSwarmTest("swarm team scores integration test");
}

void main();
