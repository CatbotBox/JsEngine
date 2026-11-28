import {createHash} from "crypto";
import {App, EntityQuery} from "../src/engine/core";
import type {DebugWorld, Entity} from "../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../src/engine/testing/memoryPlatform";
import {Input, Key, keyForCharacter, NO_MODIFIERS, PointerButton} from "../src/engine/input";
import type {Modifiers} from "../src/engine/input";
import {consoleOverride} from "../src/engine/debugging";
import {originalConsole} from "../src/engine/debugging/originalConsole";
import {Parent} from "../src/engine/translation";
import {NOT_IN_TREE, UI_GLYPH_SOURCES, UiDisplaySettings, UiFocus, UiRect, UiScaleSnapping, UiScroll, UiState, UiText, UiTextField, UiToggle, UiTreeIndex} from "../src/engine/ui";
import type {UiGlyphSourceKind} from "../src/engine/ui";
import {FULL_COVERAGE} from "../src/engine/rendering/text/glyphSource";
import type {GlyphSource} from "../src/engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../src/engine/rendering/text/hostGlyphSource";
import {MemoryPixelPresenter} from "../src/backends/pixels";
import type {PixelPresenterSize} from "../src/backends/pixels";
import {AnsiCellPresenter, nodePlatform} from "../src/hosts/terminal";
import {TerminalScreen} from "./support/terminalScreen";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "./support/demoProjects";
import {seededSwarmFiles} from "./support/demoFrameHashLaunch";
import {pendingWorkSettled} from "./support/demoFrameHashScripts";
import {SwarmHud, SwarmSetting, SwarmSettingAction, SwarmSettingButton, SwarmSettingsMenu, SwarmSettingValue} from "../demo/swarm/components";
import {SwarmConfig} from "../demo/swarm/config";
import {SwarmPhase, SwarmState} from "../demo/swarm/resources";
import {roundToDecimals} from "../demo/swarm/settingPath";

const SEED = 20261113;
const FRAME_MS = 1000 / 60;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const SETTLE_FRAMES = 3;
const KEEP_LAST_FRAME = 1;
const HALF = 0.5;
const WHEEL_DOWN = -1;
const MAX_WHEEL_NOTCHES = 20;
const LIVES_FIELD = "ship.startLives";
const SEED_FIELD = "randomSeed";
const PILOT_FIELD = "pilotName";
const JITTER_FIELD = "waves.enemySpeedJitterFraction";
const UI_SCALE_FIELD = "uiScale";
const SMOOTH_TEXT_FIELD = "smoothText";
const LIVES_LABEL = "start lives";
const MENU_TITLE = "S E T T I N G S";
const TITLE_BUTTON_TEXT = "SETTINGS";
const ADDED_LIVES = 2;
const SINGLE_MENU = 1;
const QUIT_ONCE = 1;
const FIXED_SEED = 42;
const FRACTIONAL_SEED = "1.5";
const NEW_PILOT = "MAV";
const NOT_A_NUMBER = "abc";
const MAX_TABS = 40;
const UNSET_TEXT = "";
const SCALED_UI = 1.5;
const RAISED_UI_SCALE = 1.75;
const LOWERED_UI_SCALE = 1.25;
const UI_SCALE_DECIMALS = 2;
const SCALED_UNIT_WIDTH_PX = 12;
const HUD_ROOTS_ON_TITLE = 3;
const SETTINGS_ROOTS_WITH_MENU = 2;
const ROOTS_ON_TITLE_WITH_MENU = HUD_ROOTS_ON_TITLE + SETTINGS_ROOTS_WITH_MENU;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(errorRecorder);

interface DrivenBackend {
    readonly label: string;
    readonly world: DebugWorld;
    readonly platform: MemoryPlatform;
    readonly afterStep: () => void;
    frameDigest(): string;
    screenText(): string | undefined;
}

interface PointerPosition {
    readonly x: number;
    readonly y: number;
}

class SolidGlyphSource implements GlyphSource {
    public requests = 0;

    public coverage(_codePoint: number, widthPx: number, heightPx: number): Uint8Array {
        this.requests++;
        return new Uint8Array(widthPx * heightPx).fill(FULL_COVERAGE);
    }
}

