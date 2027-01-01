import {coopSessionOf, coopSettingsOf, CoopStage, endCoop, JOIN_ADDRESSES_DOCUMENT, MatchRefusal} from "../../../src/engine/coop";
import {isCoopMenuOpen} from "../../../src/engine/coop/menu";
import {MatchSite, NOT_OFFERED, refusal, SEAT, VERSION} from "../../../src/engine/coop/quickPlay/matchTestRig";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {json} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {LocalGameServer, NetworkClient, NetworkClientState} from "../../../src/engine/network";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {saveDataOf} from "../../../src/engine/saveData";
import {formatHudText, UiHost} from "../../../src/engine/ui";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../demo/swarm/generated/resources";
import {expectClearOnPhone} from "../../support/phonePanels";
import {connectTouchControls, PHONE_SCREENS, UPRIGHT_PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen, ScreenWindow} from "../../support/phoneScreens";
import {fitsScreen, overflowText, panelArea, panelShown, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import type {PanelArea} from "../../support/uiPanels";
import {startSwarmServerWorld} from "../../support/swarm/coopWorlds";
import type {SwarmServerWorld} from "../../support/swarm/coopWorlds";
import {startOnlineTerminal, startOnlineWindow} from "../../support/swarm/onlineGame";
import type {OnlineSwarm, SwarmConnection} from "../../support/swarm/onlineGame";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {EASY_DIFFICULTY, FRAME_MS, HARD_DIFFICULTY, LINE_BREAK} from "../../support/swarm/testConstants";

const NO_PROBLEMS = "";
const NETWORK_SEED = 20261229;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const UNANSWERED_CONDITIONS = {...NETWORK_CONDITIONS, oneWayLatencyMs: 3600000};
const TERMINAL = {columns: 80, rows: 24};
const MAX_WAIT_FRAMES = 600;
const NONE = 0;
const LAST = -1;
const TWO_PLAYERS = 2;
const MAX_TABS = 8;
const COPIED = true;
const BLOCKED = false;
const FOLDER = "https://games.example/play/swarm/";
const LONG_FOLDER = "https://a-rather-long-name.trycloudflare.com/swarm/";
const WIDE_CODE = "WWWWWW";
const LONG_LINK_LINES = 3;
const ROW_TOLERANCE = 0.01;
const LARGEST_UI_SCALE = 2;
const RECENT_ADDRESSES: readonly string[] = ["192.168.100.120:17777", "192.168.100.121:17777", "192.168.100.122:17777"];
const LONGEST_REFUSAL = "WWWW ".repeat(24);
const LONGEST_ADDRESS = "192.168.100.200:65535";
const LONGEST_ADDRESSES: readonly string[] = [LONGEST_ADDRESS, "192.168.100.201:65535", "192.168.100.202:65535", "192.168.100.203:65535"];
const LONGEST_PORT = 65535;
const BAD_PORT_ADDRESS = "192.168.100.200:123456";
const LONGEST_DETAIL = "nothing received for 10016 ms, above the 10000 ms timeout";
const MAX_SILENT_FRAMES = 1200;
const SEARCH = {mode: "", version: VERSION};
const SWARM_SEAT = {...SEAT, mode: SEARCH.mode};
const COOP_PANEL = "coopPanel";
const PAUSE_PANEL = "pausePanel";
const ADDRESS_FIELD = "coopAddress";
const QUICK_PLAY = "coopQuickPlay";
const QUICK_NOTE = "coopQuickPlayNote";
const QUICK_HINT = "coopQuickPlayHint";
const JOIN_HINT = "coopJoinHint";
const JOIN_BUTTON = "coopJoinButton";
const HOST_BUTTON = "coopHostButton";
const OK_BUTTON = "coopOkButton";
const BUSY_TEXT = "coopBusyText";
const NOTICE_MESSAGE = "coopNoticeMessage";
const NOTICE_HINT = "coopNoticeHint";
const NOTICE_QUICK_PLAY = "coopNoticeQuickPlay";
const NOTICE_QUICK_HINT = "coopNoticeQuickPlayHint";
const INVITE_LINK = "pauseInviteLink";
const INVITE_NOTE = "pauseInviteNote";
const COPY_BUTTON = "pauseCopyInvite";
const RESTART_BUTTON = "pauseRestart";
const NEW_PARTS = [QUICK_PLAY, QUICK_NOTE, QUICK_HINT];
const HOST_PARTS = [HOST_BUTTON, "coopHostNote", JOIN_HINT];
const PAUSE_PARTS = [INVITE_LINK, INVITE_NOTE, COPY_BUTTON, RESTART_BUTTON];

interface WindowLook {
    readonly label: string;
    readonly size: ScreenWindow;
    readonly uiScale: number;
}

const ORDINARY_UI_SCALE = 1;
const LOOKS: readonly WindowLook[] = [
    {label: "1280x720", size: {widthPx: 1280, heightPx: 720}, uiScale: ORDINARY_UI_SCALE},
    {label: "1920x1080", size: {widthPx: 1920, heightPx: 1080}, uiScale: ORDINARY_UI_SCALE},
    {label: "a phone at 844x390", size: {widthPx: 844, heightPx: 390}, uiScale: ORDINARY_UI_SCALE},
    {label: "a phone at 390x844, two pixels a point", size: {widthPx: 780, heightPx: 1688}, uiScale: ORDINARY_UI_SCALE},
    {label: "1280x720 with the largest text", size: {widthPx: 1280, heightPx: 720}, uiScale: LARGEST_UI_SCALE},
];

interface QuickGame {
    readonly game: OnlineSwarm;
    readonly site: MatchSite;
    readonly server: SwarmServerWorld;
    readonly network: MemoryNetwork;
    readonly sockets: readonly string[];
}

interface QuickStart {
    readonly site?: MatchSite;
    readonly window?: ScreenWindow;
    readonly server?: SwarmServerWorld;
    readonly network?: MemoryNetwork;
    readonly afterStep?: () => void;
}

function siteOf(openedMatchOrNone?: string, folderUrl: string = FOLDER): MatchSite {
    const site = new MatchSite(openedMatchOrNone, folderUrl);
    site.answer = json(SWARM_SEAT);
    return site;
}

function newNetwork(): MemoryNetwork {
    return new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS});
}

