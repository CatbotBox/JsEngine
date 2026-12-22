import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {GamepadButton, Input, Key} from "../../../src/engine/input";
import {MemorySaveDataStore, SAVE_DOCUMENT_FORMAT} from "../../../src/engine/saveData";
import {NOT_IN_TREE, UiDisplaySettings, UiRect, UiScreenFit, UiSlider, UiTreeIndex} from "../../../src/engine/ui";
import {MarbleMedal, MarbleSettings} from "../../../demo/marble/generated/config";
import type {MarbleConfig} from "../../../demo/marble/generated/config";
import {MarbleMenuAction} from "../../../demo/marble/scripts/menuComponents";
import {PROGRESS_DOCUMENT, RECORDS_ONLY_VERSION} from "../../../demo/marble/scripts/saveDocument";
import {settingRowOf} from "../../../demo/marble/scripts/settingsDisplay";
import {MarbleSetting} from "../../../demo/marble/scripts/settingsComponents";
import {secondsText} from "../../../demo/marble/scripts/levels";
import {fitsScreen, panelArea} from "../../support/marble/panels";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {CELLS_SIZE, PIXEL_SCREEN, progressStore, record, startCellsMarble, startPixelsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const FIRST_ROLL_ID = "first-roll";
const LANES_ID = "lanes";
const FIRST_ROLL_BEST_MS = 13000;
const NO_FALLS = 0;
const NO_QUITS = 0;
const TILT_SETTLE_FRAMES = 40;
const SETTINGS_PANEL = "settingsPanel";
const SETTINGS_TITLE = "S E T T I N G S";
const MUSIC_TITLE_FILE = "musicTitle.wav";
const PERCENT_PER_WHOLE = 100;
const DEFAULT_MUSIC_PERCENT = 50;
const RAISED_MUSIC_PERCENT = 60;
const LOWERED_MUSIC_PERCENT = 40;
const LOWERED_EFFECTS_PERCENT = 90;
const RAISED_TILT_PERCENT = 120;
const GAIN_TOLERANCE = 1e-9;
const ANGLE_TOLERANCE_RAD = 1e-6;
const UNSCALED = 1;
const LARGER_UI_SCALE = 1.25;
const LARGEST_UI_SIZE_MULTIPLIER = 1.5;
const SMALLER_UI_SCALE = 0.75;
const SLIDER_FIRST_TRACK_COLUMN = 1;
const NOTHING_FOCUSED = "nothing";
const NO_ROW = "no row";
const DEFAULT_TILT_PERCENT = 100;
const LARGER_UI_PERCENT = 125;
const WITH_DISABLED = {includeEntity: true, includeDisabled: true} as const;
const FORWARD_KEYS: readonly Key[] = [Key.W];
const RIGHT_KEYS: readonly Key[] = [Key.D];

interface SavedDocument {
    readonly version: number;
    readonly data: {
        readonly levels: Record<string, unknown>;
        readonly unlocked: readonly string[];
        readonly settings: Record<string, unknown> | null;
    };
}

function settingsOf(session: MarbleSession): MarbleSettings {
    return session.world.resources.get(MarbleSettings);
}

function namedEntity(world: DebugWorld, name: string): Entity | undefined {
    let found: Entity | undefined;
    new EntityQuery(world, [UiRect]).stream({read: {rect: UiRect}}, WITH_DISABLED).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) found = row.entity;
    });
    return found;
}

function requireNamed(world: DebugWorld, name: string): Entity {
    const entity = namedEntity(world, name);
    if (entity === undefined) throw new Error(`no UI entity named ${name}`);
    return entity;
}

function focusedSetting(session: MarbleSession): string {
    const button = session.driver.focusedButton();
    if (button?.action !== MarbleMenuAction.AdjustSetting) return button?.action ?? NOTHING_FOCUSED;
    return settingRowOf(session.world.entityManager, session.driver.focusedEntity())?.setting ?? NO_ROW;
}

function shown(world: DebugWorld, name: string): boolean {
    const entity = namedEntity(world, name);
    return entity !== undefined && world.entityManager.isEnabled(entity) && world.resources.get(UiTreeIndex).indexOf(entity) !== NOT_IN_TREE;
}