interface WatchedValues {
    readonly startLives: number;
    readonly jitter: number;
    readonly randomSeed: number | undefined;
}

class SettingsDriver {
    private readonly input: Input;
    private readonly menus: EntityQuery<[typeof SwarmSettingsMenu]>;
    private readonly buttons: EntityQuery<[typeof SwarmSettingButton]>;
    private readonly values: EntityQuery<[typeof SwarmSettingValue]>;
    private readonly settings: EntityQuery<[typeof SwarmSetting]>;
    private readonly scrolls: EntityQuery<[typeof UiScroll]>;
    private readonly huds: EntityQuery<[typeof SwarmHud]>;
    private readonly displaySettings: EntityQuery<[typeof UiDisplaySettings]>;

    public constructor(private readonly backend: DrivenBackend) {
        const world = backend.world;
        this.input = world.resources.getOrCreate(Input);
        this.menus = new EntityQuery(world, [SwarmSettingsMenu]);
        this.buttons = new EntityQuery(world, [SwarmSettingButton]);
        this.values = new EntityQuery(world, [SwarmSettingValue]);
        this.settings = new EntityQuery(world, [SwarmSetting]);
        this.scrolls = new EntityQuery(world, [UiScroll]);
        this.huds = new EntityQuery(world, [SwarmHud]);
        this.displaySettings = new EntityQuery(world, [UiDisplaySettings]);
    }

    public get world(): DebugWorld {
        return this.backend.world;
    }

    public step(frames: number = 1): void {
        for (let frame = 0; frame < frames; frame++) {
            this.world.step(FRAME_MS);
            this.backend.afterStep();
        }
    }

