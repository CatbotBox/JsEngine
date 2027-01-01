import {coopSessionOf, coopSettingsOf, CoopStage, endCoop, JOIN_ADDRESSES_DOCUMENT, MatchRefusal} from "../../../src/engine/coop";
import {CoopMenuAction, CoopMenuButton, isCoopMenuOpen} from "../../../src/engine/coop/menu";
import {MatchSite, NOT_OFFERED, refusal, SEAT, VERSION} from "../../../src/engine/coop/quickPlay/matchTestRig";
import type {DebugWorld} from "../../../src/engine/core";
import {GamepadButton, Key, PointerKind} from "../../../src/engine/input";
import {json} from "../../../src/engine/leaderboards/leaderboardTestRig";
import {LocalGameServer, NetworkClient, NetworkClientState, NetworkServer} from "../../../src/engine/network";
import type {NetworkTransportHandlers} from "../../../src/engine/network";
import {saveDataOf} from "../../../src/engine/saveData";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {formatHudText, UiFocus, UiHost, UiText} from "../../../src/engine/ui";
import {ServerMode, TanksMode, TanksRun, TanksRunOptions, TanksState} from "../../../demo/tanks/generated/resources";
import {HostedMode} from "../../../demo/tanks/scripts/online/teamRequests";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {shownEntities, shownTexts} from "../../support/onlineScores";
import {TANKS_HINTS} from "../../support/tanks/controlHints";
import {centerOf, pressPointer, releasePointer} from "../../support/uiPointer";
import {MAX_WAIT_FRAMES, startTanks, TERMINAL_LAYOUT} from "../../support/tanks/onlineTanks";
import type {TanksGame, TanksStart} from "../../support/tanks/onlineTanks";
import {startTanksServer} from "../../support/tanks/tanksServer";
import type {TanksServer} from "../../support/tanks/tanksServer";
import {expectClearOnPhone} from "../../support/phonePanels";
import {PHONE_SCREENS, UPRIGHT_PHONE_SCREENS} from "../../support/phoneScreens";
import type {PhoneScreen, ScreenWindow} from "../../support/phoneScreens";
import {fitsScreen, overflowText, panelArea, panelShown, partsOutside, problemsBesideCoveredEdges} from "../../support/uiPanels";
import type {ScreenUnits} from "../../support/uiPanels";

const NO_PROBLEMS = "";
const NETWORK_SEED = 20261229;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const UNANSWERED_CONDITIONS = {...NETWORK_CONDITIONS, oneWayLatencyMs: 3600000};
const FRAME_MS = 1000 / 60;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const COPIED = true;
const BLOCKED = false;
const FOLDER = "https://games.example/play/tanks/";
const LONG_FOLDER = "https://a-rather-long-name.trycloudflare.com/tanks/";
const WIDE_CODE = "WWWWWW";
const LONG_LINK_LINES = 3;
const LINE_BREAK = "\n";
const ADDRESS_FIELD = "coopAddress";
const COOP_PANEL = "coopPanel";
const PAUSE_PANEL = "pausePanel";
const QUICK_COOP = "coopQuickCoopButton";
const QUICK_VERSUS = "coopQuickVersusButton";
const QUICK_NOTE = "coopQuickPlayNote";
const JOIN_BUTTON = "coopJoinButton";
const HOST_BUTTON = "coopHostCoopButton";
const OK_BUTTON = "coopOkButton";
const BUSY_TEXT = "coopBusyText";
const NOTICE_MESSAGE = "coopNoticeMessage";
const NOTICE_QUICK_PLAY = "coopNoticeQuickPlay";
const INVITE_LINK = "pauseInviteLink";
const INVITE_NOTE = "pauseInviteNote";
const COPY_BUTTON = "pauseCopyInvite";
const RESTART_BUTTON = "pauseRestartStage";
const NEW_PARTS = ["coopQuickCoopButton", "coopQuickVersusButton", "coopQuickPlayNote", "coopQuickPlayHint"];
const HOST_PARTS = [HOST_BUTTON, "coopHostVersusButton", "coopHostNote", "coopJoinHint"];
const PLATES: readonly string[] = ["plate", "focusPlate"];
const PLATE_RIM: ScreenUnits = {columns: 1, rows: 1};
const NO_RIM: ScreenUnits = {columns: 0, rows: 0};
const LONGEST_REFUSAL = "WWWW ".repeat(TWO * TWO * TWO);
const LONGEST_ADDRESS = "192.168.100.200:65535";
const LONGEST_ADDRESSES: readonly string[] = [LONGEST_ADDRESS, "192.168.100.201:65535", "192.168.100.202:65535", "192.168.100.203:65535"];
const LONGEST_PORT = 65535;
const BAD_PORT_ADDRESS = "192.168.100.200:123456";
const LONGEST_DETAIL = "nothing received for 10016 ms, above the 10000 ms timeout";
const MAX_SILENT_FRAMES = 1200;

