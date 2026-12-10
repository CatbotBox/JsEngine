import {readFileSync} from "fs";
import {join} from "path";
import {App, EntityQuery} from "../../../src/engine/core";
import type {Entity} from "../../../src/engine/core";
import {GamepadButton, Key, NO_MODIFIERS, PointerButton} from "../../../src/engine/input";
import {MASTER_BUS_INDEX} from "../../../src/engine/audio";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import {Parent} from "../../../src/engine/translation";
import {formatHudText, NOT_IN_TREE, UiFocus, UiRect, UiTreeIndex} from "../../../src/engine/ui";
import type {HudValues} from "../../../src/engine/ui";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {startCellsDemo, TANKS_PROJECT} from "../../support/demoProjects";
import {TerminalScreen} from "../../support/terminalScreen";
import {projectPlatform, TanksDriver} from "../../support/tanks/tanksDriver";
import {TankSoundLog} from "../../support/tanks/tankSoundLog";
import {insertSaveData} from "../../support/tanks/tanksSaves";
import {TanksConfig, TanksPhase} from "../../../demo/tanks/generated/config";
import type {HintText, TanksControlHints} from "../../../demo/tanks/generated/config";
import {TanksMenuAction} from "../../../demo/tanks/scripts/ui/menu/menuComponents";
import {TanksSetting, TanksSettingValue} from "../../../demo/tanks/scripts/ui/settings/settingsComponents";
import {SETTINGS_DOCUMENT, TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";

const FRAMES_PER_SECOND = 60;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const SETTLE_FRAMES = 5;
const EXTRA_FRAMES = 2;
const TITLE_FRAMES = 30;
const MAX_SCENE_FRAMES = 2 * FRAMES_PER_SECOND;
const MAX_MENU_PRESSES = 10;
const HALF = 0.5;
const VALUE_TOLERANCE = 1e-6;
const SETTINGS_HEADING = "S E T T I N G S";
const PAUSE_HEADING = "P A U S E D";
const LOGO_FIRST_LINE = 0;
const TOP_LEFT_CORNER = "╔";
const BOTTOM_LEFT_CORNER = "╚";
const NOT_FOUND = -1;
const MASTER_FIELD = "masterVolume";
const MUSIC_FIELD = "music.volume";
const SOUNDS_FIELD = "sounds.volume";
const SHAKE_FIELD = "feel.shakeScale";
const OLD_SHAKE_FIELD = "feel.ownDeathShake.amplitudeUnits";
const OLD_SHAKE_UNITS = 2.25;
const RUMBLE_FIELD = "feel.rumble";
const CONTROLS_FIELD = "hud.showControls";
const LOWERED_MASTER = 0.9;
const RAISED_MUSIC = 0.55;
const LOWERED_MASTER_BY_PAD = 0.95;
const RAISED_SHAKE = 1.25;
const OUT_OF_RANGE_VOLUME = 5;
const SAVED_SOUNDS = 0.4;
const INVALID_ENTRIES = 3;
const SETTING_ROWS = 6;
const BACK_BUTTON = "BACK";
const RESET_BUTTON = "RESET TO DEFAULTS";
const IGNORED_WARNING = "ignores the saved setting";
const CONFIG_ASSET = join(__dirname, "..", "..", "..", "demo", "tanks", "assets", "config.asset.json");

interface ShippedVolumes {
    readonly masterVolume: number;
    readonly music: {readonly volume: number};
}

const SHIPPED: ShippedVolumes = JSON.parse(readFileSync(CONFIG_ASSET, "utf8")).fields;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const warnings: string[] = [];
const recorder: Console = Object.create(originalConsole);
recorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
recorder.warn = (...data: unknown[]) => warnings.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(recorder);

function closeTo(value: unknown, expected: number): boolean {
    return typeof value === "number" && Math.abs(value - expected) < VALUE_TOLERANCE;
}

function storeWith(settings: Record<string, unknown>): MemorySaveDataStore {
    return new MemorySaveDataStore([
        [TIPS_DOCUMENT.key, saveDocumentText(TIPS_DOCUMENT.version, {seen: true})],
        [SETTINGS_DOCUMENT.key, saveDocumentText(SETTINGS_DOCUMENT.version, settings)],
    ]);
}

function keyHints(hints: TanksControlHints): HudValues {
    return Object.fromEntries((Object.entries(hints) as [string, HintText][]).map(([action, hint]) => [action, hint.keys]));
}

class SettingsGame {
    public readonly sounds = new TankSoundLog();

    public constructor(public readonly driver: TanksDriver, public readonly store: MemorySaveDataStore, public readonly saveData: SaveData) {
        this.sounds.install(driver.world);
    }

    public get config(): TanksConfig {
        return this.driver.config;
    }

    public shows(text: string): boolean {
        return this.driver.screenText().includes(text);
    }

    public rows(): string[] {
        return this.driver.screenText().split("\n");
    }

    public async tap(key: Key): Promise<void> {
        this.driver.tap(key);
        await this.driver.step(EXTRA_FRAMES);
    }

    public async tapPad(button: GamepadButton): Promise<void> {
        this.driver.tapPad(button);
        await this.driver.step(EXTRA_FRAMES);
    }

    public async focus(action: TanksMenuAction, down: () => Promise<void>): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.driver.focusedAction() !== action; press++) await down();
        return this.driver.focusedAction() === action;
    }

    public focusedField(): string | undefined {
        const world = this.driver.world, entityManager = world.entityManager;
        let node: Entity | undefined = world.resources.getOrCreate(UiFocus).focused;
        for (; node !== undefined && entityManager.exists(node); node = entityManager.getComponent<Parent>(node, Parent)?.entity) {
            const setting = entityManager.getComponent<TanksSetting>(node, TanksSetting);
            if (setting !== undefined) return setting.field;
        }
        return undefined;
    }

    public async focusField(field: string, down: () => Promise<void>): Promise<boolean> {
        for (let press = 0; press < MAX_MENU_PRESSES && this.focusedField() !== field; press++) await down();
        return this.focusedField() === field;
    }

    public valueEntityOf(field: string): Entity | undefined {
        const world = this.driver.world, entityManager = world.entityManager;
        let found: Entity | undefined;
        const query = new EntityQuery(world, [TanksSettingValue, Parent]);
        query.stream({read: {parent: Parent}}, {includeEntity: true}).forEach(({entity, parent}) => {
            if (entityManager.getComponent<TanksSetting>(parent.entity, TanksSetting)?.field === field) found = entity;
        });
        query.dispose();
        return found;
    }

    public async clickOn(entity: Entity): Promise<void> {
        const world = this.driver.world, rect = world.entityManager.getComponent<UiRect>(entity, UiRect);
        const tree = world.resources.get(UiTreeIndex), node = tree.indexOf(entity);
        if (rect === undefined || node === NOT_IN_TREE) throw new Error(`${world.entityManager.nameOf(entity)} is not laid out`);
        const scale = tree.rootScaleOf(node), x = (rect.x + rect.width * HALF) * scale, y = (rect.y + rect.height * HALF) * scale;
        const input = this.driver.input;
        input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        await this.driver.step();
        input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        await this.driver.step(EXTRA_FRAMES);
    }

    public async saved(): Promise<Map<string, unknown>> {
        await this.saveData.flush();
        const reopened = await SaveData.open(this.store);
        return reopened.load(SETTINGS_DOCUMENT);
    }

    public stop(): void {
        this.driver.world.stop();
    }
}

