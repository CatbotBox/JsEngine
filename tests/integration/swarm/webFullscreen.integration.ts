import {App, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {HostCommands} from "../../../src/engine/hostCommands";
import {HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES, HostWindow} from "../../../src/engine/hostWindow";
import {Input, Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryPlatform} from "../../../src/engine/testing/memoryPlatform";
import {UiFocus, UiToggle} from "../../../src/engine/ui";
import {MemoryPixelPresenter} from "../../../src/backends/pixels";
import {nodePlatform} from "../../../src/hosts/terminal";
import {SwarmConfig} from "../../../demo/swarm/generated/config";
import {SETTINGS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {FULLSCREEN_SETTING_FIELD} from "../../../demo/swarm/scripts/ui/settings/fullscreen";
import {settingOf} from "../../../demo/swarm/scripts/ui/settings/settingRows";
import {SwarmSettingAction, SwarmSettingButton, SwarmSettingValue} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {startPixelsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {seededSwarmFiles} from "../../support/demoFrameHashLaunch";
import {SwarmDriver} from "../../support/swarm/driver";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";

const SEED = 20261222;
const PIXEL_SIZE = {widthPx: 640, heightPx: 384};
const SETTLE_FRAMES = 3;
const FULLSCREEN = true;
const WINDOWED = false;
const SWITCHABLE = true;
const FIXED = false;
const NOTHING_ASKED = "";
const ASKED_ON = "1";
const ASKED_ON_AND_OFF = "1,0";

const HostKind = {
    Browser: "browser",
    Desktop: "desktop",
} as const;

type HostKind = typeof HostKind[keyof typeof HostKind];

interface WindowGame {
    readonly world: DebugWorld;
    readonly driver: SwarmDriver;
    readonly player: MemoryHostCommandPlayer;
    readonly host: HostKind;
}

async function startGame(host: HostKind, savedFullscreenOrUndefined?: boolean): Promise<WindowGame> {
    const saved = savedFullscreenOrUndefined === undefined ? [] : [settingsDocument(savedFullscreenOrUndefined)];
    const world = new App({platform: new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED), inflate: nodePlatform().inflate})}).createDebugWorld();
    world.resources.insert(await SaveData.open(new MemorySaveDataStore(saved)));
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const player = new MemoryHostCommandPlayer();
    world.resources.getOrCreate(HostCommands).player = player;
    const driver = new SwarmDriver(world, () => presenter.frames.splice(0));
    driver.step(SETTLE_FRAMES);
    return {world, driver, player, host};
}

function settingsDocument(fullscreen: boolean): [string, string] {
    return [SETTINGS_DOCUMENT.key, saveDocumentText(SETTINGS_DOCUMENT.version, SETTINGS_DOCUMENT.write!(new Map([[FULLSCREEN_SETTING_FIELD, fullscreen]])))];
}

function reportWindow({world, driver, host}: WindowGame, fullscreen: boolean, fullscreenSwitchable: boolean = SWITCHABLE): void {
    const fullscreenNeedsPlayerAction = host === HostKind.Browser;
    world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable, fullscreenNeedsPlayerAction});
    driver.step(SETTLE_FRAMES);
}

function askedFullscreen({player}: WindowGame): string {
    return player.played.filter(command => command.channel === HOST_WINDOW_CHANNEL_NAME && command.opcode === HOST_WINDOW_OPCODES.setFullscreen).map(command => command.fields[0]).join();
}

function tap({driver}: WindowGame, key: Key): void {
    driver.tap(key);
    driver.step(SETTLE_FRAMES);
}

function fullscreenToggle(world: DebugWorld): Entity {
    const found: Entity[] = [];
    new EntityQuery(world, [SwarmSettingValue]).stream({read: {value: SwarmSettingValue}}, {includeEntity: true}).forEach(({entity}) => {
        if (settingOf(world.entityManager, entity)?.field === FULLSCREEN_SETTING_FIELD) found.push(entity);
    });
    if (found.length !== 1) throw new Error(`expected one fullscreen value, found ${found.length}`);
    return found[0];
}

function buttonOf(world: DebugWorld, action: SwarmSettingAction): Entity {
    const found: Entity[] = [];
    new EntityQuery(world, [SwarmSettingButton]).stream({read: {button: SwarmSettingButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.action === action) found.push(entity);
    });
    if (found.length !== 1) throw new Error(`expected one ${action} button, found ${found.length}`);
    return found[0];
}

function confirmOn(game: WindowGame, entity: Entity): void {
    game.world.resources.get(UiFocus).focus(entity);
    game.driver.step();
    tap(game, Key.Enter);
}

function shows({world}: WindowGame, fullscreen: boolean): boolean {
    const toggle = world.entityManager.getComponent<UiToggle>(fullscreenToggle(world), UiToggle);
    return toggle?.on === fullscreen && world.resources.get(SwarmConfig).fullscreen === fullscreen;
}

function savedFullscreen({world}: WindowGame): unknown {
    return world.resources.get(SaveData).load(SETTINGS_DOCUMENT).get(FULLSCREEN_SETTING_FIELD);
}