const WINDOWS: readonly (readonly [label: string, size: ScreenWindow])[] = [
    ["1280x720", {widthPx: 1280, heightPx: 720}], ["1920x1080", {widthPx: 1920, heightPx: 1080}],
    ["a phone at 844x390", {widthPx: 1688, heightPx: 780}], ["a phone at 390x844", {widthPx: 780, heightPx: 1688}],
];

recordConsole();

interface QuickStart extends TanksStart {
    readonly site?: MatchSite;
    readonly serverMode?: ServerMode;
}

interface QuickGame {
    readonly game: TanksGame;
    readonly site: MatchSite;
    readonly server: TanksServer;
    readonly network: MemoryNetwork;
    readonly sockets: readonly string[];
}

function offeringSite(openedMatchOrNone?: string, folderUrl: string = FOLDER): MatchSite {
    return new MatchSite(openedMatchOrNone, folderUrl);
}

function seatFor(mode: string, code: string = SEAT.code): ReturnType<typeof json> {
    return json({...SEAT, mode, code});
}

async function startQuick({site = offeringSite(), serverMode = ServerMode.Coop, ...start}: QuickStart = {}): Promise<QuickGame> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), server = await startTanksServer(network, serverMode), sockets: string[] = [];
    const afterStep = (): void => {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
    };
    const game = await startTanks({
        ...start, site, network, afterStep, clientTransport: {
            connect: (url, handlers) => {
                sockets.push(url);
                return network.clientTransport.connect(server.url, handlers);
            },
        },
    });
    return {game, site, server, network, sockets};
}

function stop({game, server}: QuickGame): void {
    game.world.stop();
    server.world.stop();
}

function shown(world: DebugWorld, name: string): string | undefined {
    return shownTexts(world, name).at(NONE)?.trim();
}

function shownOf(world: DebugWorld, names: readonly string[]): readonly string[] {
    return names.filter(name => shownEntities(world, name).length > NONE);
}

function focusedName(world: DebugWorld): string | undefined {
    return world.entityManager.nameOf(world.resources.getOrCreate(UiFocus).focused);
}

function focusedCoopAction(world: DebugWorld): CoopMenuAction | undefined {
    return world.entityManager.getComponent<CoopMenuButton>(world.resources.getOrCreate(UiFocus).focused, CoopMenuButton)?.action;
}

function serverState({server}: QuickGame): TanksState {
    return server.world.resources.get(TanksState);
}

async function openCoop(game: TanksGame): Promise<void> {
    await game.choose(TanksMenuAction.Coop);
    expect(isCoopMenuOpen(game.world) && panelShown(game.world, COOP_PANEL), "CO-OP opens the co-op menu");
}

async function tapPad(game: TanksGame, ...buttons: readonly GamepadButton[]): Promise<void> {
    for (const button of buttons) {
        game.driver.tapPad(button);
        await game.settle();
    }
}

async function tapOn(game: TanksGame, name: string): Promise<void> {
    const point = centerOf(game.world, shownEntities(game.world, name)[NONE]);
    pressPointer(game.world, point, PointerKind.Touch);
    releasePointer(game.world, point, PointerKind.Touch);
    await game.settle();
}

async function tabTo(game: TanksGame, name: string): Promise<boolean> {
    for (let step = 0; step < Object.keys(CoopMenuAction).length && focusedName(game.world) !== name; step++) await game.press(Key.Tab);
    return focusedName(game.world) === name;
}

async function playMatch(quick: QuickGame): Promise<boolean> {
    const playing = await quick.game.playing();
    await quick.game.settle();
    return playing && coopSessionOf(quick.game.world).stage === CoopStage.Connected && !isCoopMenuOpen(quick.game.world);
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
    const site = offeringSite();
    site.offer = NOT_OFFERED;
    const quick = await startQuick({site}), {game} = quick, {world} = game;
    await openCoop(game);
    expect(shownOf(world, NEW_PARTS).length === NONE && shownOf(world, HOST_PARTS).length === HOST_PARTS.length, `only the known parts are shown (${shownOf(world, [...NEW_PARTS, ...HOST_PARTS]).join(", ")})`);
    game.driver.connectPad();
    await tapPad(game, GamepadButton.LeftTrigger, GamepadButton.RightTrigger);
    expect(site.posts.length === NONE && coopSessionOf(world).stage === CoopStage.Idle, "the triggers of a pad do nothing");
    stop(quick);
}