function settingsOpen(session: MarbleSession): boolean {
    return session.driver.state.settingsOpen && shown(session.world, SETTINGS_PANEL);
}

function musicBusOf(session: MarbleSession): number {
    return session.hostCommands.playsOf(MUSIC_TITLE_FILE)[0]?.bus ?? Number.NaN;
}

function near(value: number, expected: number, tolerance: number): boolean {
    return Math.abs(value - expected) < tolerance;
}

function rootScales(session: MarbleSession): number[] {
    return [...session.world.resources.get(UiTreeIndex).rootScales];
}

function fittedScaleOf(session: MarbleSession): number {
    return session.world.resources.get(UiScreenFit).fittedScale;
}

function allScaled(session: MarbleSession, scale: number): boolean {
    const scales = rootScales(session);
    return scales.length > 0 && scales.every(rootScale => rootScale === scale);
}

async function savedDocument(session: MarbleSession, store: MemorySaveDataStore): Promise<SavedDocument | undefined> {
    await session.saveData.flush();
    const text = store.texts.get(PROGRESS_DOCUMENT.key);
    return text === undefined ? undefined : JSON.parse(text) as SavedDocument;
}

async function openSettingsFromTitle(session: MarbleSession): Promise<boolean> {
    const {driver} = session;
    if (!await driver.titleLoaded() || !driver.openFrontPage()) return false;
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
    return settingsOpen(session);
}

function tiltAfterHolding(session: MarbleSession, keys: readonly Key[]): {forward: number; right: number} {
    const {driver} = session;
    driver.hold(keys);
    driver.step(TILT_SETTLE_FRAMES);
    const tilt = {forward: driver.state.tiltForwardRad, right: driver.state.tiltRightRad};
    driver.release();
    driver.step(TILT_SETTLE_FRAMES);
    return tilt;
}