async function startGame(store: MemorySaveDataStore): Promise<SettingsGame> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE), world = new App({platform: projectPlatform()}).createDebugWorld();
    const saveData = await insertSaveData(world, store);
    await startCellsDemo(world, new AnsiCellPresenter(terminal), TANKS_PROJECT);
    const game = new SettingsGame(new TanksDriver(world, terminal, new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows)), store, saveData);
    await game.driver.step(TITLE_FRAMES);
    return game;
}

async function openFromTitle(game: SettingsGame): Promise<boolean> {
    const focused = await game.focus(TanksMenuAction.Settings, () => game.tap(Key.Down));
    await game.tap(Key.Enter);
    await game.driver.step(SETTLE_FRAMES);
    return focused && game.shows(SETTINGS_HEADING);
}

async function checkTitleKeyboardAndPersistence(): Promise<void> {
    log("--- SETTINGS on the title: keys change volumes and toggles, Esc returns, and the values survive a restart");
    const store = new MemorySaveDataStore([[TIPS_DOCUMENT.key, saveDocumentText(TIPS_DOCUMENT.version, {seen: true})]]);
    const game = await startGame(store), config = game.config, logo = config.hud.title.logoLines[LOGO_FIRST_LINE].trim();
    expect(await openFromTitle(game) && !game.shows(logo) && game.focusedField() === MASTER_FIELD,
        "Enter on SETTINGS opens the menu over a hidden title panel with master volume focused");
    const gainsBefore = game.sounds.busGainCount();
    await game.tap(Key.Left);
    await game.tap(Key.Left);
    const masterGains = game.sounds.busGainsSince(gainsBefore);
    expect(closeTo(config.masterVolume, LOWERED_MASTER) && masterGains.some(gain => gain.bus === MASTER_BUS_INDEX && closeTo(gain.gain, LOWERED_MASTER)),
        `Left twice lowers the master volume to ${LOWERED_MASTER} and the master bus gain follows (${JSON.stringify(masterGains)})`);
    expect(await game.focusField(MUSIC_FIELD, () => game.tap(Key.Down)), "Down moves to the music volume");
    const musicBefore = game.sounds.busGainCount();
    await game.tap(Key.Right);
    const musicGains = game.sounds.busGainsSince(musicBefore);
    expect(closeTo(config.music.volume, RAISED_MUSIC) && musicGains.some(gain => gain.bus !== MASTER_BUS_INDEX && closeTo(gain.gain, RAISED_MUSIC)),
        `Right raises the music volume to ${RAISED_MUSIC} and its bus gain follows (${JSON.stringify(musicGains)})`);
    expect(await game.focusField(RUMBLE_FIELD, () => game.tap(Key.Down)), "Down reaches pad rumble");
    await game.tap(Key.Enter);
    expect(!config.feel.rumble, "Enter turns pad rumble off");
    const controlsToggle = game.valueEntityOf(CONTROLS_FIELD);
    if (controlsToggle !== undefined) await game.clickOn(controlsToggle);
    expect(controlsToggle !== undefined && !config.hud.showControls, "a mouse click on the HUD controls switch turns it off");
    await game.tap(Key.Escape);
    await game.driver.step(SETTLE_FRAMES);
    expect(!game.shows(SETTINGS_HEADING) && game.shows(logo) && game.driver.focusedAction() === TanksMenuAction.Settings && game.driver.state.phase === TanksPhase.Title,
        "Esc closes the settings, shows the title again with SETTINGS focused, and stays on the title");
    const saved = await game.saved();
    expect(closeTo(saved.get(MASTER_FIELD), LOWERED_MASTER) && closeTo(saved.get(MUSIC_FIELD), RAISED_MUSIC) && saved.get(RUMBLE_FIELD) === false && saved.get(CONTROLS_FIELD) === false,
        `the settings document holds each changed field (${JSON.stringify([...saved])})`);
    game.stop();

    const again = await startGame(store), loaded = again.config;
    expect(closeTo(loaded.masterVolume, LOWERED_MASTER) && closeTo(loaded.music.volume, RAISED_MUSIC) && !loaded.feel.rumble && !loaded.hud.showControls,
        "after a world restart the saved values are applied at start");
    expect(await openFromTitle(again), "the settings open again");
    const resetFocused = await again.focus(TanksMenuAction.ResetSettings, () => again.tap(Key.Down));
    await again.tap(Key.Enter);
    const defaults = await again.saved();
    expect(resetFocused && closeTo(again.config.masterVolume, SHIPPED.masterVolume) && closeTo(again.config.music.volume, SHIPPED.music.volume) && again.config.feel.rumble && again.config.hud.showControls
        && defaults.size === 0 && !again.store.texts.has(SETTINGS_DOCUMENT.key),
    `RESET TO DEFAULTS restores the config's values (master ${again.config.masterVolume}) and forgets the saved document`);
    const backFocused = await again.focus(TanksMenuAction.CloseSettings, () => again.tap(Key.Down));
    await again.tap(Key.Enter);
    await again.driver.step(SETTLE_FRAMES);
    expect(backFocused && !again.shows(SETTINGS_HEADING) && again.driver.focusedAction() === TanksMenuAction.Settings, "BACK returns to the title");
    again.stop();
}