async function checkOffered(): Promise<void> {
    log("--- a site with matches puts QUICK CO-OP and QUICK VERSUS first, in place of HOST");
    const quick = await startQuick(), {game, site} = quick, {world, driver} = game;
    await openCoop(game);
    expect(shown(world, QUICK_COOP) === "QUICK CO-OP" && shown(world, QUICK_VERSUS) === "QUICK VERSUS", "two buttons stand in the menu");
    expect(shown(world, QUICK_NOTE) === "QUICK CO-OP or VERSUS finds you a match online", `one line says what they do (${shown(world, QUICK_NOTE)})`);
    expect(panelArea(world, QUICK_COOP).y < panelArea(world, "coopAddressRow").y, "they come before the address");
    expect(shownOf(world, HOST_PARTS).length === NONE, "a page that can't host has no HOST buttons, note or hint");
    expect(focusedName(world) === QUICK_COOP && site.posts.length === NONE, "QUICK CO-OP has the focus, and nothing is searched yet");
    await game.press(Key.Right);
    expect(focusedName(world) === QUICK_VERSUS, "the right arrow moves on to QUICK VERSUS");
    driver.connectPad();
    await tapPad(game, GamepadButton.LeftBumper);
    expect(shown(world, QUICK_NOTE) === "LT QUICK CO-OP or RT VERSUS finds you a match" && shown(world, "coopQuickPlayHint")?.includes("HOST") === false, `a pad reads its own buttons (${shown(world, QUICK_NOTE)}; ${shown(world, "coopQuickPlayHint")})`);
    await game.press(Key.Escape);
    expect(!isCoopMenuOpen(world) && driver.focusedAction() === TanksMenuAction.Coop, "Esc goes back to CO-OP on the title");
    stop(quick);
}

interface ModeCase {
    readonly label: string;
    readonly titleRun: TanksRun;
    readonly press: (game: TanksGame) => Promise<void>;
    readonly mode: string;
    readonly plays: (state: TanksState) => boolean;
    readonly status: string;
}

const MODE_CASES: readonly ModeCase[] = [
    {
        label: "QUICK CO-OP with Enter", titleRun: TanksRun.Campaign, mode: HostedMode.Coop, status: "co-op as P1",
        press: async game => {
            expect(await tabTo(game, QUICK_COOP), "Tab reaches QUICK CO-OP");
            await game.press(Key.Enter);
        },
        plays: ({mode, survival}) => mode === TanksMode.Coop && !survival,
    },
    {
        label: "QUICK SURVIVAL with LT", titleRun: TanksRun.Survival, mode: HostedMode.Survival, status: "co-op as P1",
        press: async game => {
            expect(shown(game.world, QUICK_COOP) === "QUICK SURVIVAL" && shown(game.world, QUICK_NOTE)?.startsWith("QUICK SURVIVAL or VERSUS") === true, "with SURVIVAL chosen the button and its note say so");
            game.driver.connectPad();
            await tapPad(game, GamepadButton.LeftTrigger);
        },
        plays: ({mode, survival}) => mode === TanksMode.Coop && survival,
    },
    {label: "QUICK VERSUS with a finger", titleRun: TanksRun.Survival, mode: HostedMode.Versus, status: "P1", press: game => tapOn(game, QUICK_VERSUS), plays: ({mode}) => mode === TanksMode.Versus},
];

async function checkMode({label, titleRun, press, mode, plays, status}: ModeCase): Promise<void> {
    log(`--- ${label} asks for ${mode} and plays it`);
    const quick = await startQuick({serverMode: mode === HostedMode.Versus ? ServerMode.Coop : ServerMode.Versus}), {game, site, sockets} = quick, {world} = game;
    world.resources.get(TanksRunOptions).run = titleRun;
    await openCoop(game);
    const release = site.hold();
    await press(game);
    expect(JSON.stringify(site.posts.map(([, body]) => body)) === JSON.stringify([{mode, version: VERSION}]), `the site is asked once, for "${mode}" (${JSON.stringify(site.posts)})`);
    expect(shown(world, "coopBusyText") === coopSettingsOf(world).match.finding && focusedCoopAction(world) === CoopMenuAction.Cancel, "the menu says that it looks for a match");
    release(seatFor(mode));
    await game.settle();
    expect(await playMatch(quick) && plays(serverState(quick)) && plays(game.state), `the match plays ${mode}, whatever its server starts with`);
    expect(sockets.length === ONE && sockets[NONE].endsWith(`/matches/${SEAT.code}/play?seat=${SEAT.seat}`), `through the site (${sockets.join()})`);
    const text = game.driver.screenText();
    expect(text.includes(status) && !text.includes("hosting") && !text.includes("games.example"), "the HUD names the player and no address");
    stop(quick);
}