async function checkKeysOnTitle(store: MemorySaveDataStore): Promise<void> {
    log("--- the title opens the settings; keys change volumes, tilt and inversion");
    const session = await startCellsMarble(store), {driver} = session, settings = settingsOf(session);
    expect(await openSettingsFromTitle(session), "Enter on Settings opens the settings panel");
    const text = session.screen();
    expect(text.includes(SETTINGS_TITLE) && !text.includes("M A R B L E"), "the settings panel replaces the title panel");
    expect(fitsScreen(panelArea(session.world, SETTINGS_PANEL), CELLS_SIZE.columns, CELLS_SIZE.rows), "the settings panel fits 80x24");
    expect(["Music volume", "Effects volume", "Tilt sensitivity", "Invert up/down", "Ghost", "Screen shake", "Effects", "Show tips again", "Reset progress", "Back"].every(label => text.includes(label)), "the panel lists every cells setting");
    expect(!shown(session.world, "uiSizeRow") && !shown(session.world, "fullscreenRow") && !text.includes("Menu size") && !text.includes("Fullscreen"), "menu size and fullscreen are hidden on cells");
    expect(focusedSetting(session) === MarbleSetting.MusicVolume, `the panel focuses the music volume (${focusedSetting(session)})`);
    const musicBus = musicBusOf(session);
    expect(near(session.hostCommands.latestBusGainOf(musicBus), DEFAULT_MUSIC_PERCENT / PERCENT_PER_WHOLE, GAIN_TOLERANCE), `the music bus starts at the default volume (${session.hostCommands.latestBusGainOf(musicBus)})`);
    driver.press(Key.Right);
    driver.step();
    expect(settings.musicVolumePercent === RAISED_MUSIC_PERCENT && near(session.hostCommands.latestBusGainOf(musicBus), RAISED_MUSIC_PERCENT / PERCENT_PER_WHOLE, GAIN_TOLERANCE), `Right raises the music bus to ${RAISED_MUSIC_PERCENT}% (${session.hostCommands.latestBusGainOf(musicBus)})`);
    expect(session.screen().includes(`${RAISED_MUSIC_PERCENT}%`), "the music slider shows the new percent");
    driver.press(Key.Left);
    driver.press(Key.A);
    driver.step();
    expect(settings.musicVolumePercent === LOWERED_MUSIC_PERCENT && near(session.hostCommands.latestBusGainOf(musicBus), LOWERED_MUSIC_PERCENT / PERCENT_PER_WHOLE, GAIN_TOLERANCE), "Left and A lower the music bus");
    driver.press(Key.Down);
    expect(focusedSetting(session) === MarbleSetting.EffectsVolume, "Down moves to the effects volume");
    const gainsBefore = session.hostCommands.busGains.length;
    driver.press(Key.Left);
    driver.step();
    const effectsGains = session.hostCommands.busGains.slice(gainsBefore);
    expect(settings.effectsVolumePercent === LOWERED_EFFECTS_PERCENT && effectsGains.length === 1 && effectsGains[0].bus !== musicBus && near(effectsGains[0].gain, LOWERED_EFFECTS_PERCENT / PERCENT_PER_WHOLE, GAIN_TOLERANCE),
        `Left lowers only the effects bus (${JSON.stringify(effectsGains)})`);
    driver.press(Key.S);
    driver.press(Key.Right);
    driver.press(Key.D);
    expect(focusedSetting(session) === MarbleSetting.TiltSensitivity && settings.tiltSensitivityPercent === RAISED_TILT_PERCENT, `S and two Rights raise the tilt sensitivity (${settings.tiltSensitivityPercent})`);
    driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(focusedSetting(session) === MarbleSetting.InvertTilt && settings.invertTiltForward && session.screen().includes("[x] On"), "Enter on Invert turns inversion on");
    driver.press(Key.Right);
    expect(!settings.invertTiltForward, "Right flips inversion back off");
    driver.press(Key.Left);
    expect(settings.invertTiltForward, "Left flips it on again");
    driver.press(Key.Down);
    expect(focusedSetting(session) === MarbleSetting.Ghost && settings.showGhost && session.screen().includes("Ghost"), "Down reaches the ghost row, on by default");
    driver.press(Key.Down);
    expect(focusedSetting(session) === MarbleSetting.ScreenShake, "Down reaches the screen shake row");
    driver.press(Key.Down);
    expect(focusedSetting(session) === MarbleSetting.Effects && settings.fullEffects && session.screen().includes(configOf(session).settingsTexts.fullEffectsText), "Down reaches the effects row, full by default");
    driver.press(Key.Down);
    expect(driver.focusedButton()?.action === MarbleMenuAction.ShowTipsAgain, "Down after the last row reaches Show tips again");
    driver.press(Key.Down);
    expect(driver.focusedButton()?.action === MarbleMenuAction.ResetProgress, "Down again reaches Reset progress");
    driver.press(Key.Down);
    driver.press(Key.Down);
    expect(focusedSetting(session) === MarbleSetting.MusicVolume, "Down past Back wraps to the music volume");
    driver.press(Key.Up);
    expect(driver.focusedButton()?.action === MarbleMenuAction.CloseSettings, "Up wraps to Back");
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(!settingsOpen(session) && driver.onTitle && session.screen().includes("M A R B L E") && driver.focusedButton()?.action === MarbleMenuAction.OpenSettings, "Back returns to the title with Settings focused");
    const saved = await savedDocument(session, store);
    expect(saved?.version === PROGRESS_DOCUMENT.version && saved.data.settings?.musicVolumePercent === LOWERED_MUSIC_PERCENT && saved.data.settings?.invertTiltForward === true, `the settings are saved (${JSON.stringify(saved?.data.settings)})`);
    expect(saved?.data.levels[FIRST_ROLL_ID] !== undefined, "the save keeps the records next to the settings");
    expect(await openSettingsFromTitle(session), "Settings opens again");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(!settingsOpen(session) && driver.onTitle && session.platform.quitCount === NO_QUITS, "Esc closes the settings without quitting the game");
    session.world.stop();
}