async function startQuick({site = siteOf(), window, network = newNetwork(), server: given, afterStep}: QuickStart = {}): Promise<QuickGame> {
    const server = given ?? await startSwarmServerWorld(network), sockets: string[] = [];
    const connection: SwarmConnection = {
        network,
        afterStep: afterStep ?? (() => {
            network.advance(FRAME_MS);
            server.world.step(FRAME_MS);
        }),
        clientTransport: {
            connect: (url, handlers) => {
                sockets.push(url);
                return network.clientTransport.connect(server.url, handlers);
            },
        },
    };
    const game = window === undefined ? await startOnlineTerminal(site, TERMINAL, connection) : await startOnlineWindow(site, window, connection);
    return {game, site, server, network, sockets};
}

function stop({game, server}: QuickGame): void {
    game.world.stop();
    server.world.stop();
}

function shownOf(game: OnlineSwarm, names: readonly string[]): string {
    return names.filter(name => game.shows(name)).join();
}

function oneLine(text: string): string {
    return text.replaceAll(LINE_BREAK, " ");
}

function lastSearch(site: MatchSite): string {
    return JSON.stringify(site.posts.at(LAST));
}

function searches(site: MatchSite): boolean {
    return JSON.stringify(site.posts.map(([, body]) => body)) === JSON.stringify([SEARCH]);
}

async function until(game: OnlineSwarm, done: () => boolean, maxFrames: number = MAX_WAIT_FRAMES): Promise<boolean> {
    for (let frame = 0; frame < maxFrames && !done(); frame++) await game.step(1);
    return done();
}

async function openCoop(game: OnlineSwarm): Promise<void> {
    await game.press(Key.C);
    await game.step();
    expect(isCoopMenuOpen(game.world) && panelShown(game.world, COOP_PANEL), "C opens the co-op menu");
}

async function playMatch({game}: QuickGame): Promise<boolean> {
    const playing = await until(game, () => game.driver.state.phase === SwarmPhase.Playing && coopSessionOf(game.world).stage === CoopStage.Connected);
    await game.step();
    return playing && !isCoopMenuOpen(game.world);
}