async function checkInvite(): Promise<void> {
    log("--- an invite link opens its match in the match's mode, not the title's");
    const site = offeringSite(SEAT.code.toLowerCase());
    site.answer = seatFor(HostedMode.Survival);
    const quick = await startQuick({site}), {game} = quick;
    expect(await playMatch(quick) && site.posts.length === ONE && site.posts[NONE][NONE].endsWith(`/matches/${SEAT.code}`), `the page joins ${SEAT.code} by itself`);
    expect(serverState(quick).survival && game.world.resources.get(TanksRunOptions).run === TanksRun.Campaign, "the match is survival, and the title's own choice stays the campaign");
    stop(quick);
}

async function checkDifficulty(): Promise<void> {
    log("--- the first player's difficulty holds for those who come later");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), server = await startTanksServer(network, ServerMode.Coop), others: TanksGame[] = [];
    const clientTransport = {connect: (_url: string, handlers: NetworkTransportHandlers) => network.clientTransport.connect(server.url, handlers)};
    const afterStep = (): void => {
        network.advance(FRAME_MS);
        server.world.step(FRAME_MS);
        for (const {world} of others) world.step(FRAME_MS);
    };
    const first = await startTanks({site: offeringSite(), network, clientTransport, afterStep}), later = await startTanks({site: offeringSite(), network, clientTransport}), state = server.world.resources.get(TanksState), connected = server.world.resources.get(NetworkServer);
    others.push(later);
    const pickQuickCoop = async (game: TanksGame, difficulty: number): Promise<void> => {
        game.world.resources.get(TanksRunOptions).difficulty = difficulty;
        await openCoop(game);
        await tapOn(game, QUICK_COOP);
    };
    await pickQuickCoop(first, NONE);
    expect(await first.playing() && state.difficulty === NONE, `the match starts at the first player's difficulty (${state.difficulty})`);
    await pickQuickCoop(later, TWO);
    const joined = await first.driver.runUntil(() => connected.connectionCount === TWO && later.driver.ownTank() !== undefined, MAX_WAIT_FRAMES);
    await first.settle();
    expect(joined && state.difficulty === NONE && later.state.difficulty === NONE, `a later player who chose another one plays the same (${state.difficulty}, ${connected.connectionCount} players)`);
    for (const {world} of [first, later, server]) world.stop();
}

async function checkRefusals(): Promise<void> {
    log("--- a refusal says why, and offers QUICK PLAY where that helps");
    const site = offeringSite(SEAT.code);
    site.answer = refusal(MatchRefusal.Full);
    const quick = await startQuick({site}), {game} = quick, {world, driver} = game, {match, joinFailedHeading} = coopSettingsOf(world);
    expect(shown(world, "coopNoticeHeading") === joinFailedHeading && shown(world, "coopNoticeMessage") === match.full, `a full match says so (${shown(world, "coopNoticeMessage")})`);
    expect(shown(world, NOTICE_QUICK_PLAY) === "QUICK PLAY" && focusedCoopAction(world) === CoopMenuAction.Ok && shown(world, "coopNoticeHint") === undefined && shown(world, "coopNoticeQuickPlayHint") !== undefined, "QUICK PLAY stands next to OK, which has the focus, and the hint names both");
    world.resources.get(TanksRunOptions).run = TanksRun.Survival;
    await game.press(Key.Right);
    expect(focusedName(world) === NOTICE_QUICK_PLAY && shown(world, NOTICE_QUICK_PLAY) === "QUICK PLAY", "Right reaches it, and it keeps its name");
    site.answer = refusal(MatchRefusal.Busy);
    await game.press(Key.Enter);
    expect(JSON.stringify(site.posts.at(-ONE)?.[ONE]) === JSON.stringify({mode: HostedMode.Survival, version: VERSION}), `it looks for a match of the title's choice (${JSON.stringify(site.posts.at(-ONE))})`);
    expect(shown(world, "coopNoticeMessage")?.replaceAll(LINE_BREAK, " ") === match.busy && shown(world, NOTICE_QUICK_PLAY) === undefined && shown(world, "coopNoticeHint") === TANKS_HINTS.coopNotice.keys, "when every match is taken there is OK alone");
    await game.press(Key.Enter);
    expect(!isCoopMenuOpen(world) && driver.focusedAction() === TanksMenuAction.Coop, `OK leads to the title (${driver.focusedAction()}, ${isCoopMenuOpen(world)})`);
    stop(quick);
}