async function checkRestartAndTilt(store: MemorySaveDataStore): Promise<void> {
    log("--- the settings survive a restart and drive the tilt");
    const session = await startCellsMarble(store), {driver} = session, settings = settingsOf(session), config = driver.config;
    expect(await driver.titleLoaded(), "the restarted game opens on the title");
    driver.step();
    const musicBus = musicBusOf(session);
    expect(settings.musicVolumePercent === LOWERED_MUSIC_PERCENT && settings.effectsVolumePercent === LOWERED_EFFECTS_PERCENT && settings.tiltSensitivityPercent === RAISED_TILT_PERCENT && settings.invertTiltForward,
        "every saved setting is applied on start");
    expect(near(session.hostCommands.latestBusGainOf(musicBus), LOWERED_MUSIC_PERCENT / PERCENT_PER_WHOLE, GAIN_TOLERANCE), `the music bus starts at the saved volume (${session.hostCommands.latestBusGainOf(musicBus)})`);
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    const fullTilt = config.maxTiltRad * RAISED_TILT_PERCENT / PERCENT_PER_WHOLE;
    const forward = tiltAfterHolding(session, FORWARD_KEYS);
    expect(near(forward.forward, -fullTilt, ANGLE_TOLERANCE_RAD), `W tilts the board back by the scaled maximum when inverted (${forward.forward.toFixed(4)} vs ${(-fullTilt).toFixed(4)})`);
    const right = tiltAfterHolding(session, RIGHT_KEYS);
    expect(near(right.right, fullTilt, ANGLE_TOLERANCE_RAD), `D tilts right by the scaled maximum, never inverted (${right.right.toFixed(4)})`);

    driver.press(Key.Escape);
    driver.settleMenu();
    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    const frozenMs = driver.state.elapsedMs;
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(settingsOpen(session) && driver.state.paused && !shown(session.world, "pausePanel"), "the pause menu opens the settings in place of its panel");
    driver.press(Key.Down);
    driver.press(Key.Down);
    driver.press(Key.Left);
    driver.press(Key.Left);
    driver.press(Key.Down);
    driver.press(Key.Enter);
    expect(settings.tiltSensitivityPercent === DEFAULT_TILT_PERCENT && !settings.invertTiltForward,
        `the tilt sensitivity steps down and inversion turns off (${settings.tiltSensitivityPercent})`);
    expect(driver.state.elapsedMs === frozenMs, "the level stays frozen while the settings are open");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(!settingsOpen(session) && driver.state.paused && shown(session.world, "pausePanel") && driver.focusedButton()?.action === MarbleMenuAction.OpenSettings, "Esc returns to the pause menu on its Settings button");
    driver.press(Key.Escape);
    expect(!driver.state.paused, "Esc again resumes");
    const upright = tiltAfterHolding(session, FORWARD_KEYS);
    expect(near(upright.forward, config.maxTiltRad, ANGLE_TOLERANCE_RAD), `W tilts forward by the plain maximum again (${upright.forward.toFixed(4)})`);
    session.world.stop();
}

async function checkPadAndPointer(): Promise<void> {
    log("--- a pad and a pointer drive the settings too");
    const store = progressStore([], []), session = await startCellsMarble(store), {driver} = session, settings = settingsOf(session);
    await driver.titleLoaded();
    driver.connectPad();
    driver.tapPad(GamepadButton.DPadUp);
    expect(driver.focusedButton()?.action === MarbleMenuAction.OpenSettings, "D-pad up wraps to Settings");
    driver.tapPad(GamepadButton.South);
    driver.settleMenu();
    expect(settingsOpen(session), "A opens the settings");
    driver.tapPad(GamepadButton.DPadRight);
    expect(settings.musicVolumePercent === RAISED_MUSIC_PERCENT, `D-pad right raises the music (${settings.musicVolumePercent})`);
    driver.tapPad(GamepadButton.DPadDown);
    driver.tapPad(GamepadButton.DPadDown);
    driver.tapPad(GamepadButton.DPadDown);
    driver.tapPad(GamepadButton.South);
    expect(settings.invertTiltForward, "A on Invert turns it on");
    driver.tapPad(GamepadButton.East);
    driver.settleMenu();
    expect(!settingsOpen(session) && driver.onTitle, "B closes the settings");

    driver.click(driver.button(MarbleMenuAction.OpenSettings));
    driver.settleMenu();
    expect(settingsOpen(session), "clicking Settings opens the panel");
    driver.click(requireNamed(session.world, "invertTiltValue"));
    expect(!settings.invertTiltForward, "clicking the invert checkbox turns inversion off");
    driver.click(requireNamed(session.world, "invertTiltLabel"));
    expect(settings.invertTiltForward, "clicking the invert label turns it back on");
    const slider = requireNamed(session.world, "effectsVolumeValue");
    driver.clickAt(slider, SLIDER_FIRST_TRACK_COLUMN);
    driver.step();
    const sliderValue = session.world.entityManager.getComponent<UiSlider>(slider, UiSlider)?.value;
    expect(settings.effectsVolumePercent === configOf(session).settingRanges.effectsVolumePercent.min && sliderValue === settings.effectsVolumePercent, `clicking the start of the effects track mutes the effects (${settings.effectsVolumePercent})`);
    driver.click(driver.button(MarbleMenuAction.CloseSettings));
    driver.settleMenu();
    expect(!settingsOpen(session) && driver.onTitle, "clicking Back closes the settings");
    session.world.stop();
}