async function tabTo(game: OnlineSwarm, name: string): Promise<boolean> {
    for (let tab = 0; tab < MAX_TABS && game.focusedName !== name; tab++) await game.press(Key.Tab);
    return game.focusedName === name;
}

async function choosePause(game: OnlineSwarm, name: string): Promise<boolean> {
    for (let step = 0; step < MAX_TABS && game.focusedName !== name; step++) await game.press(Key.Down);
    const reached = game.focusedName === name;
    if (reached) await game.press(Key.Enter);
    return reached;
}

async function onTitle(game: OnlineSwarm): Promise<boolean> {
    const back = await game.waitFor(SwarmPhase.Title);
    await game.step();
    return back;
}

function takeClipboard(world: DebugWorld, answer: () => Promise<boolean>): readonly string[] {
    const written: string[] = [];
    world.resources.insert(new UiHost({
        clipboard: {
            nativeEvents: false,
            setCopyText: () => undefined,
            writeText: text => {
                written.push(text);
                return answer();
            },
        },
    }));
    return written;
}

async function checkNotOffered(): Promise<void> {
    log("--- a site without matches leaves the co-op menu as it was");
    const site = siteOf();
    site.offer = NOT_OFFERED;
    const quick = await startQuick({site}), {game} = quick;
    await openCoop(game);
    expect(shownOf(game, [...NEW_PARTS, ...HOST_PARTS]) === HOST_PARTS.join() && game.focusedName === ADDRESS_FIELD, `only the known parts are shown, with the address focused (${shownOf(game, [...NEW_PARTS, ...HOST_PARTS])})`);
    game.driver.connectPad();
    await game.pressPad(GamepadButton.LeftTrigger);
    expect(site.posts.length === NONE && coopSessionOf(game.world).stage === CoopStage.Idle, "LT does nothing");
    stop(quick);
}

async function checkOffered(): Promise<void> {
    log("--- a site with matches puts QUICK PLAY first, in place of HOST");
    const quick = await startQuick(), {game, site} = quick;
    await openCoop(game);
    expect(game.textOf(QUICK_PLAY) === "QUICK PLAY" && game.textOf(QUICK_NOTE) === "join players online, or start a new match", `the button stands in the menu, with one line about it (${game.textOf(QUICK_NOTE)})`);
    expect(panelArea(game.world, QUICK_PLAY).y < panelArea(game.world, ADDRESS_FIELD).y, "it comes before the address");
    expect(shownOf(game, HOST_PARTS) === "", `a page that can't host has no HOST button, note or hint (${shownOf(game, HOST_PARTS)})`);
    expect(game.focusedName === QUICK_PLAY && site.posts.length === NONE, "it has the focus, and nothing is searched yet");
    game.driver.connectPad();
    await game.pressPad(GamepadButton.LeftBumper);
    expect(game.textOf(QUICK_NOTE) === "LT joins players online, or starts a new match" && game.textOf(QUICK_HINT).startsWith("SOUTH select"), `a pad reads its own buttons (${game.textOf(QUICK_NOTE)}; ${oneLine(game.textOf(QUICK_HINT))})`);
    await game.press(Key.Escape);
    expect(!isCoopMenuOpen(game.world) && game.driver.state.phase === SwarmPhase.Title && game.platform.quitCount === NONE, "Esc goes back to the title");
    stop(quick);
}

const WAYS_TO_SEARCH: readonly (readonly [label: string, press: (game: OnlineSwarm) => Promise<void>])[] = [
    ["Enter", game => game.press(Key.Enter)],
    ["LT", async game => {
        game.driver.connectPad();
        await game.pressPad(GamepadButton.LeftTrigger);
    }],
    ["a finger", game => game.tapOn(QUICK_PLAY, PointerKind.Touch)],
];