async function checkMatchEnds(): Promise<void> {
    log("--- a match that ends leads to the title, and QUICK PLAY there keeps its mode");
    const quick = await startQuick(), {game, site, server} = quick, {world} = game;
    await openCoop(game);
    site.answer = seatFor(HostedMode.Versus);
    await tapOn(game, QUICK_VERSUS);
    expect(await playMatch(quick), "a versus match runs");
    server.world.resources.get(NetworkServer).close();
    expect(await game.driver.runUntil(() => shown(world, "coopNoticeMessage") !== undefined, MAX_WAIT_FRAMES) && await game.onTitle(), "the player is on the title again, with a notice");
    expect(shown(world, "coopNoticeMessage") === coopSettingsOf(world).match.endedInPlay && shown(world, NOTICE_QUICK_PLAY) === "QUICK PLAY", `it says that the match ended (${shown(world, "coopNoticeMessage")})`);
    await tapOn(game, NOTICE_QUICK_PLAY);
    expect(JSON.stringify(site.posts.at(-ONE)?.[ONE]) === JSON.stringify({mode: HostedMode.Versus, version: VERSION}), `the next search is for versus too (${JSON.stringify(site.posts.at(-ONE))})`);
    stop(quick);
}

async function checkPauseInvite(): Promise<void> {
    log("--- the pause menu of a match has its invite link, copied or shown");
    const quick = await startQuick(), {game} = quick, {world, driver} = game, {invite} = driver.config.coop, link = `${FOLDER}?match=${SEAT.code}`;
    let answer: (written: boolean) => void = () => undefined;
    const written = takeClipboard(world, () => new Promise(done => {
        answer = done;
    }));
    await openCoop(game);
    await tapOn(game, QUICK_COOP);
    expect(await playMatch(quick), "a match runs");
    await game.press(Key.Escape);
    expect(shown(world, INVITE_LINK)?.replaceAll(LINE_BREAK, "") === link && shown(world, INVITE_NOTE) === invite.note, `the link stands in the menu (${shown(world, INVITE_LINK)?.replaceAll(LINE_BREAK, " / ")})`);
    expect(shown(world, COPY_BUTTON) === invite.copyButton && shown(world, RESTART_BUTTON) === undefined && driver.focusedAction() === TanksMenuAction.Resume, "COPY INVITE LINK stands where RESTART STAGE was, and RESUME has the focus");
    expect(await game.focus(TanksMenuAction.CopyInvite), "Down reaches it");
    await game.press(Key.Enter);
    expect(written.join() === link && shown(world, COPY_BUTTON) === invite.copyButton, `it writes the whole link (${written.join()}), and says nothing before the page answers`);
    answer(COPIED);
    await game.settle();
    expect(shown(world, COPY_BUTTON) === invite.copiedButton && shown(world, INVITE_NOTE) === invite.note, `then the button reads ${shown(world, COPY_BUTTON)}`);
    await game.press(Key.Enter);
    answer(BLOCKED);
    await game.settle();
    expect(shown(world, COPY_BUTTON) === invite.copyButton && shown(world, INVITE_NOTE) === invite.refusedNote, `a page that may not copy asks for it by hand (${shown(world, INVITE_NOTE)})`);
    await game.press(Key.Escape, Key.Escape);
    expect(shown(world, INVITE_NOTE) === invite.note && shown(world, COPY_BUTTON) === invite.copyButton, "opened again, the menu starts afresh");
    expect(await game.choose(TanksMenuAction.QuitToTitle) && await game.onTitle() && world.resources.get(NetworkClient).state === NetworkClientState.Disconnected && !isCoopMenuOpen(world), "QUIT TO TITLE leaves the match without a notice");
    stop(quick);
}

function pauseParts(world: DebugWorld): string {
    return [INVITE_LINK, INVITE_NOTE, COPY_BUTTON, RESTART_BUTTON].filter(name => shownEntities(world, name).length > NONE).join();
}

