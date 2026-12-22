import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {Input, Key} from "../../../src/engine/input";
import type {MemorySaveDataStore} from "../../../src/engine/saveData";
import {UiRect, UiToggle} from "../../../src/engine/ui";
import {MarbleSettings} from "../../../demo/marble/generated/config";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {marbleProgressOf} from "../../../demo/marble/scripts/progress";
import type {SavedSettings} from "../../../demo/marble/scripts/saveDocument";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, progressStore, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FULLSCREEN = true;
const WINDOWED = false;
const SWITCHABLE = true;
const PLAYER_ACTION = true;
const FREELY = false;
const NOTHING_ASKED = "";
const ASKED_ON = "true";
const ASKED_ON_AND_OFF = "true,false";
const SETTINGS_PANEL = "settingsPanel";
const FULLSCREEN_VALUE = "fullscreenValue";
const FULLSCREEN_LABEL = "Fullscreen";
const BACK_LABEL = "Back";
const REPORT_FRAMES = 3;
const FULL_PERCENT = 100;

function savedWith(fullscreen: boolean): MemorySaveDataStore {
    const settings: SavedSettings = {
        musicVolumePercent: FULL_PERCENT, effectsVolumePercent: FULL_PERCENT, tiltSensitivityPercent: FULL_PERCENT, uiSizePercent: FULL_PERCENT, screenShakePercent: FULL_PERCENT,
        invertTiltForward: false, showGhost: true, fullEffects: true, fullscreen,
    };
    return progressStore([], [], settings);
}

function reportWindow(session: MarbleSession, fullscreen: boolean, fullscreenNeedsPlayerAction: boolean): void {
    session.world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction});
    session.driver.step(REPORT_FRAMES);
}

function asked(session: MarbleSession): string {
    return session.hostCommands.fullscreenRequests.join();
}

function toggleEntity(world: DebugWorld): Entity {
    let found: Entity | undefined;
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, {includeEntity: true}).consume(({entity}) => {
        if (world.entityManager.nameOf(entity) === FULLSCREEN_VALUE) found = entity;
    });
    if (found === undefined) throw new Error(`no shown UI entity named ${FULLSCREEN_VALUE}`);
    return found;
}

function shows({world}: MarbleSession, fullscreen: boolean): boolean {
    return world.entityManager.getComponent<UiToggle>(toggleEntity(world), UiToggle)?.on === fullscreen && world.resources.get(MarbleSettings).fullscreen === fullscreen;
}

async function openSettings({driver}: MarbleSession): Promise<void> {
    if (!await driver.titleLoaded()) throw new Error("the title did not load");
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
}

function flip(session: MarbleSession): void {
    session.driver.click(toggleEntity(session.world));
    session.driver.step();
}

async function checkBrowserLaunch(): Promise<void> {
    log("--- a browser starts windowed whatever is saved");
    for (const store of [progressStore([], []), savedWith(FULLSCREEN), savedWith(WINDOWED)]) {
        const session = await startPixelsMarble(store), saved = marbleProgressOf(session.world).data.settings?.fullscreen;
        reportWindow(session, WINDOWED, PLAYER_ACTION);
        await openSettings(session);
        expect(asked(session) === NOTHING_ASKED && shows(session, WINDOWED), `saved ${saved}: nothing is asked at launch and the setting shows off (${asked(session)})`);
        expect(marbleProgressOf(session.world).data.settings?.fullscreen === saved, `saved ${saved}: the launch leaves the save alone`);
        session.world.stop();
    }
}

async function checkBrowserToggle(): Promise<void> {
    log("--- a browser switches only when the player changes the setting");
    const session = await startPixelsMarble(progressStore([], []));
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    await openSettings(session);
    flip(session);
    expect(asked(session) === ASKED_ON && shows(session, FULLSCREEN), `turning the setting on asks once (${asked(session)})`);
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    expect(asked(session) === ASKED_ON && shows(session, WINDOWED), "a refused request turns the setting back off without asking again");

    session.hostCommands.fullscreenRequests.length = 0;
    flip(session);
    reportWindow(session, FULLSCREEN, PLAYER_ACTION);
    expect(asked(session) === ASKED_ON && shows(session, FULLSCREEN), "the player can try again after a refusal");
    flip(session);
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    expect(asked(session) === ASKED_ON_AND_OFF && shows(session, WINDOWED), `turning it off asks for a window (${asked(session)})`);
    reportWindow(session, FULLSCREEN, PLAYER_ACTION);
    expect(shows(session, FULLSCREEN), "the site's own fullscreen button turns the setting on");
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    expect(shows(session, WINDOWED) && asked(session) === ASKED_ON_AND_OFF, "the browser's Escape turns it off, and neither asks the host");
    session.world.stop();
}

async function checkBrowserCells(): Promise<void> {
    log("--- the fullscreen row on a cells page");
    const session = await startCellsMarble(progressStore([], []));
    reportWindow(session, WINDOWED, PLAYER_ACTION);
    await openSettings(session);
    const text = session.screen();
    expect(text.includes(FULLSCREEN_LABEL) && text.includes(BACK_LABEL) && fitsScreen(panelArea(session.world, SETTINGS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the panel still fits 80x24 with the fullscreen row");
    session.world.stop();
}

async function checkDesktop(): Promise<void> {
    log("--- a desktop window follows the saved value at launch");
    const byDefault = await startPixelsMarble(progressStore([], []));
    await byDefault.driver.titleLoaded();
    reportWindow(byDefault, WINDOWED, FREELY);
    expect(asked(byDefault) === ASKED_ON, `the default asks for fullscreen (${asked(byDefault)})`);
    reportWindow(byDefault, WINDOWED, FREELY);
    expect(byDefault.world.resources.get(MarbleSettings).fullscreen, "an unchanged report leaves the desktop setting alone");
    byDefault.world.stop();
    const windowed = await startPixelsMarble(savedWith(WINDOWED));
    await windowed.driver.titleLoaded();
    reportWindow(windowed, FULLSCREEN, FREELY);
    expect(asked(windowed) === `${WINDOWED}`, `a saved window asks for a window (${asked(windowed)})`);
    windowed.world.stop();
}

async function main(): Promise<void> {
    await checkBrowserLaunch();
    await checkBrowserToggle();
    await checkBrowserCells();
    await checkDesktop();
    finishMarbleTest("marble web fullscreen");
}

void main();