    public tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...modifiers});
        this.input.enqueue({type: "keyUp", key, ...modifiers});
        this.step(SETTLE_FRAMES);
    }

    public type(text: string): void {
        for (const character of text) {
            const typed = keyForCharacter(character);
            if (typed !== undefined) this.input.enqueue({type: "keyDown", key: typed.key, repeat: false, ...NO_MODIFIERS, shift: typed.shift});
            this.input.enqueue({type: "text", text: character});
            if (typed !== undefined) this.input.enqueue({type: "keyUp", key: typed.key, ...NO_MODIFIERS, shift: typed.shift});
        }
        this.step(SETTLE_FRAMES);
    }

    public tabTo(entity: Entity, modifiers: Modifiers = NO_MODIFIERS): void {
        for (let tab = 0; tab < MAX_TABS && this.focused() !== entity; tab++) this.tap(Key.Tab, modifiers);
    }

    public fieldText(entity: Entity): string {
        return this.world.entityManager.getComponent<UiTextField>(entity, UiTextField)?.text ?? "";
    }

    public focused(): Entity {
        return this.world.resources.get(UiFocus).focused;
    }

    public focusVisible(): boolean {
        return this.world.resources.get(UiFocus).focusVisible;
    }

    public nameOf(entity: Entity): string {
        return this.world.entityManager.nameOf(entity) ?? `#${entity}`;
    }

    public menuOpen(): boolean {
        return this.menus.hasEntity();
    }

    public menuCount(): number {
        return this.menus.enabledEntityCount();
    }

    public click(entity: Entity): void {
        const {x, y} = this.pointerAt(entity);
        this.input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        this.step();
        this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        this.step(SETTLE_FRAMES);
    }

    public wheelOver(entity: Entity, delta: number): void {
        const {x, y} = this.pointerAt(entity);
        this.input.enqueue({type: "wheel", delta, x, y, ...NO_MODIFIERS});
        this.step();
    }

    public button(action: SwarmSettingAction, field?: string): Entity {
        const found: Entity[] = [];
        this.buttons.stream({read: {button: SwarmSettingButton}}, {includeEntity: true}).forEach(({entity, button}) => {
            if (button.action === action && (field === undefined || this.settingOf(entity)?.field === field)) found.push(entity);
        });
        if (found.length !== 1) throw new Error(`expected one ${action} button${field === undefined ? "" : ` for ${field}`}, found ${found.length}`);
        return found[0];
    }

    public scrollRegion(): Entity {
        const found: Entity[] = [];
        this.scrolls.stream({read: {scroll: UiScroll}}, {includeEntity: true}).forEach(({entity}) => found.push(entity));
        if (found.length !== 1) throw new Error(`expected one scroll region, found ${found.length}`);
        return found[0];
    }

    public row(field: string): Entity {
        const found: Entity[] = [];
        this.settings.stream({read: {setting: SwarmSetting}}, {includeEntity: true}).forEach(({entity, setting}) => {
            if (setting.field === field) found.push(entity);
        });
        if (found.length !== 1) throw new Error(`expected one row for ${field}, found ${found.length}`);
        return found[0];
    }

    public rootScales(): number[] {
        return [...this.world.resources.get(UiTreeIndex).rootScales];
    }

    public glyphSource(): UiGlyphSourceKind | undefined {
        return this.displaySettings.tryGetSingleton({settings: UiDisplaySettings})?.settings.glyphSource;
    }

    public lastRow(): Entity {
        let last: Entity | undefined;
        this.settings.stream({read: {setting: SwarmSetting}}, {includeEntity: true}).forEach(({entity}) => {
            if (last === undefined || this.rectOf(entity).y > this.rectOf(last).y) last = entity;
        });
        if (last === undefined) throw new Error("the settings menu has no rows");
        return last;
    }

    public valueOf(field: string): Entity {
        const found: Entity[] = [];
        this.values.stream({read: {value: SwarmSettingValue}}, {includeEntity: true}).forEach(({entity}) => {
            if (this.settingOf(entity)?.field === field) found.push(entity);
        });
        if (found.length !== 1) throw new Error(`expected one value for ${field}, found ${found.length}`);
        return found[0];
    }

    public shownValue(field: string): string {
        const entity = this.valueOf(field), entityManager = this.world.entityManager;
        const shown = entityManager.getComponent<UiTextField>(entity, UiTextField)?.text ?? entityManager.getComponent<UiText>(entity, UiText)?.text;
        if (shown === undefined) throw new Error(`no value text for ${field}`);
        return shown;
    }

    public toggleOn(field: string): boolean {
        const toggle = this.world.entityManager.getComponent<UiToggle>(this.valueOf(field), UiToggle);
        if (toggle === undefined) throw new Error(`the ${field} value is no UiToggle`);
        return toggle.on;
    }

    public hudStatus(): string {
        let status = "";
        this.huds.stream({read: {hud: SwarmHud}}).forEach(({hud}) => {
            status = this.world.entityManager.getComponent<UiText>(hud.status, UiText)?.text ?? "";
        });
        return status;
    }

    public hudShown(): boolean {
        let shown = false;
        this.huds.stream({read: {hud: SwarmHud}}).forEach(({hud}) => {
            shown = this.world.entityManager.isEnabled(hud.hud);
        });
        return shown;
    }

    public fullyVisible(entity: Entity): boolean {
        const rect = this.rectOf(entity);
        return rect.y >= rect.clipTop && rect.y + rect.height <= rect.clipBottom && rect.height > 0;
    }

    public settingOf(entity: Entity): SwarmSetting | undefined {
        const entityManager = this.world.entityManager;
        for (let node: Entity | undefined = entity; node !== undefined; node = entityManager.getComponent<Parent>(node, Parent)?.entity) {
            const setting = entityManager.getComponent<SwarmSetting>(node, SwarmSetting);
            if (setting !== undefined) return setting;
        }
        return undefined;
    }

    private rectOf(entity: Entity): UiRect {
        const rect = this.world.entityManager.getComponent<UiRect>(entity, UiRect);
        if (rect === undefined) throw new Error(`${this.world.entityManager.nameOf(entity)} has no UiRect`);
        return rect;
    }

    private rootScaleOf(entity: Entity): number {
        const tree = this.world.resources.get(UiTreeIndex);
        const node = tree.indexOf(entity);
        if (node === NOT_IN_TREE) throw new Error(`${this.world.entityManager.nameOf(entity)} is in no UI tree`);
        return tree.rootScaleOf(node);
    }

    private pointerAt(entity: Entity): PointerPosition {
        const rect = this.rectOf(entity), scale = this.rootScaleOf(entity);
        const left = Math.max(rect.x, rect.clipLeft), right = Math.min(rect.x + rect.width, rect.clipRight);
        const top = Math.max(rect.y, rect.clipTop), bottom = Math.min(rect.y + rect.height, rect.clipBottom);
        return {x: (left + right) * HALF * scale, y: (top + bottom) * HALF * scale};
    }
}