async function checkOtherPauses(): Promise<void> {
    log("--- the pause menu of a solo run and of a game joined by address stays as it was");
    const quick = await startQuick(), {game, server} = quick, {world} = game;
    expect(await game.play(TanksRun.Campaign), "a solo run starts");
    await game.press(Key.Escape);
    expect(pauseParts(world) === RESTART_BUTTON, `a solo pause has RESTART STAGE and no invite (${pauseParts(world)})`);
    expect(await game.quitToTitle(), "back on the title");
    world.resources.get(NetworkClient).connect(server.url);
    expect(await game.playing(), "a player joins by address");
    await game.press(Key.Escape);
    expect(pauseParts(world) === RESTART_BUTTON, `there is no invite there either (${pauseParts(world)})`);
    stop(quick);
}

function expectFits({world}: TanksGame, panel: string, screen: ScreenUnits, label: string): void {
    const problems = problemsBesideCoveredEdges(world, panel, screen), outside = partsOutside(world, panel, screen).filter(({name}) => !PLATES.includes(name)), rim = shownEntities(world, "plate").length > NONE ? PLATE_RIM : NO_RIM;
    const {x, y, width, height} = panelArea(world, panel), framed = {x: x - rim.columns, y: y - rim.rows, width: width + rim.columns * TWO, height: height + rim.rows * TWO};
    expect(panelShown(world, panel) && outside.length === NONE && problems === NO_PROBLEMS && fitsScreen(framed, screen.columns, screen.rows),
        `${label}: ${panel} fits ${screen.columns.toFixed(ONE)}x${screen.rows.toFixed(ONE)} with its frame (columns ${framed.x.toFixed(TWO)} to ${(framed.x + framed.width).toFixed(TWO)}, rows ${framed.y.toFixed(TWO)} to ${(framed.y + framed.height).toFixed(TWO)}; ${overflowText(outside)}; ${problems})`);
}

async function checkFit(label: string, window: ScreenWindow | undefined): Promise<void> {
    log(`--- everything fits ${label}`);
    const site = offeringSite(undefined, LONG_FOLDER), quick = await startQuick({site, window}), {game} = quick, {world, driver} = game, screen = window === undefined ? TERMINAL_LAYOUT : game.screenUnits(window);
    world.resources.get(TanksRunOptions).run = TanksRun.Survival;
    await openCoop(game);
    expect(await tabTo(game, ADDRESS_FIELD), "Tab reaches the address");
    driver.input.enqueue({type: "text", text: "gamebox:abc"});
    await game.press(Key.Enter);
    expect(shown(world, "coopProblem") !== undefined, "a wrong address has its line too");
    expectFits(game, COOP_PANEL, screen, "with keys");
    if (window === undefined) expect(["QUICK SURVIVAL", "QUICK VERSUS", shown(world, QUICK_NOTE)!, "JOIN", "BACK"].every(words => driver.screenText().includes(words)), "the terminal cuts nothing off");
    driver.connectPad();
    await tapPad(game, GamepadButton.LeftBumper);
    expectFits(game, COOP_PANEL, screen, "with a pad");
    site.answer = refusal(MatchRefusal.Ended);
    coopSettingsOf(world).match.ended = LONGEST_REFUSAL;
    await tapPad(game, GamepadButton.LeftTrigger);
    expect(shown(world, NOTICE_QUICK_PLAY) === "QUICK PLAY", "a notice offers QUICK PLAY");
    expectFits(game, COOP_PANEL, screen, "the notice");
    site.answer = seatFor(HostedMode.Survival, WIDE_CODE);
    await tapPad(game, GamepadButton.DPadRight, GamepadButton.South);
    expect(await playMatch(quick), "a match runs");
    takeClipboard(world, () => Promise.resolve(BLOCKED));
    await game.press(Key.Escape);
    expect(await game.choose(TanksMenuAction.CopyInvite) && shown(world, INVITE_NOTE) === driver.config.coop.invite.refusedNote, "the pause menu is as full as it gets");
    expectFits(game, PAUSE_PANEL, screen, "the pause menu");
    const linkArea = panelArea(world, INVITE_LINK), noteArea = panelArea(world, INVITE_NOTE), resume = panelArea(world, "pauseResume");
    expect(noteArea.y + noteArea.height <= linkArea.y && linkArea.height >= LONG_LINK_LINES && linkArea.y + linkArea.height < resume.y,
        `the link's ${linkArea.height} lines stand between its note and RESUME (rows ${linkArea.y.toFixed(TWO)} to ${(linkArea.y + linkArea.height).toFixed(TWO)}, RESUME at ${resume.y.toFixed(TWO)})`);
    const link = shown(world, INVITE_LINK)!;
    if (window === undefined) expect([...link.split(LINE_BREAK).at(-ONE)!].length > NONE && driver.screenText().includes(link.split(LINE_BREAK).at(-ONE)!) && driver.screenText().includes("QUIT TO TITLE") && driver.screenText().includes(TANKS_HINTS.pause.keys), "the terminal shows the code on one line, and the menu down to its hint");
    stop(quick);
}