async function checkInvalidEntriesDropped(): Promise<void> {
    log("--- invalid saved settings are dropped, valid ones applied");
    const warningsBefore = warnings.length, errorsBefore = errors.length;
    const game = await startGame(storeWith({[MASTER_FIELD]: OUT_OF_RANGE_VOLUME, [MUSIC_FIELD]: "loud", "bogus.field": true, [SOUNDS_FIELD]: SAVED_SOUNDS, [RUMBLE_FIELD]: false}));
    const config = game.config, ignored = warnings.slice(warningsBefore).filter(text => text.includes(IGNORED_WARNING));
    expect(closeTo(config.masterVolume, SHIPPED.masterVolume) && closeTo(config.music.volume, SHIPPED.music.volume) && closeTo(config.sounds.volume, SAVED_SOUNDS) && !config.feel.rumble,
        `the in-range volume and the on/off value apply; the out-of-range, mistyped and unknown entries do not (master ${config.masterVolume}, music ${config.music.volume})`);
    expect(ignored.length === INVALID_ENTRIES && errors.length === errorsBefore, `each invalid entry warns once (${ignored.length}) and nothing errors`);
    game.stop();
}

async function checkOldShakeSettingMigrated(): Promise<void> {
    log("--- a screen shake saved before the shake scale becomes the matching shake scale");
    const warningsBefore = warnings.length;
    const game = await startGame(storeWith({[OLD_SHAKE_FIELD]: OLD_SHAKE_UNITS}));
    const config = game.config, shippedUnits = config.feel.ownDeathShake.amplitudeUnits, expected = OLD_SHAKE_UNITS / shippedUnits, saved = await game.saved();
    const ignored = warnings.slice(warningsBefore).filter(text => text.includes(IGNORED_WARNING));
    expect(closeTo(config.feel.shakeScale, expected) && closeTo(config.feel.ownDeathShake.amplitudeUnits * config.feel.shakeScale, OLD_SHAKE_UNITS) && ignored.length === 0,
        `the old own-death shake of ${OLD_SHAKE_UNITS} units becomes a shake scale of ${config.feel.shakeScale}, the same shake on death, with no warning`);
    expect(closeTo(saved.get(SHAKE_FIELD), expected) && !saved.has(OLD_SHAKE_FIELD), `the settings document now holds ${SHAKE_FIELD} instead (${JSON.stringify([...saved])})`);
    game.stop();
}