function configOf(session: MarbleSession): MarbleConfig {
    return session.driver.config;
}

async function checkUiSizeAndFullscreen(): Promise<void> {
    log("--- menu size and fullscreen on a window");
    const session = await startPixelsMarble(progressStore([], [])), {driver, world} = session, settings = settingsOf(session);
    expect(await driver.titleLoaded() && allScaled(session, UNSCALED) && fittedScaleOf(session) === UNSCALED, `the UI starts unscaled at ${PIXEL_SCREEN.columns}x${PIXEL_SCREEN.rows} (${rootScales(session).join(", ")})`);
    expect(await openSettingsFromTitle(session), "the settings open on pixels");
    expect(shown(world, "uiSizeRow") && !shown(world, "fullscreenRow"), "pixels show menu size, and fullscreen stays hidden without a switchable window");
    expect(session.hostCommands.fullscreenRequests.length === 0, "no fullscreen request goes to a host that never reported a window");
    while (focusedSetting(session) !== MarbleSetting.UiSize) driver.press(Key.Down);
    driver.press(Key.Right);
    driver.step();
    expect(settings.uiSizePercent === LARGER_UI_PERCENT && allScaled(session, LARGER_UI_SCALE), `Right enlarges every UI root (${rootScales(session).join(", ")})`);
    driver.press(Key.Right);
    driver.step();
    expect(allScaled(session, LARGER_UI_SCALE) && fittedScaleOf(session) === LARGER_UI_SCALE && world.resources.get(UiDisplaySettings).scale === LARGEST_UI_SIZE_MULTIPLIER,
        `the size stops where 80x24 still fits (${rootScales(session).join(", ")}, fitted ${fittedScaleOf(session)})`);
    driver.press(Key.Left);
    driver.press(Key.Left);
    driver.press(Key.Left);
    driver.step();
    expect(allScaled(session, SMALLER_UI_SCALE) && world.resources.get(UiDisplaySettings).scale === SMALLER_UI_SCALE, `Left shrinks every UI root (${rootScales(session).join(", ")})`);
    driver.press(Key.Escape);
    driver.settleMenu();

    world.resources.get(Input).enqueue({type: "windowState", fullscreen: false, fullscreenSwitchable: true, fullscreenNeedsPlayerAction: false});
    driver.step();
    expect(session.hostCommands.fullscreenRequests.join() === "true", `a switchable window is asked for the saved fullscreen (${session.hostCommands.fullscreenRequests.join()})`);
    expect(await openSettingsFromTitle(session) && shown(world, "fullscreenRow"), "a switchable window shows the fullscreen row");
    driver.click(requireNamed(world, "fullscreenValue"));
    driver.step();
    expect(!settings.fullscreen && session.hostCommands.fullscreenRequests.join() === "true,false", `clicking the fullscreen toggle asks for a window (${session.hostCommands.fullscreenRequests.join()})`);
    world.stop();

    const cells = await startCellsMarble(progressStore([], [])), cellsSettings = settingsOf(cells);
    expect(await openSettingsFromTitle(cells), "the settings open on cells");
    cellsSettings.uiSizePercent = configOf(cells).settingRanges.uiSizePercent.max;
    cells.driver.step();
    expect(allScaled(cells, UNSCALED) && cells.world.resources.tryGet(UiDisplaySettings) === undefined, "cells never scale the UI");
    cells.world.stop();
}