type ClearCheck = (panel: string, what: string) => Promise<void>;

function clearOn(phone: PhoneScreen, game: TanksGame): ClearCheck {
    if (phone.hasTouchControls) game.driver.connectTouchControls();
    return (panel, what) => expectClearOnPhone({world: game.world, panel, phone, screen: game.screenUnits(phone), rim: PLATE_RIM, step: () => game.driver.step()}, what);
}

function noticeOf(world: DebugWorld): string | undefined {
    return shown(world, NOTICE_MESSAGE)?.replaceAll(LINE_BREAK, " ");
}

async function openCoopOnPhone(game: TanksGame): Promise<void> {
    saveDataOf(game.world).save(JOIN_ADDRESSES_DOCUMENT, {last: BAD_PORT_ADDRESS, recent: LONGEST_ADDRESSES});
    await openCoop(game);
    await tapOn(game, JOIN_BUTTON);
    expect(shown(game.world, "coopProblem") !== undefined && shown(game.world, "coopRecent") !== undefined, "a finger on JOIN with a bad port shows what is wrong, below the recent addresses");
}

async function checkMatchOnPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the panels of a match stay clear of the covered edges of ${phone.label}`);
    const quick = await startQuick({site: offeringSite(undefined, LONG_FOLDER), window: phone}), {game, site, network, server} = quick, {world, driver} = game, {invite} = driver.config.coop, {match} = coopSettingsOf(world);
    const expectClear = clearOn(phone, game), noticed = (): boolean => noticeOf(world) !== undefined;
    world.resources.get(TanksRunOptions).run = TanksRun.Survival;
    await openCoopOnPhone(game);
    await expectClear(COOP_PANEL, "the menu with QUICK SURVIVAL");
    for (const reason of Object.values(MatchRefusal)) {
        const release = site.hold();
        await tapOn(game, QUICK_COOP);
        expect(shown(world, BUSY_TEXT) === match.finding, "QUICK SURVIVAL looks for a match");
        if (reason === MatchRefusal.Outdated) await expectClear(COOP_PANEL, "the search for a match");
        release(refusal(reason));
        await game.settle();
        expect(noticeOf(world) === match[reason], `the answer is a notice (${noticeOf(world)})`);
        await expectClear(COOP_PANEL, `the notice "${reason}"`);
        await tapOn(game, OK_BUTTON);
        await openCoop(game);
    }
    site.answer = seatFor(HostedMode.Survival, WIDE_CODE);
    await tapOn(game, QUICK_COOP);
    expect(await playMatch(quick), "a match runs");
    let mayCopy = COPIED;
    takeClipboard(world, () => Promise.resolve(mayCopy));
    await game.press(Key.Escape);
    await expectClear(PAUSE_PANEL, "the pause menu with the link");
    await tapOn(game, COPY_BUTTON);
    expect(shown(world, COPY_BUTTON) === invite.copiedButton, "a finger copies the link");
    await expectClear(PAUSE_PANEL, "the pause menu with the copied link");
    mayCopy = BLOCKED;
    await tapOn(game, COPY_BUTTON);
    expect(shown(world, INVITE_NOTE) === invite.refusedNote, "a page that may not copy says so");
    await expectClear(PAUSE_PANEL, "the pause menu with a link that can't be copied");
    network.disconnectSilently();
    expect(await driver.runUntil(noticed, MAX_SILENT_FRAMES) && await game.onTitle() && noticeOf(world) === match.connectionLost, `a lost connection leads to the title (${noticeOf(world)})`);
    await tapOn(game, NOTICE_MESSAGE);
    await expectClear(COOP_PANEL, "the notice of a lost match");
    await tapOn(game, NOTICE_QUICK_PLAY);
    expect(await playMatch(quick), "the next match runs");
    server.world.resources.get(NetworkServer).close();
    expect(await driver.runUntil(noticed, MAX_WAIT_FRAMES) && await game.onTitle() && noticeOf(world) === match.endedInPlay, "so does a match that ends");
    await tapOn(game, NOTICE_MESSAGE);
    await expectClear(COOP_PANEL, "the notice of an ended match");
    stop(quick);
}

async function checkAddressOnPhone(phone: PhoneScreen): Promise<void> {
    log(`--- the panels of a game joined by address stay clear of the covered edges of ${phone.label}`);
    const site = offeringSite();
    site.offer = NOT_OFFERED;
    const quick = await startQuick({site, window: phone}), {game, network, server} = quick, {world, driver} = game, settings = coopSettingsOf(world), expectClear = clearOn(phone, game);
    await openCoopOnPhone(game);
    expect(shownOf(world, NEW_PARTS).length === NONE, "a site without matches has no QUICK PLAY");
    await expectClear(COOP_PANEL, "the menu for an address");
    await game.press(Key.Escape);
    saveDataOf(world).save(JOIN_ADDRESSES_DOCUMENT, {last: LONGEST_ADDRESS, recent: LONGEST_ADDRESSES});
    await openCoop(game);
    network.conditions = UNANSWERED_CONDITIONS;
    await tapOn(game, JOIN_BUTTON);
    expect(shown(world, BUSY_TEXT)?.replaceAll(LINE_BREAK, " ") === formatHudText(settings.connecting, {address: LONGEST_ADDRESS}), `the menu names the address it connects to (${shown(world, BUSY_TEXT)})`);
    await expectClear(COOP_PANEL, "the connection to an address");
    expect(await driver.runUntil(() => noticeOf(world) !== undefined, MAX_SILENT_FRAMES), "an address without an answer has a notice");
    network.disconnectSilently();
    network.conditions = NETWORK_CONDITIONS;
    await tapOn(game, NOTICE_MESSAGE);
    const values = {address: LONGEST_ADDRESS, port: LONGEST_PORT, detail: LONGEST_DETAIL};
    const {joinFailedHeading, hostFailedHeading, disconnectedHeading} = settings, notices: readonly (readonly [heading: string, message: string])[] = [
        [joinFailedHeading, settings.refused], [joinFailedHeading, settings.timedOut], [joinFailedHeading, settings.closedByHost], [joinFailedHeading, settings.versionMismatch], [joinFailedHeading, settings.failed],
        [disconnectedHeading, settings.hostEnded], [disconnectedHeading, settings.connectionLost], [hostFailedHeading, settings.noLocalServer],
    ];
    for (const [heading, template] of notices) {
        const message = formatHudText(template, values);
        endCoop(world, {heading, message});
        await game.settle();
        expect(noticeOf(world) === message, `there is a notice "${message}"`);
        await expectClear(COOP_PANEL, `the notice "${heading}: ${message}"`);
    }
    await tapOn(game, OK_BUTTON);
    world.resources.insert(new LocalGameServer({unavailableReason: undefined, launch: () => new Promise(() => undefined), lanAddresses: () => LONGEST_ADDRESSES}, LONGEST_PORT));
    await openCoopOnPhone(game);
    await expectClear(COOP_PANEL, "the menu that can host");
    await tapOn(game, HOST_BUTTON);
    expect(shown(world, BUSY_TEXT) === formatHudText(settings.startingServer, values), `a server starts (${shown(world, BUSY_TEXT)})`);
    await expectClear(COOP_PANEL, "the start of a server");
    await game.press(Key.Escape, Key.Escape);
    world.resources.get(NetworkClient).connect(server.url);
    expect(await game.playing(), "a player joins by address");
    await game.settle();
    await game.press(Key.Escape);
    await expectClear(PAUSE_PANEL, "the pause menu without a link");
    stop(quick);
}

async function main(): Promise<void> {
    await checkNotOffered();
    await checkOffered();
    for (const modeCase of MODE_CASES) await checkMode(modeCase);
    await checkInvite();
    await checkDifficulty();
    await checkRefusals();
    await checkMatchEnds();
    await checkPauseInvite();
    await checkOtherPauses();
    await checkFit("the smallest terminal", undefined);
    for (const [label, size] of WINDOWS) await checkFit(label, size);
    for (const phone of PHONE_SCREENS) await checkFit(phone.label, phone);
    for (const phone of [...PHONE_SCREENS, ...UPRIGHT_PHONE_SCREENS]) {
        await checkMatchOnPhone(phone);
        await checkAddressOnPhone(phone);
    }
    finishTest("tanks quick play integration test");
}

void main();