async function checkSearch(label: string, press: (game: OnlineSwarm) => Promise<void>): Promise<void> {
    log(`--- QUICK PLAY with ${label} finds a match and plays it`);
    const quick = await startQuick(), {game, site, sockets} = quick;
    await openCoop(game);
    const release = site.hold();
    await press(game);
    await game.step();
    expect(searches(site), `the site is asked once, for Swarm's one mode (${JSON.stringify(site.posts)})`);
    expect(game.textOf("coopBusyText") === coopSettingsOf(game.world).match.finding && game.focusedName === "coopCancelButton", "the menu says that it looks for a match, and can cancel");
    release(json(SWARM_SEAT));
    expect(await playMatch(quick) && sockets.length === 1 && sockets[NONE].endsWith(`/matches/${SEAT.code}/play?seat=${SEAT.seat}`), `it joins through the site (${sockets.join()})`);
    expect(game.screenText.includes("WAVE") && !game.screenText.includes("hosting") && !game.screenText.includes("games.example"), "the HUD shows no address");
    stop(quick);
}

async function checkInvite(): Promise<void> {
    log("--- an invite link opens its match");
    const quick = await startQuick({site: siteOf(SEAT.code.toLowerCase())}), {game, site} = quick;
    expect(await playMatch(quick) && site.posts.length === 1 && site.posts[NONE][NONE].endsWith(`/matches/${SEAT.code}`), `the page joins ${SEAT.code} by itself`);
    stop(quick);
}

async function checkDifficulty(): Promise<void> {
    log("--- the first player's difficulty holds for those who come later");
    const network = newNetwork(), server = await startSwarmServerWorld(network), others: OnlineSwarm[] = [];
    const first = await startQuick({
        network, server, afterStep: () => {
            network.advance(FRAME_MS);
            server.world.step(FRAME_MS);
            for (const {world} of others) world.step(FRAME_MS);
        },
    });
    const later = await startQuick({network, server, afterStep: () => undefined});
    const state = server.world.resources.get(SwarmState);
    others.push(later.game);
    const search = async ({game}: QuickGame, difficulty: number): Promise<void> => {
        await openCoop(game);
        game.world.resources.get(SwarmRunOptions).difficulty = difficulty;
        await game.press(Key.Enter);
    };
    await search(first, EASY_DIFFICULTY);
    expect(await playMatch(first) && state.difficulty === EASY_DIFFICULTY, `the match starts at the first player's difficulty (${state.difficulty})`);
    await search(later, HARD_DIFFICULTY);
    const joined = await until(first.game, () => server.server.connectionCount === TWO_PLAYERS && later.game.driver.state.phase === SwarmPhase.Playing);
    await first.game.step();
    expect(joined && state.difficulty === EASY_DIFFICULTY && later.game.driver.state.difficulty === EASY_DIFFICULTY, `a later player who chose another one plays the same (${state.difficulty}, ${server.server.connectionCount} players)`);
    later.game.world.stop();
    stop(first);
}

async function checkRefusals(): Promise<void> {
    log("--- a refusal says why, and offers QUICK PLAY where that helps");
    const site = siteOf(SEAT.code);
    site.answer = refusal(MatchRefusal.Full);
    const quick = await startQuick({site}), {game} = quick, {match, joinFailedHeading} = coopSettingsOf(game.world);
    await until(game, () => game.shows(NOTICE_MESSAGE));
    await game.step();
    expect(game.textOf("coopNoticeHeading") === joinFailedHeading && game.textOf(NOTICE_MESSAGE) === match.full, `a full match says so (${game.textOf(NOTICE_MESSAGE)})`);
    expect(game.textOf(NOTICE_QUICK_PLAY) === "QUICK PLAY" && game.focusedName === "coopOkButton" && !game.shows(NOTICE_HINT) && game.shows(NOTICE_QUICK_HINT), "QUICK PLAY stands next to OK, which has the focus, and the hint names both");
    await game.press(Key.Right);
    expect(game.focusedName === NOTICE_QUICK_PLAY, "Right reaches it");
    site.answer = refusal(MatchRefusal.Busy);
    await game.press(Key.Enter);
    expect(JSON.stringify(site.posts.at(LAST)?.[1]) === JSON.stringify(SEARCH), `it looks for another match (${lastSearch(site)})`);
    await game.step();
    expect(oneLine(game.textOf(NOTICE_MESSAGE)) === match.busy && !game.shows(NOTICE_QUICK_PLAY) && game.shows(NOTICE_HINT) && !game.shows(NOTICE_QUICK_HINT), `when every match is taken there is OK alone (${oneLine(game.textOf(NOTICE_MESSAGE))})`);
    await game.press(Key.Enter);
    expect(!isCoopMenuOpen(game.world) && game.driver.state.phase === SwarmPhase.Title, "OK leads to the title");
    stop(quick);
}