function watchedValues(config: SwarmConfig): WatchedValues {
    return {startLives: config.ship.startLives, jitter: config.waves.enemySpeedJitterFraction, randomSeed: config.randomSeed};
}

function screenLineWith(text: string | undefined, label: string): string {
    return text?.split("\n").find(line => line.includes(label)) ?? "";
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED)});
}

async function exerciseKeyboardOnly(driver: SettingsDriver, backend: DrivenBackend, isCells: boolean): Promise<void> {
    const world = backend.world;
    const config = world.resources.get(SwarmConfig);
    const state = world.resources.get(SwarmState);
    const hudShown = driver.hudShown();

    driver.tap(Key.O);
    const firstButton = driver.button(SwarmSettingAction.Decrease, LIVES_FIELD);
    expect(driver.menuOpen() && driver.focused() === firstButton && driver.focusVisible(),
        `${backend.label}: O opens the menu with the first row's button focused and its ring shown (${driver.nameOf(driver.focused())})`);

    const ringOnFirst = backend.frameDigest();
    driver.tap(Key.Tab);
    expect(hudShown && driver.hudShown(), `${backend.label}: Tab moves focus instead of hiding the HUD`);
    const increase = driver.button(SwarmSettingAction.Increase, LIVES_FIELD);
    expect(driver.focused() === increase && world.entityManager.getComponent<UiState>(increase, UiState)?.focusVisible === true,
        `${backend.label}: Tab reaches the lives + button and draws its ring (${driver.nameOf(driver.focused())})`);
    if (!isCells) expect(backend.frameDigest() !== ringOnFirst, `${backend.label}: the focus ring moves with focus`);

    const livesBefore = config.ship.startLives;
    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    expect(config.ship.startLives === livesBefore + 1 && driver.shownValue(LIVES_FIELD) === String(livesBefore + 1),
        `${backend.label}: Enter on the focused + raises the lives (${livesBefore} -> ${config.ship.startLives}, shown ${driver.shownValue(LIVES_FIELD)})`);
    expect(state.phase === SwarmPhase.Title && driver.menuOpen(), `${backend.label}: the Enter the menu used does not start a game (${state.phase})`);

    driver.tap(Key.Tab, SHIFT);
    expect(driver.focused() === driver.button(SwarmSettingAction.Decrease, LIVES_FIELD), `${backend.label}: Shift+Tab moves back to the lives - button (${driver.nameOf(driver.focused())})`);
    driver.tap(Key.Space);
    expect(config.ship.startLives === livesBefore, `${backend.label}: Space on the focused - lowers the lives back (${config.ship.startLives})`);

    exerciseTextFields(driver, backend, livesBefore);
}