async function checkBrowserLaunch(): Promise<void> {
    log("--- a browser starts windowed whatever is saved");
    for (const saved of [undefined, FULLSCREEN, WINDOWED]) {
        const game = await startGame(HostKind.Browser, saved);
        reportWindow(game, WINDOWED);
        tap(game, Key.O);
        expect(askedFullscreen(game) === NOTHING_ASKED && shows(game, WINDOWED), `saved ${saved}: nothing is asked at launch and the setting shows off (${askedFullscreen(game)})`);
        expect(savedFullscreen(game) === saved, `saved ${saved}: the launch leaves the save alone (${savedFullscreen(game)})`);
    }
    const embedded = await startGame(HostKind.Browser, WINDOWED);
    reportWindow(embedded, FULLSCREEN);
    tap(embedded, Key.O);
    expect(askedFullscreen(embedded) === NOTHING_ASKED && shows(embedded, FULLSCREEN), "a page that starts in fullscreen shows it as on");
}

async function checkBrowserToggle(): Promise<void> {
    log("--- a browser switches only when the player changes the setting");
    const game = await startGame(HostKind.Browser);
    reportWindow(game, WINDOWED);
    tap(game, Key.O);
    confirmOn(game, fullscreenToggle(game.world));
    expect(askedFullscreen(game) === ASKED_ON && shows(game, FULLSCREEN), `turning the setting on asks once (${askedFullscreen(game)})`);
    reportWindow(game, WINDOWED);
    expect(shows(game, WINDOWED) && savedFullscreen(game) === WINDOWED && askedFullscreen(game) === ASKED_ON, "a refused request turns the setting back off without asking again");

    game.player.clear();
    confirmOn(game, fullscreenToggle(game.world));
    reportWindow(game, FULLSCREEN);
    expect(askedFullscreen(game) === ASKED_ON && shows(game, FULLSCREEN), "the player can try again after a refusal");
    confirmOn(game, fullscreenToggle(game.world));
    reportWindow(game, WINDOWED);
    expect(askedFullscreen(game) === ASKED_ON_AND_OFF && shows(game, WINDOWED), `turning it off asks for a window (${askedFullscreen(game)})`);

    reportWindow(game, FULLSCREEN);
    expect(shows(game, FULLSCREEN), "the site's own fullscreen button turns the setting on");
    reportWindow(game, WINDOWED);
    expect(shows(game, WINDOWED) && askedFullscreen(game) === ASKED_ON_AND_OFF, "the browser's Escape turns it off, and neither asks the host");
}

async function checkBrowserReset(): Promise<void> {
    log("--- resetting the settings keeps a browser as it is");
    const game = await startGame(HostKind.Browser, FULLSCREEN);
    reportWindow(game, WINDOWED);
    tap(game, Key.O);
    confirmOn(game, buttonOf(game.world, SwarmSettingAction.Reset));
    confirmOn(game, buttonOf(game.world, SwarmSettingAction.ConfirmReset));
    game.driver.step(SETTLE_FRAMES);
    expect(savedFullscreen(game) === undefined && askedFullscreen(game) === NOTHING_ASKED && shows(game, WINDOWED), `the shipped fullscreen default is not requested (${askedFullscreen(game)})`);
}

async function checkBrowserWithoutFullscreen(): Promise<void> {
    log("--- a browser that offers no fullscreen");
    const game = await startGame(HostKind.Browser, FULLSCREEN);
    reportWindow(game, WINDOWED, FIXED);
    tap(game, Key.O);
    const shownAtLaunch = shows(game, WINDOWED);
    confirmOn(game, fullscreenToggle(game.world));
    expect(shownAtLaunch && shows(game, WINDOWED) && askedFullscreen(game) === NOTHING_ASKED, "the setting shows off and stays off");
}

async function checkDesktop(): Promise<void> {
    log("--- a desktop window follows the saved value at launch");
    const byDefault = await startGame(HostKind.Desktop);
    reportWindow(byDefault, WINDOWED);
    expect(askedFullscreen(byDefault) === ASKED_ON && !byDefault.world.resources.get(HostWindow).fullscreenNeedsPlayerAction, `the default asks for fullscreen (${askedFullscreen(byDefault)})`);
    reportWindow(byDefault, WINDOWED);
    expect(byDefault.world.resources.get(SwarmConfig).fullscreen && savedFullscreen(byDefault) === undefined, "an unchanged report leaves the desktop setting alone");
    const windowed = await startGame(HostKind.Desktop, WINDOWED);
    reportWindow(windowed, FULLSCREEN);
    expect(askedFullscreen(windowed) === "0", `a saved window asks for a window (${askedFullscreen(windowed)})`);
}

async function main(): Promise<void> {
    await checkBrowserLaunch();
    await checkBrowserToggle();
    await checkBrowserReset();
    await checkBrowserWithoutFullscreen();
    await checkDesktop();
    finishSwarmTest("swarm web fullscreen");
}

void main();