async function checkMatchEnds(): Promise<void> {
    log("--- a match that ends leads to the title, with QUICK PLAY for the next one");
    const quick = await startQuick(), {game, site, server} = quick;
    await openCoop(game);
    await game.press(Key.Enter);
    expect(await playMatch(quick), "a match runs");
    server.server.close();
    expect(await until(game, () => game.shows(NOTICE_MESSAGE)) && await onTitle(game), "the player is on the title again, with a notice");
    expect(game.textOf(NOTICE_MESSAGE) === coopSettingsOf(game.world).match.endedInPlay && game.shows(NOTICE_QUICK_PLAY), `it says that the match ended (${game.textOf(NOTICE_MESSAGE)})`);
    const before = site.posts.length;
    await game.tapOn(NOTICE_QUICK_PLAY, PointerKind.Touch);
    expect(site.posts.length === before + 1, `a tap on QUICK PLAY searches again (${lastSearch(site)})`);
    stop(quick);
}

async function checkPauseInvite(): Promise<void> {
    log("--- the pause menu of a match has its invite link, copied or shown");
    const quick = await startQuick(), {game} = quick, {world} = game, {coop: {invite}, menu} = world.resources.get(SwarmConfig), link = `${FOLDER}?match=${SEAT.code}`;
    let answer: (written: boolean) => void = () => undefined;
    const written = takeClipboard(world, () => new Promise(done => {
        answer = done;
    }));
    await openCoop(game);
    await game.press(Key.Enter);
    expect(await playMatch(quick), "a match runs");
    await game.press(Key.Escape);
    await game.step();
    expect(game.textOf(INVITE_LINK).replaceAll(LINE_BREAK, "") === link && game.textOf(INVITE_NOTE) === invite.note, `the link stands in the menu (${game.textOf(INVITE_LINK).replaceAll(LINE_BREAK, " / ")})`);
    expect(game.textOf("pauseNote") === menu.coopPauseNote && !world.resources.get(SwarmState).paused, "below the line that the game keeps running");
    expect(game.textOf(COPY_BUTTON) === invite.copyButton && !game.shows(RESTART_BUTTON) && game.focusedName === "pauseResume", "COPY INVITE LINK stands where RESTART RUN was, and RESUME has the focus");
    expect(await choosePause(game, COPY_BUTTON), "Down reaches it");
    expect(written.join() === link && game.textOf(COPY_BUTTON) === invite.copyButton, `it writes the whole link (${written.join()}), and says nothing before the page answers`);
    answer(COPIED);
    await game.step();
    expect(game.textOf(COPY_BUTTON) === invite.copiedButton && game.textOf(INVITE_NOTE) === invite.note, `then the button reads ${game.textOf(COPY_BUTTON)}`);
    await game.press(Key.Enter);
    answer(BLOCKED);
    await game.step();
    expect(game.textOf(COPY_BUTTON) === invite.copyButton && game.textOf(INVITE_NOTE) === invite.refusedNote, `a page that may not copy asks for it by hand (${game.textOf(INVITE_NOTE)})`);
    await game.press(Key.Escape, Key.Escape);
    await game.step();
    expect(game.textOf(INVITE_NOTE) === invite.note && game.textOf(COPY_BUTTON) === invite.copyButton, "opened again, the menu starts afresh");
    expect(await choosePause(game, "pauseQuitToTitle") && await onTitle(game) && world.resources.get(NetworkClient).state === NetworkClientState.Disconnected && !isCoopMenuOpen(world), "QUIT TO TITLE leaves the match without a notice");
    stop(quick);
}