function exerciseTextFields(driver: SettingsDriver, backend: DrivenBackend, lives: number): void {
    const config = backend.world.resources.get(SwarmConfig);
    const livesField = driver.valueOf(LIVES_FIELD);
    driver.tap(Key.Tab, SHIFT);
    expect(driver.focused() === livesField, `${backend.label}: Shift+Tab moves from the lives - button to the lives field (${driver.nameOf(driver.focused())})`);
    driver.type(NOT_A_NUMBER);
    expect(driver.fieldText(livesField) === NOT_A_NUMBER, `${backend.label}: typing over the selected lives replaces them (${driver.fieldText(livesField)})`);
    driver.tap(Key.Enter);
    expect(config.ship.startLives === lives && driver.shownValue(LIVES_FIELD) === String(lives),
        `${backend.label}: a lives value that is not a number reverts the field (${config.ship.startLives}, shown ${driver.shownValue(LIVES_FIELD)})`);

    const pilotField = driver.valueOf(PILOT_FIELD);
    driver.tabTo(pilotField, SHIFT);
    expect(driver.focused() === pilotField && driver.fullyVisible(pilotField), `${backend.label}: Shift+Tab reaches the pilot field and scrolls it into view (${driver.nameOf(driver.focused())})`);
    driver.type(NEW_PILOT);
    driver.tap(Key.Enter);
    expect(config.pilotName === NEW_PILOT && driver.shownValue(PILOT_FIELD) === NEW_PILOT,
        `${backend.label}: typing a pilot name and Enter sets SwarmConfig.pilotName (${config.pilotName})`);

    driver.type("o");
    expect(driver.menuOpen() && driver.fieldText(pilotField) === NEW_PILOT + "o", `${backend.label}: typing o in a field types it instead of closing the menu (${driver.fieldText(pilotField)})`);
    driver.tap(Key.Escape);
    expect(driver.menuOpen() && driver.fieldText(pilotField) === NEW_PILOT && driver.focused() === pilotField && backend.platform.quitCount === 0,
        `${backend.label}: Esc in an edited field cancels the edit and keeps the menu open (${driver.fieldText(pilotField)})`);
    expect(config.pilotName === NEW_PILOT, `${backend.label}: the cancelled edit leaves SwarmConfig.pilotName alone (${config.pilotName})`);
    driver.tap(Key.Escape);
    expect(!driver.menuOpen() && backend.platform.quitCount === 0, `${backend.label}: a second Esc closes the keyboard-driven menu without quitting (quits ${backend.platform.quitCount})`);
}