async function checkPausePadOnly(): Promise<void> {
    log("--- SETTINGS in the pause menu with the pad alone");
    const game = await startGame(storeWith({})), driver = game.driver, config = game.config;
    driver.connectPad();
    await game.focus(TanksMenuAction.Play, () => game.tapPad(GamepadButton.DPadUp));
    driver.tapPad(GamepadButton.South);
    const started = await driver.runUntil(() => driver.state.phase === TanksPhase.Playing && driver.ownTank() !== undefined, MAX_SCENE_FRAMES);
    await driver.step(SETTLE_FRAMES);
    await game.tapPad(GamepadButton.Start);
    const settingsFocused = await game.focus(TanksMenuAction.Settings, () => game.tapPad(GamepadButton.DPadDown));
    await game.tapPad(GamepadButton.South);
    await driver.step(SETTLE_FRAMES);
    expect(started && settingsFocused && game.shows(SETTINGS_HEADING) && !game.shows(PAUSE_HEADING) && driver.state.paused,
        "Start pauses, the d-pad reaches SETTINGS and South opens it in place of the pause panel, still paused");
    await game.tapPad(GamepadButton.DPadLeft);
    expect(closeTo(config.masterVolume, LOWERED_MASTER_BY_PAD), `d-pad Left lowers the master volume to ${LOWERED_MASTER_BY_PAD}`);
    const shakeFocused = await game.focusField(SHAKE_FIELD, () => game.tapPad(GamepadButton.DPadDown));
    await game.tapPad(GamepadButton.DPadRight);
    expect(shakeFocused && closeTo(config.feel.shakeScale, RAISED_SHAKE), `d-pad Right raises the screen shake to ${RAISED_SHAKE}`);
    const rumbleFocused = await game.focusField(RUMBLE_FIELD, () => game.tapPad(GamepadButton.DPadDown));
    await game.tapPad(GamepadButton.South);
    expect(rumbleFocused && !config.feel.rumble, "South switches pad rumble off");
    await game.tapPad(GamepadButton.East);
    await driver.step(SETTLE_FRAMES);
    expect(!game.shows(SETTINGS_HEADING) && game.shows(PAUSE_HEADING) && driver.focusedAction() === TanksMenuAction.Settings && driver.state.paused,
        "East returns to the pause menu with SETTINGS focused, still paused");
    await game.tapPad(GamepadButton.East);
    await driver.step(SETTLE_FRAMES);
    expect(!game.shows(PAUSE_HEADING) && !driver.state.paused, "a second East resumes the stage");
    const saved = await game.saved();
    expect(closeTo(saved.get(SHAKE_FIELD), RAISED_SHAKE) && saved.get(RUMBLE_FIELD) === false, "the pad's changes are saved");
    game.stop();
}