async function checkOtherPauses(): Promise<void> {
    log("--- the pause menu of a solo run and of a game joined by address stays as it was");
    const quick = await startQuick(), {game, server} = quick;
    expect(await game.play(), "a solo run starts");
    await game.press(Key.Escape);
    await game.step();
    expect(shownOf(game, PAUSE_PARTS) === RESTART_BUTTON, `a solo pause has RESTART RUN and no invite (${shownOf(game, PAUSE_PARTS)})`);
    expect(await choosePause(game, "pauseQuitToTitle") && await onTitle(game), "back on the title");
    game.world.resources.get(NetworkClient).connect(server.url);
    expect(await game.waitFor(SwarmPhase.Playing), "a player joins by address");
    await game.step();
    await game.press(Key.Escape);
    await game.step();
    expect(shownOf(game, PAUSE_PARTS) === RESTART_BUTTON, `there is no invite there either (${shownOf(game, PAUSE_PARTS)})`);
    stop(quick);
}

function rowsText({y, height}: PanelArea): string {
    return `rows ${y.toFixed(1)} to ${(y + height).toFixed(1)}`;
}

function expectFits(game: OnlineSwarm, panel: string, what: string): void {
    const problems = problemsBesideCoveredEdges(game.world, panel, game.size), outside = partsOutside(game.world, panel, game.size), area = panelArea(game.world, panel), {columns, rows} = game.size;
    expect(panelShown(game.world, panel) && outside.length === NONE && problems === NO_PROBLEMS && fitsScreen(area, columns, rows), `${what} fits ${columns.toFixed(1)}x${rows.toFixed(1)} (${rowsText(area)}; ${overflowText(outside)}; ${problems})`);
}

async function checkFit(label: string, look: WindowLook | undefined): Promise<void> {
    log(`--- everything fits ${label}`);
    const quick = await startQuick({site: siteOf(undefined, LONG_FOLDER), window: look?.size}), {game, site} = quick, {world} = game, config = world.resources.get(SwarmConfig);
    saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: "", recent: RECENT_ADDRESSES});
    if (look !== undefined) config.uiScale = look.uiScale;
    await game.step();
    await openCoop(game);
    expect(await tabTo(game, ADDRESS_FIELD), "Tab reaches the address");
    await game.type("gamebox:abc");
    await game.press(Key.Enter);
    expect(game.shows("coopProblem") && game.shows("coopRecent"), "a wrong address has its line too, below the recent ones");
    expectFits(game, COOP_PANEL, "the menu with keys");
    if (look === undefined) expect([" QUICK PLAY ", game.textOf(QUICK_NOTE), " JOIN ", " BACK ", game.textOf(QUICK_HINT)].every(words => game.screenText.includes(words)), "the terminal cuts nothing off");
    game.driver.connectPad();
    await game.pressPad(GamepadButton.LeftBumper);
    expectFits(game, COOP_PANEL, "the menu with a pad");
    site.answer = refusal(MatchRefusal.Ended);
    coopSettingsOf(world).match.ended = LONGEST_REFUSAL;
    await game.pressPad(GamepadButton.LeftTrigger);
    await game.step();
    expect(game.shows(NOTICE_QUICK_PLAY), "a notice offers QUICK PLAY");
    expectFits(game, COOP_PANEL, "the notice");
    site.answer = json({...SWARM_SEAT, code: WIDE_CODE});
    await game.pressPad(GamepadButton.DPadRight, GamepadButton.South);
    expect(await playMatch(quick), "a match runs");
    takeClipboard(world, () => Promise.resolve(BLOCKED));
    await game.press(Key.Escape);
    await game.step();
    expect(await choosePause(game, COPY_BUTTON) && game.textOf(INVITE_NOTE) === config.coop.invite.refusedNote, "the pause menu is as full as it gets");
    await game.step();
    expectFits(game, PAUSE_PANEL, "the pause menu");
    const link = panelArea(world, INVITE_LINK), note = panelArea(world, INVITE_NOTE), resume = panelArea(world, "pauseResume"), lines = Math.round(link.height / note.height);
    expect(note.y + note.height <= link.y + ROW_TOLERANCE && link.y + link.height < resume.y && lines >= LONG_LINK_LINES, `the link's ${lines} lines stand between its note and RESUME (link ${rowsText(link)}, RESUME ${rowsText(resume)})`);
    if (look === undefined) expect([`?match=${WIDE_CODE}`, "QUIT TO TITLE", "QUIT GAME", config.coop.invite.refusedNote].every(words => game.screenText.includes(words)), "the terminal shows the code on one line, and the menu down to its last button");
    stop(quick);
}