async function exercise(backend: DrivenBackend): Promise<void> {
    const driver = new SettingsDriver(backend);
    const world = backend.world;
    const config = world.resources.get(SwarmConfig);
    const state = world.resources.get(SwarmState);
    const original = watchedValues(config);
    const isCells = backend.screenText() !== undefined;

    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Title && !driver.menuOpen(), `${backend.label}: the title screen opens with the menu closed`);
    if (isCells) expect(backend.screenText()!.includes(TITLE_BUTTON_TEXT), `${backend.label}: the title screen draws the SETTINGS button`);

    const titleDigest = backend.frameDigest();
    driver.tap(Key.O);
    expect(driver.menuOpen(), `${backend.label}: O opens the settings menu`);
    expect(backend.frameDigest() !== titleDigest, `${backend.label}: the open menu changes the frame`);
    if (isCells) expect(backend.screenText()!.includes(MENU_TITLE), `${backend.label}: the menu draws its title`);
    driver.tap(Key.O);
    expect(!driver.menuOpen(), `${backend.label}: O closes the settings menu`);

    driver.tap(Key.O);
    driver.click(driver.button(SwarmSettingAction.Close));
    expect(!driver.menuOpen(), `${backend.label}: CLOSE closes the settings menu`);

    driver.click(driver.button(SwarmSettingAction.Open));
    expect(driver.menuOpen(), `${backend.label}: clicking the title SETTINGS button opens the menu`);
    driver.click(driver.button(SwarmSettingAction.Open));
    expect(driver.menuCount() === SINGLE_MENU, `${backend.label}: only one menu opens at a time`);

    const beforeLives = backend.frameDigest();
    driver.click(driver.button(SwarmSettingAction.Increase, LIVES_FIELD));
    const livesShown = String(original.startLives + 1);
    expect(config.ship.startLives === original.startLives + 1, `${backend.label}: + raises SwarmConfig.ship.startLives (${original.startLives} -> ${config.ship.startLives})`);
    expect(driver.shownValue(LIVES_FIELD) === livesShown, `${backend.label}: the lives row shows ${livesShown} (${driver.shownValue(LIVES_FIELD)})`);
    expect(backend.frameDigest() !== beforeLives, `${backend.label}: the frame changes after +`);
    if (isCells) {
        const line = screenLineWith(backend.screenText(), LIVES_LABEL);
        expect(new RegExp(`${LIVES_LABEL}\\s+${livesShown}\\s`).test(line), `${backend.label}: the drawn lives row reads ${livesShown} ("${line.trim()}")`);
    }

    const seedField = driver.valueOf(SEED_FIELD);
    expect(driver.shownValue(SEED_FIELD) === String(original.randomSeed), `${backend.label}: the seed field shows the fixed seed (${driver.shownValue(SEED_FIELD)})`);
    driver.click(seedField);
    expect(driver.focused() === seedField && !driver.focusVisible(), `${backend.label}: clicking the seed field focuses it without the focus ring`);
    driver.tap(Key.A, CTRL);
    driver.tap(Key.Backspace);
    driver.tap(Key.Enter);
    expect(config.randomSeed === undefined && driver.shownValue(SEED_FIELD) === UNSET_TEXT,
        `${backend.label}: an emptied seed field submits a random seed (${config.randomSeed}, shown "${driver.shownValue(SEED_FIELD)}")`);
    driver.type(String(FIXED_SEED));
    driver.tap(Key.Enter);
    expect(config.randomSeed === FIXED_SEED, `${backend.label}: typing a seed and Enter fixes it (${config.randomSeed})`);
    driver.tap(Key.A, CTRL);
    driver.type(FRACTIONAL_SEED);
    driver.tap(Key.Enter);
    expect(config.randomSeed === FIXED_SEED && driver.shownValue(SEED_FIELD) === String(FIXED_SEED),
        `${backend.label}: a seed that is not a whole number reverts the field (${config.randomSeed}, shown ${driver.shownValue(SEED_FIELD)})`);

    const jitterRow = driver.row(JITTER_FIELD);
    const jitterSetting = driver.settingOf(jitterRow)!;
    expect(!driver.fullyVisible(jitterRow), `${backend.label}: the ${JITTER_FIELD} row starts scrolled out of view`);
    const scrollRegion = driver.scrollRegion();
    for (let notch = 0; notch < MAX_WHEEL_NOTCHES && !driver.fullyVisible(jitterRow); notch++) driver.wheelOver(scrollRegion, WHEEL_DOWN);
    expect(driver.fullyVisible(jitterRow), `${backend.label}: wheeling over the rows scrolls the ${JITTER_FIELD} row into view`);
    driver.click(driver.button(SwarmSettingAction.Decrease, JITTER_FIELD));
    const loweredJitter = roundToDecimals(original.jitter - jitterSetting.step, jitterSetting.decimals);
    expect(config.waves.enemySpeedJitterFraction === loweredJitter,
        `${backend.label}: - on the jitter row lowers the jitter by one step (${original.jitter} -> ${config.waves.enemySpeedJitterFraction})`);
    expect(driver.shownValue(JITTER_FIELD) === loweredJitter.toFixed(jitterSetting.decimals), `${backend.label}: the jitter row shows ${driver.shownValue(JITTER_FIELD)}`);

    driver.click(driver.button(SwarmSettingAction.Reset));
    const reset = watchedValues(config);
    expect(reset.startLives === original.startLives && reset.jitter === original.jitter && reset.randomSeed === original.randomSeed,
        `${backend.label}: RESET restores the asset values (lives ${reset.startLives}, jitter ${reset.jitter}, seed ${reset.randomSeed})`);
    expect(driver.shownValue(LIVES_FIELD) === String(original.startLives) && driver.shownValue(SEED_FIELD) === String(original.randomSeed),
        `${backend.label}: RESET refreshes the shown values (${driver.shownValue(LIVES_FIELD)}, ${driver.shownValue(SEED_FIELD)})`);

    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Title && driver.menuOpen(), `${backend.label}: Enter while the menu is open does not start a game (${state.phase})`);

    driver.tap(Key.Escape);
    expect(!driver.menuOpen() && backend.platform.quitCount === 0, `${backend.label}: Esc closes the menu instead of quitting (quits ${backend.platform.quitCount})`);

    await exerciseKeyboardOnly(driver, backend, isCells);

    driver.tap(Key.O);
    for (let added = 0; added < ADDED_LIVES; added++) driver.click(driver.button(SwarmSettingAction.Increase, LIVES_FIELD));
    driver.tap(Key.O);
    const changedLives = original.startLives + ADDED_LIVES;
    expect(!driver.menuOpen() && config.ship.startLives === changedLives, `${backend.label}: the changed lives outlive closing the menu (${config.ship.startLives})`);

    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing && state.lives === changedLives, `${backend.label}: Enter starts a game with the changed lives (${state.phase}, ${state.lives} lives)`);
    const status = driver.hudStatus();
    expect(status.startsWith(NEW_PILOT + " "), `${backend.label}: the HUD shows the pilot name beside the score ("${status}")`);
    if (isCells) expect(backend.screenText()!.includes(status), `${backend.label}: the drawn HUD reads "${status}"`);

    driver.tap(Key.Escape);
    expect(backend.platform.quitCount === QUIT_ONCE, `${backend.label}: Esc quits once the menu is closed`);
}