function panelRows(rows: readonly string[]): {top: number, bottom: number} {
    const top = rows.findIndex(row => row.includes(TOP_LEFT_CORNER));
    const bottom = rows.findIndex((row, index) => index > top && row.includes(BOTTOM_LEFT_CORNER));
    return {top, bottom};
}

async function checkFitsSmallTerminal(): Promise<void> {
    log("--- the title and the settings menu fit 80x24");
    const game = await startGame(storeWith({})), config = game.config;
    const titleRows = game.rows(), title = panelRows(titleRows);
    expect(title.top !== NOT_FOUND && title.bottom !== NOT_FOUND && game.shows("SETTINGS") && game.shows("QUIT") && game.shows("CO-OP"),
        `the 80x24 title shows its whole panel with the CO-OP and SETTINGS rows (rows ${title.top}-${title.bottom})`);
    await openFromTitle(game);
    const rows = game.rows(), panel = panelRows(rows);
    const labels = [SETTINGS_HEADING, "master volume", "music volume", "sound volume", "screen shake", "pad rumble", "HUD controls", RESET_BUTTON, BACK_BUTTON,
        formatHudText(config.hud.settingsHintFormat, keyHints(config.hud.hints))];
    const missing = labels.filter(text => !game.shows(text));
    expect(panel.top !== NOT_FOUND && panel.bottom !== NOT_FOUND && panel.bottom < TERMINAL_SIZE.rows && missing.length === 0 && rows.every(row => row.length <= TERMINAL_SIZE.columns),
        `the 80x24 settings panel shows its ${SETTING_ROWS} rows, both buttons and the hint inside its border (missing: ${missing.join(" | ") || "none"})`);
    game.stop();
}

async function main(): Promise<void> {
    await checkTitleKeyboardAndPersistence();
    await checkInvalidEntriesDropped();
    await checkOldShakeSettingMigrated();
    await checkPausePadOnly();
    await checkFitsSmallTerminal();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(recorder);
    if (failures > 0) {
        console.error(`${failures} tanks settings integration failures`);
        process.exit(1);
    }
    log("tanks settings integration test OK");
    process.exit(0);
}

void main();