type ClearCheck = (panel: string, what: string) => Promise<void>;

function clearOn(phone: PhoneScreen, game: OnlineSwarm): ClearCheck {
    if (phone.hasTouchControls) connectTouchControls(game.world);
    return (panel, what) => expectClearOnPhone({world: game.world, panel, phone, screen: game.size, step: () => game.step(1)}, what);
}

async function openCoopOnPhone(game: OnlineSwarm): Promise<void> {
    saveDataOf(game.world).save(JOIN_ADDRESSES_DOCUMENT, {last: BAD_PORT_ADDRESS, recent: LONGEST_ADDRESSES});
    await openCoop(game);
    await game.tapOn(JOIN_BUTTON, PointerKind.Touch);
    expect(game.shows("coopProblem") && game.shows("coopRecent"), "a finger on JOIN with a bad port shows what is wrong, below the recent addresses");
}

async function checkMatchOnPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the panels of a match stay clear of the covered edges of ${phone.label}`);
    const quick = await startQuick({site: siteOf(undefined, LONG_FOLDER), window: phone}), {game, site, network, server} = quick, {world} = game, {invite} = world.resources.get(SwarmConfig).coop, {match} = coopSettingsOf(world);
    const expectClear = clearOn(phone, game);
    await openCoopOnPhone(game);
    await expectClear(COOP_PANEL, "the menu with QUICK PLAY");
    for (const reason of Object.values(MatchRefusal)) {
        const release = site.hold();
        await game.tapOn(QUICK_PLAY, PointerKind.Touch);
        expect(game.textOf(BUSY_TEXT) === match.finding, "QUICK PLAY looks for a match");
        if (reason === MatchRefusal.Outdated) await expectClear(COOP_PANEL, "the search for a match");
        release(refusal(reason));
        await game.step();
        expect(oneLine(game.textOf(NOTICE_MESSAGE)) === match[reason], `the answer is a notice (${oneLine(game.textOf(NOTICE_MESSAGE))})`);
        await expectClear(COOP_PANEL, `the notice "${reason}"`);
        await game.tapOn(OK_BUTTON, PointerKind.Touch);
        await openCoop(game);
    }
    site.answer = json({...SWARM_SEAT, code: WIDE_CODE});
    await game.tapOn(QUICK_PLAY, PointerKind.Touch);
    expect(await playMatch(quick), "a match runs");
    let mayCopy = COPIED;
    takeClipboard(world, () => Promise.resolve(mayCopy));
    await game.press(Key.Escape);
    await expectClear(PAUSE_PANEL, "the pause menu with the link");
    await game.tapOn(COPY_BUTTON, PointerKind.Touch);
    expect(game.textOf(COPY_BUTTON) === invite.copiedButton, "a finger copies the link");
    await expectClear(PAUSE_PANEL, "the pause menu with the copied link");
    mayCopy = BLOCKED;
    await game.tapOn(COPY_BUTTON, PointerKind.Touch);
    expect(game.textOf(INVITE_NOTE) === invite.refusedNote, "a page that may not copy says so");
    await expectClear(PAUSE_PANEL, "the pause menu with a link that can't be copied");
    network.disconnectSilently();
    expect(await until(game, () => game.shows(NOTICE_MESSAGE), MAX_SILENT_FRAMES) && await onTitle(game) && game.textOf(NOTICE_MESSAGE) === match.connectionLost, `a lost connection leads to the title (${game.textOf(NOTICE_MESSAGE)})`);
    await game.tapOn(NOTICE_MESSAGE, PointerKind.Touch);
    await expectClear(COOP_PANEL, "the notice of a lost match");
    await game.tapOn(NOTICE_QUICK_PLAY, PointerKind.Touch);
    expect(await playMatch(quick), "the next match runs");
    server.server.close();
    expect(await until(game, () => game.shows(NOTICE_MESSAGE)) && await onTitle(game) && game.textOf(NOTICE_MESSAGE) === match.endedInPlay, "so does a match that ends");
    await game.tapOn(NOTICE_MESSAGE, PointerKind.Touch);
    await expectClear(COOP_PANEL, "the notice of an ended match");
    stop(quick);
}

async function checkAddressOnPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the panels of a game joined by address stay clear of the covered edges of ${phone.label}`);
    const site = siteOf();
    site.offer = NOT_OFFERED;
    const quick = await startQuick({site, window: phone}), {game, network, server} = quick, {world} = game, settings = coopSettingsOf(world), expectClear = clearOn(phone, game);
    await openCoopOnPhone(game);
    expect(shownOf(game, NEW_PARTS) === "", "a site without matches has no QUICK PLAY");
    await expectClear(COOP_PANEL, "the menu for an address");
    await game.press(Key.Escape);
    saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: LONGEST_ADDRESS, recent: LONGEST_ADDRESSES});
    await openCoop(game);
    network.conditions = UNANSWERED_CONDITIONS;
    await game.tapOn(JOIN_BUTTON, PointerKind.Touch);
    expect(oneLine(game.textOf(BUSY_TEXT)) === formatHudText(settings.connecting, {address: LONGEST_ADDRESS}), `the menu names the address it connects to (${game.textOf(BUSY_TEXT)})`);
    await expectClear(COOP_PANEL, "the connection to an address");
    expect(await until(game, () => game.shows(NOTICE_MESSAGE), MAX_SILENT_FRAMES), "an address without an answer has a notice");
    network.disconnectSilently();
    network.conditions = NETWORK_CONDITIONS;
    await game.tapOn(NOTICE_MESSAGE, PointerKind.Touch);
    const values = {address: LONGEST_ADDRESS, port: LONGEST_PORT, detail: LONGEST_DETAIL};
    const {joinFailedHeading, hostFailedHeading, disconnectedHeading} = settings, notices: readonly (readonly [heading: string, message: string])[] = [
        [joinFailedHeading, settings.refused], [joinFailedHeading, settings.timedOut], [joinFailedHeading, settings.closedByHost], [joinFailedHeading, settings.versionMismatch], [joinFailedHeading, settings.failed],
        [disconnectedHeading, settings.hostEnded], [disconnectedHeading, settings.connectionLost], [hostFailedHeading, settings.noLocalServer],
    ];
    for (const [heading, template] of notices) {
        const message = formatHudText(template, values);
        endCoop(world, {heading, message});
        await game.step();
        expect(oneLine(game.textOf(NOTICE_MESSAGE)) === message, `there is a notice "${message}"`);
        await expectClear(COOP_PANEL, `the notice "${heading}: ${message}"`);
    }
    await game.tapOn(OK_BUTTON, PointerKind.Touch);
    world.resources.insert(new LocalGameServer({unavailableReason: undefined, launch: () => new Promise(() => undefined), lanAddresses: () => LONGEST_ADDRESSES}, LONGEST_PORT));
    await openCoopOnPhone(game);
    await expectClear(COOP_PANEL, "the menu that can host");
    await game.tapOn(HOST_BUTTON, PointerKind.Touch);
    expect(game.textOf(BUSY_TEXT) === formatHudText(settings.startingServer, values), `a server starts (${game.textOf(BUSY_TEXT)})`);
    await expectClear(COOP_PANEL, "the start of a server");
    await game.press(Key.Escape, Key.Escape);
    world.resources.get(NetworkClient).connect(server.url);
    expect(await game.waitFor(SwarmPhase.Playing), "a player joins by address");
    await game.step();
    await game.press(Key.Escape);
    await expectClear(PAUSE_PANEL, "the pause menu without a link");
    stop(quick);
}

async function main(): Promise<void> {
    await checkNotOffered();
    await checkOffered();
    for (const [label, press] of WAYS_TO_SEARCH) await checkSearch(label, press);
    await checkInvite();
    await checkDifficulty();
    await checkRefusals();
    await checkMatchEnds();
    await checkPauseInvite();
    await checkOtherPauses();
    await checkFit("the smallest terminal", undefined);
    for (const look of LOOKS) await checkFit(look.label, look);
    for (const phone of PHONE_SCREENS) await checkFit(phone.label, {label: phone.label, size: phone, uiScale: ORDINARY_UI_SCALE});
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) {
        await checkMatchOnPhone(phone);
        await checkAddressOnPhone(phone);
    }
    finishSwarmTest("swarm quick play integration test");
}

void main();