async function runOnCells(): Promise<void> {
    log("--- Swarm settings on cells");
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    await exercise({
        label: "cells",
        world,
        platform,
        afterStep: () => {
            screen.write(terminal.text());
            terminal.clear();
        },
        frameDigest: () => screen.text(),
        screenText: () => screen.text(),
    });
}

async function runOnPixels(): Promise<void> {
    log("--- Swarm settings on pixels");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    await exercise({
        label: "pixels",
        world,
        platform,
        afterStep: () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME),
        frameDigest: () => createHash("sha1").update(presenter.lastFrame?.rgba ?? new Uint8Array()).digest("hex"),
        screenText: () => undefined,
    });
}

function allScaled(scales: readonly number[], scale: number): boolean {
    return scales.length > 0 && scales.every(rootScale => rootScale === scale);
}

async function runAtUiScaleOnPixels(): Promise<void> {
    log("--- Swarm settings on pixels at UI scale 1.5");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const hostGlyphs = new SolidGlyphSource();
    world.resources.insert(new HostGlyphSource(hostGlyphs));
    const backend: DrivenBackend = {
        label: "pixels at 1.5",
        world,
        platform,
        afterStep: () => presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME),
        frameDigest: () => createHash("sha1").update(presenter.lastFrame?.rgba ?? new Uint8Array()).digest("hex"),
        screenText: () => undefined,
    };
    const driver = new SettingsDriver(backend);
    const config = world.resources.get(SwarmConfig);
    const label = backend.label;
    expect(config.uiScale === 1, `${label}: SwarmConfig.uiScale loads as 1 from the config asset (${config.uiScale})`);
    config.uiScale = SCALED_UI;
    driver.step(SETTLE_FRAMES);
    expect(allScaled(driver.rootScales(), SCALED_UI), `${label}: the title SETTINGS root takes SwarmConfig.uiScale (${driver.rootScales().join(", ")})`);
    expect(world.resources.get(UiScaleSnapping).effectiveScale(SCALED_UI) === SCALED_UI, `${label}: UI scale 1.5 is a whole ${SCALED_UNIT_WIDTH_PX} px unit, so it needs no snapping`);

    driver.click(driver.button(SwarmSettingAction.Open));
    const scales = driver.rootScales();
    expect(driver.menuOpen() && scales.length === ROOTS_ON_TITLE_WITH_MENU && allScaled(scales, SCALED_UI),
        `${label}: clicking SETTINGS at 1.5 opens the menu, spawned at the same scale (${scales.join(", ")})`);
    expect(driver.shownValue(UI_SCALE_FIELD) === SCALED_UI.toFixed(UI_SCALE_DECIMALS), `${label}: the ui scale row shows ${driver.shownValue(UI_SCALE_FIELD)}`);

    const lives = config.ship.startLives;
    driver.click(driver.button(SwarmSettingAction.Increase, LIVES_FIELD));
    expect(config.ship.startLives === lives + 1, `${label}: + on the lives row still hits its button (${lives} -> ${config.ship.startLives})`);

    const smoothRow = driver.row(SMOOTH_TEXT_FIELD);
    expect(driver.lastRow() === smoothRow && !driver.fullyVisible(smoothRow), `${label}: the smooth text row is last and starts scrolled out of view`);
    const scrollRegion = driver.scrollRegion();
    for (let notch = 0; notch < MAX_WHEEL_NOTCHES && !driver.fullyVisible(smoothRow); notch++) driver.wheelOver(scrollRegion, WHEEL_DOWN);
    expect(driver.fullyVisible(smoothRow), `${label}: wheeling scrolls the smooth text row into view`);

    expect(driver.toggleOn(SMOOTH_TEXT_FIELD) && driver.glyphSource() === UI_GLYPH_SOURCES.host && hostGlyphs.requests > 0,
        `${label}: smooth text starts on and the menu text comes from the host's glyphs (${driver.glyphSource()}, ${hostGlyphs.requests} glyphs)`);
    const toggle = driver.valueOf(SMOOTH_TEXT_FIELD);
    driver.click(toggle);
    expect(!config.smoothText && driver.glyphSource() === UI_GLYPH_SOURCES.pixelFont && !driver.toggleOn(SMOOTH_TEXT_FIELD),
        `${label}: the smooth text toggle switches the UI to the pixel font (${driver.glyphSource()}, toggle on ${driver.toggleOn(SMOOTH_TEXT_FIELD)})`);
    const requestsWhileOff = hostGlyphs.requests;
    driver.wheelOver(scrollRegion, -WHEEL_DOWN);
    expect(hostGlyphs.requests === requestsWhileOff, `${label}: with smooth text OFF no glyph comes from the host (${hostGlyphs.requests - requestsWhileOff} more)`);
    driver.wheelOver(scrollRegion, WHEEL_DOWN);
    driver.click(toggle);
    expect(config.smoothText && driver.glyphSource() === UI_GLYPH_SOURCES.host && driver.toggleOn(SMOOTH_TEXT_FIELD),
        `${label}: toggling again switches back to the host's glyphs (${driver.glyphSource()})`);
    driver.tabTo(toggle);
    driver.tap(Key.Space);
    expect(driver.focused() === toggle && !config.smoothText && !driver.toggleOn(SMOOTH_TEXT_FIELD), `${label}: Space on the focused smooth text toggle switches it off (${config.smoothText})`);
    driver.tap(Key.Enter);
    expect(config.smoothText && driver.toggleOn(SMOOTH_TEXT_FIELD), `${label}: Enter switches it back on (${config.smoothText})`);
    config.smoothText = false;
    driver.step(SETTLE_FRAMES);
    expect(!driver.toggleOn(SMOOTH_TEXT_FIELD) && driver.glyphSource() === UI_GLYPH_SOURCES.pixelFont, `${label}: the toggle follows SwarmConfig.smoothText set by code (${driver.toggleOn(SMOOTH_TEXT_FIELD)})`);
    config.smoothText = true;
    driver.step(SETTLE_FRAMES);

    driver.click(driver.button(SwarmSettingAction.Increase, UI_SCALE_FIELD));
    expect(config.uiScale === RAISED_UI_SCALE && allScaled(driver.rootScales(), RAISED_UI_SCALE),
        `${label}: + on the ui scale row raises every root to ${RAISED_UI_SCALE} (${driver.rootScales().join(", ")})`);
    driver.click(driver.button(SwarmSettingAction.Decrease, UI_SCALE_FIELD));
    driver.click(driver.button(SwarmSettingAction.Decrease, UI_SCALE_FIELD));
    expect(config.uiScale === LOWERED_UI_SCALE && allScaled(driver.rootScales(), LOWERED_UI_SCALE),
        `${label}: - twice lowers every root to ${LOWERED_UI_SCALE} (${driver.rootScales().join(", ")})`);

    driver.click(driver.button(SwarmSettingAction.Close));
    expect(!driver.menuOpen() && allScaled(driver.rootScales(), LOWERED_UI_SCALE), `${label}: CLOSE still works at ${LOWERED_UI_SCALE} and the title root keeps the scale`);
}

async function runCtrlCQuitsWithMenuOpen(): Promise<void> {
    log("--- Swarm settings: Ctrl+C with the menu open");
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), SWARM_PROJECT);
    const driver = new SettingsDriver({label: "cells", world, platform, afterStep: () => undefined, frameDigest: () => "", screenText: () => undefined});
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.O);
    driver.tap(Key.C, CTRL);
    expect(driver.menuOpen() && platform.quitCount === QUIT_ONCE, `cells: Ctrl+C still quits while the menu is open (quits ${platform.quitCount})`);
}

async function main(): Promise<void> {
    await runOnCells();
    await runCtrlCQuitsWithMenuOpen();
    await runOnPixels();
    await runAtUiScaleOnPixels();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);

    if (failures > 0) {
        console.error(`${failures} swarm settings integration failures`);
        process.exit(1);
    }
    log("swarm settings integration test OK");
}

void main();