async function checkMigrationAndReset(): Promise<void> {
    log("--- a records-only save migrates, and reset progress asks first");
    const records = {[FIRST_ROLL_ID]: {bestTimeMs: FIRST_ROLL_BEST_MS, fewestFalls: NO_FALLS, bestMedal: MarbleMedal.Silver}};
    const oldText = JSON.stringify({format: SAVE_DOCUMENT_FORMAT, version: RECORDS_ONLY_VERSION, data: {levels: records, unlocked: [LANES_ID]}});
    const store = new MemorySaveDataStore([[PROGRESS_DOCUMENT.key, oldText]]);
    const session = await startCellsMarble(store), {driver} = session, settings = settingsOf(session);
    expect(await driver.titleLoaded(), "the title opens on a records-only save");
    expect(driver.openLevelsPage(), "the Levels page opens");
    const text = session.screen();
    expect(text.includes(`${secondsText(FIRST_ROLL_BEST_MS)} s`) && !driver.isDisabled(driver.button(MarbleMenuAction.StartLevel, 1)), "the old records and unlocks show on the Levels page");
    expect(settings.musicVolumePercent === DEFAULT_MUSIC_PERCENT && !settings.invertTiltForward, "the settings start at their defaults");
    expect(await openSettingsFromTitle(session), "the settings open");
    driver.press(Key.Right);
    const migrated = await savedDocument(session, store);
    expect(migrated?.version === PROGRESS_DOCUMENT.version && migrated.data.levels[FIRST_ROLL_ID] !== undefined && migrated.data.unlocked.includes(LANES_ID) && migrated.data.settings?.musicVolumePercent === RAISED_MUSIC_PERCENT,
        `changing a setting saves the new version with the old records (${JSON.stringify(migrated)})`);

    while (driver.focusedButton()?.action !== MarbleMenuAction.ResetProgress) driver.press(Key.Down);
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(shown(session.world, "resetConfirmPanel") && driver.focusedButton()?.action === MarbleMenuAction.CancelReset, "Reset progress asks first, with Cancel focused");
    driver.press(Key.Enter);
    driver.settleMenu();
    expect(!shown(session.world, "resetConfirmPanel") && settingsOpen(session) && driver.focusedButton()?.action === MarbleMenuAction.ResetProgress, "Cancel closes the question");
    expect((await savedDocument(session, store))?.data.levels[FIRST_ROLL_ID] !== undefined, "cancelling keeps the records");
    driver.press(Key.Enter);
    driver.settleMenu();
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(!shown(session.world, "resetConfirmPanel") && settingsOpen(session), "Esc cancels the question and keeps the settings open");
    driver.press(Key.Enter);
    driver.settleMenu();
    driver.press(Key.Left);
    expect(driver.focusedButton()?.action === MarbleMenuAction.ConfirmReset, "Left moves to Reset");
    driver.press(Key.Enter);
    driver.settleMenu();
    const reset = await savedDocument(session, store);
    expect(reset !== undefined && Object.keys(reset.data.levels).length === 0 && reset.data.unlocked.length === 0 && reset.data.settings?.musicVolumePercent === RAISED_MUSIC_PERCENT,
        `confirming clears records and unlocks and keeps the settings (${JSON.stringify(reset?.data)})`);
    expect(session.screen().includes(configOf(session).settingsTexts.progressResetText), "the panel says the progress was reset");
    driver.press(Key.Escape);
    driver.settleMenu();
    expect(driver.openLevelsPage(), "the Levels page opens after the reset");
    const title = session.screen();
    expect(driver.onTitle && title.includes(configOf(session).title.lockedText) && driver.isDisabled(driver.button(MarbleMenuAction.StartLevel, 1)) && !title.includes(`${secondsText(FIRST_ROLL_BEST_MS)} s`), "the title shows the reset progress");
    session.world.stop();
}

async function main(): Promise<void> {
    const store = progressStore([record(FIRST_ROLL_ID, FIRST_ROLL_BEST_MS, NO_FALLS)], [LANES_ID]);
    await checkKeysOnTitle(store);
    await checkRestartAndTilt(store);
    await checkPadAndPointer();
    await checkUiSizeAndFullscreen();
    await checkMigrationAndReset();
    finishMarbleTest("marble settings");
}

void main();
