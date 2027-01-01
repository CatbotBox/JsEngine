import {changeSetting} from "../../../src/engine/gameSettings";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {leaderboardsOf, MOST_SHOWN_ROWS, REFRESH_REST_MS} from "../../../src/engine/leaderboards";
import type {LeaderboardRow} from "../../../src/engine/leaderboards";
import {json, NOT_FOUND, pageOf, row, ScriptedSite, text, unreachable} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {isNameMenuOpen} from "../../../src/engine/leaderboards/menu";
import type {PlatformSite} from "../../../src/engine/platform/platform";
import {UiBox} from "../../../src/engine/ui";
import {SwarmConfig, SwarmPhase, SwarmRunOptions} from "../../../demo/swarm/generated/resources";
import {HighScoreMode} from "../../../demo/swarm/scripts/progress/highScores";
import {recordHighScore} from "../../../demo/swarm/scripts/progress/progress";
import {PLAYER_NAME, shownEntities, shownTexts, takePlayerName} from "../../support/onlineScores";
import {expectClearOnPhone} from "../../support/phonePanels";
import {connectTouchControls, holdTouchStick, PHONE_SCREENS, releaseTouchStick, UPRIGHT_PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen} from "../../support/phoneScreens";
import {cutTexts, overflowText, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import {wrongButtonsUnderFinger} from "../../support/uiPointer";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {GAME_OVER_PANEL, HIGH_SCORES_PANEL, HIGHEST_WAVE, LARGEST_SCORE, NAME_PANEL, siteWithWidestList, startOnlineTerminal, startOnlineWindow, WIDEST_NAME} from "../../support/swarm/onlineGame";
import type {OnlineSwarm} from "../../support/swarm/onlineGame";
import {FRAME_MS, HARD_DIFFICULTY, TERMINAL_SIZE} from "../../support/swarm/testConstants";

const SMALLEST_TERMINAL = {columns: 80, rows: 24};
const WINDOWS = [
    {widthPx: 1280, heightPx: 720},
    {widthPx: 1920, heightPx: 1080},
    {widthPx: 844, heightPx: 390},
    {widthPx: 570, heightPx: 390},
];
const SOLO_TABLE = "HIGH SCORES   SOLO";
const COOP_TABLE = "HIGH SCORES   CO-OP";
const SCORE = 4321;
const NO_SCORE = 0;
const LOWEST_SCORE = 1;
const WAVE = 7;
const DETAILS = {wave: WAVE};
const PLAYERS = 14;
const OWN_PLACE_BELOW = 12;
const TOP_PLACE = 1;
const SECOND_PLACE = 2;
const LEFT_SIDE = 0.1;
const RIGHT_SIDE = 0.9;
const REST_FRAMES = Math.ceil(REFRESH_REST_MS / FRAME_MS) + 2;
const LIVES_FIELD = "ship.startLives";
const CHANGED_LIVES = 5;
const LIST_ADDRESS = /\/scores\/solo\/([A-Z]+)/;
const KEYS_THAT_ACT_BENEATH = [Key.R, Key.T, Key.H, Key.O];
const TYPED_BY_THOSE_KEYS = "RTHO";
const LETTER_ROWS = 4;
const LONGEST_SHIP = "INTERCEPTOR";
const BEST_COMBO = 999;
const MANY_PICKS = 9;
const LONGEST_HINT = "clear wave 10 or later without a bomb";
const ONE_FRAME = 1;
const NO_PROBLEMS = "";

function rowsFrom(...names: readonly string[]): LeaderboardRow[] {
    return names.map((name, index) => row(index + TOP_PLACE, name, SCORE - index, DETAILS));
}

function boardsAsked(site: ScriptedSite): readonly string[] {
    return site.requests.filter(({method}) => method === "GET").flatMap(({url}) => LIST_ADDRESS.exec(url)?.[1] ?? []);
}

function highlighted(game: OnlineSwarm): readonly boolean[] {
    const {ownRowFill} = game.world.resources.get(SwarmConfig).menu.highScores;
    return shownEntities(game.world, "onlineScoreBar").map(bar => game.world.entityManager.getComponent<UiBox>(bar, UiBox)?.background === ownRowFill);
}

async function openOnlineTab(game: OnlineSwarm): Promise<void> {
    await game.press(Key.H, Key.D, Key.Enter);
    await leaderboardsOf(game.world).settled();
    await game.step();
}

async function checkNotOffered(site: PlatformSite | undefined, reason: string): Promise<void> {
    log(`--- ${reason} the screens stay as they were`);
    const game = await startOnlineTerminal(site, TERMINAL_SIZE);
    await game.press(Key.H);
    expect(game.screenText.includes(SOLO_TABLE) && !game.shows(HIGH_SCORES_PANEL), "H shows the solo table beside the title");
    await game.press(Key.H);
    expect(game.screenText.includes(COOP_TABLE), "H again shows the co-op table");
    await game.press(Key.H);
    expect(!game.screenText.includes(COOP_TABLE) && !game.shows(HIGH_SCORES_PANEL), "and once more hides it");
    expect(await game.play(), "a run starts");
    await game.loseWith(SCORE, WAVE);
    expect(game.shows(GAME_OVER_PANEL) && !game.shows("gameOverOnline") && !game.shows("nameButton") && game.focusedName === "retryButton", "game over says nothing about online scores");
    game.world.stop();
}

async function checkTabs(): Promise<void> {
    log("--- the two tabs");
    const site = new ScriptedSite(), game = await startOnlineTerminal(site, SMALLEST_TERMINAL), options = game.world.resources.get(SwarmRunOptions);
    const titleDifficulty = options.difficulty;
    expect(await game.play(), "a run starts");
    await game.loseWith(SCORE, WAVE);
    await game.returnToTitle();
    site.list = json(pageOf(SECOND_PLACE, rowsFrom("Zoë", PLAYER_NAME)));
    await game.press(Key.H);
    expect(game.shows(HIGH_SCORES_PANEL) && !game.shows("playButton") && game.focusedName === "highScoresDeviceTab", "H opens the high scores over the hidden title");
    expect(game.screenText.includes(String(SCORE)) && game.screenText.includes(`W${WAVE}`) && !game.shows("highScoresName"), `THIS DEVICE lists the run that was just played\n${game.screenText}`);
    await game.press(Key.S, Key.S, Key.S);
    expect(game.focusedName === "highScoresMode", `Down reaches the solo and co-op switch (${game.focusedName})`);
    await game.press(Key.D);
    expect(game.textOf("highScoresMode") === "< CO-OP >" && !game.screenText.includes(String(SCORE)) && game.screenText.includes("no scores yet"), "it shows the co-op scores of this device");
    await game.press(Key.W, Key.W, Key.Enter);
    expect(shownTexts(game.world, "onlineScoreName").join() === ["Zoë", PLAYER_NAME].join() && game.shows("highScoresSoloOnly") && !game.shows("highScoresMode"), "ONLINE lists the players and says that only solo runs count");
    expect(game.shows("highScoresName") && boardsAsked(site).join() === "NORMAL", `opening the tab asks for the title's difficulty once (${boardsAsked(site).join()})`);
    await game.tapOn("highScoresDifficulty", PointerKind.Touch, RIGHT_SIDE);
    expect(game.textOf("highScoresDifficulty") === "< HARD >", "a tap on the right side of the difficulty shows the next, although it is locked");
    await game.tapOn("highScoresDifficulty", PointerKind.Mouse, LEFT_SIDE);
    expect(game.textOf("highScoresDifficulty") === "< NORMAL >", "a click on its left side goes back");
    await game.tapOn("highScoresName");
    await game.press(Key.Escape);
    expect(game.focusedName === "highScoresName", "closing the name dialog returns to the name button");
    await game.tapOn("highScoresDeviceTab", PointerKind.Touch);
    expect(game.focusedName === "highScoresDeviceTab", `the focus stays visible when the tab takes the name button away (${game.focusedName})`);
    await game.press(Key.H);
    expect(!game.shows(HIGH_SCORES_PANEL) && game.shows("playButton"), "H closes the menu");
    await game.press(Key.H, Key.Escape);
    expect(!game.shows(HIGH_SCORES_PANEL) && game.shows("playButton") && game.platform.quitCount === 0 && options.difficulty === titleDifficulty, "Esc closes it too, without quitting, and the title keeps its difficulty");
    game.driver.connectPad();
    await game.pressPad(GamepadButton.Select);
    expect(game.shows(HIGH_SCORES_PANEL), "Select on the pad opens it");
    await game.pressPad(GamepadButton.DPadRight, GamepadButton.South);
    expect(game.shows("highScoresSoloOnly"), "the pad changes the tab");
    await game.pressPad(GamepadButton.East);
    expect(!game.shows(HIGH_SCORES_PANEL) && game.platform.quitCount === 0, "East closes it");
    game.world.stop();
}

async function checkLists(): Promise<void> {
    log("--- what the online list says");
    const site = new ScriptedSite(), game = await startOnlineTerminal(site, SMALLEST_TERMINAL);
    await takePlayerName(game.world);
    await openOnlineTab(game);
    expect(game.textOf("highScoresMessageStatus") === "no scores yet: be the first" && !game.shows("onlineScores") && !game.shows("highScoresMessageUnsent"), "an empty list invites to be the first");
    const names = ["Zoë", PLAYER_NAME.toUpperCase(), "Björn", "Ñandú"];
    site.list = json(pageOf(names.length, rowsFrom(...names)));
    await game.press(Key.Enter);
    expect(shownTexts(game.world, "onlineScoreName").join() === names.join() && highlighted(game).join() === [false, true, false, false].join() && !game.shows("onlineScoreGap"), "the player's row inside the list stands out");
    const others = rowsFrom(..."ABCDEFGHIJ");
    site.list = json(pageOf(PLAYERS, others, row(OWN_PLACE_BELOW, PLAYER_NAME, LOWEST_SCORE, DETAILS)));
    await game.press(Key.Enter);
    const places = shownTexts(game.world, "onlineScorePlace").map(place => place.trim());
    expect(places.length === MOST_SHOWN_ROWS && places.at(-1) === `${OWN_PLACE_BELOW}.` && shownEntities(game.world, "onlineScoreGap").length === 1 && highlighted(game).filter(Boolean).length === 1 && highlighted(game).at(-1) === true,
        `the player's row below the list follows a gap (${places.join(" ")})`);
    site.list = unreachable;
    await game.press(Key.Enter);
    expect(shownEntities(game.world, "onlineScoreName").length === MOST_SHOWN_ROWS && game.textOf("highScoresStatus") === "online scores can't be reached." && !game.shows("highScoresMessage"), "when the site is gone the old list stays, with a line that says so");
    await game.press(Key.S, Key.D);
    await game.step(REST_FRAMES);
    expect(game.textOf("highScoresMessageStatus") === "online scores can't be reached." && !game.shows("onlineScores"), "a list that was never loaded says it in the middle");
    game.world.stop();
}

async function checkUnsentScore(): Promise<void> {
    log("--- a score that could not be sent");
    const site = new ScriptedSite(), game = await startOnlineTerminal(site, SMALLEST_TERMINAL);
    await takePlayerName(game.world);
    site.post = unreachable;
    expect(await game.play(), "a run starts");
    await game.loseWith(SCORE, WAVE);
    expect(game.textOf("gameOverOnline").includes("not sent yet") && !game.shows("nameButton"), `game over says that the score is not sent (${game.textOf("gameOverOnline")})`);
    await game.returnToTitle();
    site.list = unreachable;
    await openOnlineTab(game);
    expect(game.textOf("highScoresMessageStatus") === "online scores can't be reached." && game.textOf("highScoresMessageUnsent") === `not sent yet: ${SCORE}`, "the waiting score stands under the status");
    site.list = json(pageOf(PLAYERS, rowsFrom(..."ABCDEFGHIJ")));
    await game.press(Key.Enter);
    expect(game.textOf("highScoresStatus") === `not sent yet: ${SCORE}` && !game.shows("highScoresMessage"), "and under the list once there is one");
    site.list = unreachable;
    await game.press(Key.Enter);
    const outside = partsOutside(game.world, HIGH_SCORES_PANEL, game.size);
    expect(outside.length === 0 && game.screenText.includes(`online scores can't be reached.   not sent yet: ${SCORE}`), `both lines fit the smallest terminal (${overflowText(outside)})`);
    game.world.stop();
}

async function checkQuickTurning(): Promise<void> {
    log("--- turning quickly through the difficulties");
    const site = new ScriptedSite(), game = await startOnlineTerminal(site, SMALLEST_TERMINAL);
    await openOnlineTab(game);
    await game.press(Key.S);
    const before = boardsAsked(site).length;
    for (const key of [Key.D, Key.D, Key.D, Key.D]) {
        game.driver.tap(key);
        await game.step(1);
    }
    expect(boardsAsked(site).length === before, "nothing is asked while turning");
    await game.step(REST_FRAMES);
    expect(boardsAsked(site).slice(before).join() === "HARD" && game.textOf("highScoresDifficulty") === "< HARD >", `the list that is left standing is asked once (${boardsAsked(site).slice(before).join()})`);
    game.world.stop();
}

async function checkResults(): Promise<void> {
    log("--- game over after a solo run, and the name dialog with a keyboard");
    const site = new ScriptedSite(), game = await startOnlineTerminal(site, SMALLEST_TERMINAL);
    expect(await game.play(), "a run starts");
    await game.loseWith(SCORE, WAVE);
    expect(game.textOf("nameButton") === "ENTER A NAME TO SHARE THIS SCORE" && !game.shows("gameOverOnline") && game.focusedName === "retryButton", `without a name a button asks for one and RETRY keeps the focus\n${game.screenText}`);
    await game.press(Key.W);
    expect(game.focusedName === "nameButton", `Up reaches it (${game.focusedName})`);
    await game.press(Key.Enter);
    expect(isNameMenuOpen(game.world) && game.shows(NAME_PANEL) && !game.shows(GAME_OVER_PANEL), "Enter opens the name dialog over the hidden results");
    await game.press(...KEYS_THAT_ACT_BENEATH, Key.Tab, Key.Up, Key.Down);
    game.driver.connectPad();
    await game.pressPad(GamepadButton.North);
    expect(game.driver.state.phase === SwarmPhase.GameOver && isNameMenuOpen(game.world) && game.platform.quitCount === 0, "no key or pad button reaches the results below");
    await game.press(Key.Escape);
    expect(!isNameMenuOpen(game.world) && game.driver.state.phase === SwarmPhase.GameOver && game.focusedName === "nameButton" && game.platform.quitCount === 0, "Esc only closes the dialog");
    site.post = json(pageOf(PLAYERS, [], row(OWN_PLACE_BELOW, PLAYER_NAME, SCORE, DETAILS)));
    await game.press(Key.Enter);
    await game.type(PLAYER_NAME);
    expect(game.typedName() === PLAYER_NAME, `the keyboard types the name (${game.typedName()})`);
    await game.press(Key.Enter);
    await leaderboardsOf(game.world).settled();
    await game.step();
    expect(game.textOf("gameOverOnline") === `online: ${OWN_PLACE_BELOW}th of ${PLAYERS}` && !game.shows("nameButton") && site.posts.length === 1, `saving it sends the score and shows the place (${game.textOf("gameOverOnline")})`);
    expect(game.focusedName === "retryButton" && game.driver.state.phase === SwarmPhase.GameOver, "RETRY has the focus again and the press that saved did not use it");
    await game.press(Key.Space);
    expect(await game.waitFor(SwarmPhase.Playing) && !game.shows("gameOverOnline"), "Space plays again");
    await game.loseWith(NO_SCORE, WAVE);
    expect(!game.shows("gameOverOnline") && !game.shows("nameButton"), "a run without points shows neither line nor button");
    changeSetting(game.world, LIVES_FIELD, CHANGED_LIVES);
    await game.press(Key.R);
    expect(await game.waitFor(SwarmPhase.Playing) && game.driver.state.customRun, "a custom run starts");
    await game.loseWith(SCORE, WAVE);
    expect(!game.shows("gameOverOnline") && !game.shows("nameButton") && site.posts.length === 1, "it shows neither, too");
    game.world.stop();
}

async function checkPadLetters(): Promise<void> {
    log("--- the name dialog with a pad");
    const site = new ScriptedSite(), game = await startOnlineTerminal(site, SMALLEST_TERMINAL);
    game.driver.connectPad();
    await game.pressPad(GamepadButton.Select, GamepadButton.DPadRight, GamepadButton.South, GamepadButton.DPadDown, GamepadButton.DPadDown);
    expect(game.focusedName === "highScoresName", `the pad reaches the name button (${game.focusedName})`);
    await game.pressPad(GamepadButton.South);
    await game.step();
    expect(isNameMenuOpen(game.world) && game.focusedName === "nameMenuLetter", `South opens the dialog on its first letter (${game.focusedName})`);
    await game.pressPad(GamepadButton.South, GamepadButton.DPadRight, GamepadButton.South);
    expect(game.typedName() === "Ab", `the letters type (${game.typedName()})`);
    await game.pressPad(GamepadButton.East);
    expect(!isNameMenuOpen(game.world) && game.shows(HIGH_SCORES_PANEL) && game.platform.quitCount === 0, "East closes only the dialog");
    const asked = boardsAsked(site).length;
    await game.pressPad(GamepadButton.South);
    await game.step();
    await game.pressPad(GamepadButton.South, ...Array.from({length: LETTER_ROWS}, () => GamepadButton.DPadDown), GamepadButton.South);
    await leaderboardsOf(game.world).settled();
    await game.step();
    expect(leaderboardsOf(game.world).playerName === "A" && game.textOf("highScoresName") === "NAME: A" && game.focusedName === "highScoresName", `SAVE keeps the name (${game.textOf("highScoresName")})`);
    expect(boardsAsked(site).length === asked + 1, `the list is asked again at once (${boardsAsked(site).length - asked} times)`);
    game.world.stop();
}

function expectFits(game: OnlineSwarm, panelName: string, what: string): void {
    const outside = partsOutside(game.world, panelName, game.size);
    expect(shownEntities(game.world, panelName).length === 1 && outside.length === 0, `${what} fits (${overflowText(outside)})`);
}

function expectWholeTexts(game: OnlineSwarm, panelName: string, what: string): void {
    const cut = cutTexts(game.world, panelName);
    expect(cut.length === 0, `${what} shows every text whole (${cut.join("; ")})`);
}

function fillLocalTable(game: OnlineSwarm): void {
    const {difficulties, hud: {highScores: {tableSize}}} = game.world.resources.get(SwarmConfig);
    for (let entry = 0; entry < tableSize; entry++) {
        recordHighScore(game.world, HighScoreMode.Solo, difficulties[game.world.resources.get(SwarmRunOptions).difficulty].name, {score: LARGEST_SCORE - entry, wave: HIGHEST_WAVE, ship: LONGEST_SHIP, bestCombo: BEST_COMBO, date: "2026-12-01"}, tableSize);
    }
}

async function checkFit(game: OnlineSwarm, screen: string): Promise<void> {
    log(`--- the longest texts on ${screen}`);
    fillLocalTable(game);
    expect(await game.play(), "a run starts");
    await game.loseWith(LARGEST_SCORE, HIGHEST_WAVE);
    expect(game.shows("nameButton"), "game over has the name button");
    expectFits(game, GAME_OVER_PANEL, "game over with the name button");
    await game.tapOn("nameButton");
    expectFits(game, NAME_PANEL, "the name dialog with a keyboard");
    await game.press(Key.Escape);
    await game.tapOn("nameButton", PointerKind.Touch);
    expect(shownEntities(game.world, "nameMenuLetter").length > 0, "a finger gets letters");
    expectFits(game, NAME_PANEL, "the name dialog with letters");
    expectWholeTexts(game, NAME_PANEL, "the name dialog with letters");
    await game.press(Key.Escape);
    await takePlayerName(game.world, WIDEST_NAME);
    await game.step();
    expect(game.shows("gameOverOnline"), "with a name game over has the online line");
    expectFits(game, GAME_OVER_PANEL, "game over with the online line");
    await game.returnToTitle();
    await game.press(Key.H);
    expectFits(game, HIGH_SCORES_PANEL, "THIS DEVICE");
    await game.press(Key.D, Key.Enter);
    await leaderboardsOf(game.world).settled();
    await game.step();
    expect(shownEntities(game.world, "onlineScoreName").length === MOST_SHOWN_ROWS && shownEntities(game.world, "onlineScoreGap").length === 1, `ONLINE has ${MOST_SHOWN_ROWS} rows and the gap`);
    expectFits(game, HIGH_SCORES_PANEL, "ONLINE");
    game.world.stop();
}

async function expectUncovered(game: OnlineSwarm, panelName: string, what: string): Promise<void> {
    const problems = problemsBesideCoveredEdges(game.world, panelName, game.size);
    expect(problems === NO_PROBLEMS, `${what} stays clear of the covered edges (${problems})`);
    expectWholeTexts(game, panelName, what);
    const wrong = await wrongButtonsUnderFinger(game.world, panelName, () => game.step(ONE_FRAME));
    expect(wrong.length === 0, `a finger presses the button it is on in ${what} (${wrong.join("; ")})`);
}

async function checkPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the longest texts on ${phone.label}, with covered edges`);
    const site = siteWithWidestList(), game = await startOnlineWindow(site, phone), {world} = game;
    fillLocalTable(game);
    if (phone.hasTouchControls) connectTouchControls(world);
    expect(await game.play(), "a run starts");
    await game.loseWith(LARGEST_SCORE, HIGHEST_WAVE);
    expect(game.shows("nameButton"), "game over has the name button");
    await expectUncovered(game, GAME_OVER_PANEL, "game over with the name button");
    await game.tapOn("nameButton", PointerKind.Touch);
    await game.type(WIDEST_NAME);
    expect(shownEntities(world, "nameMenuLetter").length > 0 && game.typedName() === WIDEST_NAME, "a finger gets letters");
    if (phone.hasTouchControls) holdTouchStick(world);
    await expectUncovered(game, NAME_PANEL, "the name dialog");
    if (phone.hasTouchControls) releaseTouchStick(world);
    await game.press(Key.Escape);
    site.post = unreachable;
    await takePlayerName(world, WIDEST_NAME);
    await game.step();
    expect(game.textOf("gameOverOnline").includes("not sent yet"), "game over says that the score is not sent");
    await expectUncovered(game, GAME_OVER_PANEL, "game over with the online line");
    await game.returnToTitle();
    await game.press(Key.H);
    await expectUncovered(game, HIGH_SCORES_PANEL, "THIS DEVICE");
    await game.tapOn("highScoresOnlineTab", PointerKind.Touch);
    await leaderboardsOf(world).settled();
    site.list = unreachable;
    await game.tapOn("highScoresOnlineTab", PointerKind.Touch);
    await leaderboardsOf(world).settled();
    await game.step();
    expect(shownEntities(world, "onlineScoreName").length === MOST_SHOWN_ROWS && game.textOf("highScoresStatus").includes(`not sent yet: ${LARGEST_SCORE}`), `the list is as full as it gets (${game.textOf("highScoresStatus")})`);
    await expectUncovered(game, HIGH_SCORES_PANEL, "ONLINE");
    await game.tapOn("highScoresDifficulty", PointerKind.Touch, RIGHT_SIDE);
    await game.step(REST_FRAMES);
    expect(game.shows("highScoresMessage"), "a list that was never loaded says so in the middle");
    await expectUncovered(game, HIGH_SCORES_PANEL, "ONLINE without a list");
    world.stop();
}

async function checkPhoneWithoutSite(phone: PhoneScreen): Promise<void> {
    log(`--- the longest game over without online scores on ${phone.label}`);
    const game = await startOnlineWindow(undefined, phone), {world} = game, {augments, shipModels, difficulties} = world.resources.get(SwarmConfig);
    for (const {unlock} of [...shipModels, ...difficulties]) if (unlock.hint !== NO_PROBLEMS) unlock.hint = LONGEST_HINT;
    fillLocalTable(game);
    if (phone.hasTouchControls) connectTouchControls(world);
    expect(await game.play(), "a run starts");
    Object.assign(game.driver.state, {augmentPicks: augments.list.map(() => MANY_PICKS), bestCombo: BEST_COMBO});
    await game.loseWith(LARGEST_SCORE, HIGHEST_WAVE);
    expect(!game.shows("nameButton") && !game.shows("gameOverOnline"), "game over has no online line");
    await expectClearOnPhone({world, panel: GAME_OVER_PANEL, phone, screen: game.size, step: () => game.step(ONE_FRAME)}, "game over without an online line");
    world.stop();
}

async function main(): Promise<void> {
    const siteWithoutScores = new ScriptedSite();
    siteWithoutScores.offer = text("", NOT_FOUND);
    await checkNotOffered(undefined, "without a site");
    await checkNotOffered(siteWithoutScores, "on a site without online scores");
    await checkTabs();
    await checkLists();
    await checkUnsentScore();
    await checkQuickTurning();
    await checkResults();
    await checkPadLetters();
    await checkFit(await startOnlineTerminal(siteWithWidestList(), SMALLEST_TERMINAL), "the smallest terminal");
    for (const window of WINDOWS) await checkFit(await startOnlineWindow(siteWithWidestList(), window), `${window.widthPx}x${window.heightPx} pixels`);
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) await checkPhone(phone);
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) await checkPhoneWithoutSite(phone);
    finishSwarmTest("swarm online screens");
}

void main();
