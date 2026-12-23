import {createHash} from "crypto";
import {hudOf, hudVitalsOf, nodeText} from "../../support/swarm/hudNodes";
import {App, EntityQuery, NULL_ENTITY} from "../../../src/engine/core";
import type {DebugWorld, Entity} from "../../../src/engine/core";
import {MemoryPlatform, MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {Input, Key, keyForCharacter, NO_MODIFIERS, PointerButton} from "../../../src/engine/input";
import type {Modifiers} from "../../../src/engine/input";
import {consoleOverride} from "../../../src/engine/debugging";
import {originalConsole} from "../../../src/engine/debugging/originalConsole";
import {Parent} from "../../../src/engine/translation";
import {
    borderInsetOf,
    NOT_IN_TREE,
    NUMBER_FIELD_SHIFT_STEPS,
    roundToDecimals,
    SCRUB_UNITS_PER_STEP,
    sliderStartColumns,
    UI_GLYPH_SOURCES,
    UI_SLIDER_GLYPHS,
    UiBox,
    UiDisplaySettings,
    UiDropdown,
    UiDropdownState,
    UiFocus,
    UiFocusable,
    UiHitTest,
    UiLayout,
    UiModal,
    UiPopup,
    UiRect,
    UiScaleSnapping,
    UiScroll,
    UiSlider,
    UiSliderTheme,
    UiState,
    UiText,
    UiTextField,
    UiTooltip,
    UiTooltipTheme,
    UiTreeIndex,
} from "../../../src/engine/ui";
import type {UiGlyphSourceKind} from "../../../src/engine/ui";
import {FULL_COVERAGE} from "../../../src/engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../../src/engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../../src/engine/rendering/text/hostGlyphSource";
import {MemoryPixelPresenter} from "../../../src/backends/pixels";
import type {PixelPresenterSize} from "../../../src/backends/pixels";
import {AnsiCellPresenter, nodePlatform} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {seededSwarmFiles} from "../../support/demoFrameHashLaunch";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {SwarmHud} from "../../../demo/swarm/scripts/ui/hud/hudComponents";
import {SwarmTitleAction} from "../../../demo/swarm/scripts/ui/title/titleComponents";
import {titleButtonOf} from "../../support/swarm/titleChecks";
import {SwarmPauseMenu} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmSetting, SwarmSettingAction, SwarmSettingButton, SwarmSettingsMenu, SwarmSettingValue} from "../../../demo/swarm/scripts/ui/settings/settingsComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../../demo/swarm/generated/config";
import {SETTINGS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import type {SavedSetting} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {SaveData} from "../../../src/engine/saveData";
import {HALF, MS_PER_SECOND} from "../../../src/engine/math/units";
import {HostCommands} from "../../../src/engine/hostCommands";
import {HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES} from "../../../src/engine/hostWindow";
import {MemoryHostCommandPlayer} from "../../../src/engine/testing/memoryHostCommandPlayer";
import {UiToggle} from "../../../src/engine/ui";

const SEED = 20261113;
const FRAME_MS = 1000 / 60;
const TERMINAL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const SETTLE_FRAMES = 3;
const KEEP_LAST_FRAME = 1;
const WHEEL_DOWN = -1;
const MAX_WHEEL_NOTCHES = 20;
const LIVES_FIELD = "ship.startLives";
const SPEED_FIELD = "ship.speedUnitsPerSecond";
const SEED_FIELD = "randomSeed";
const PILOT_FIELD = "pilotName";
const JITTER_FIELD = "waves.enemySpeedJitterFraction";
const UI_SCALE_FIELD = "uiScale";
const GLYPH_SOURCE_FIELD = "glyphSource";
const PIXEL_FONT_LABEL = "pixel";
const SMOOTH_FONT_LABEL = "smooth";
const SMOOTH_FONT_INITIAL = "s";
const LIVES_LABEL = "start lives";
const CUSTOM_RUN_HEADER = "CUSTOM RUN (scores not recorded)";
const ROW_ORDER: readonly string[] = [
    "masterVolume", "music.volume", "sounds.volume", "fullscreen", "uiScale", "glyphSource", "showFps", "pilotName",
    "randomSeed", "ship.startLives", "ship.speedUnitsPerSecond", "ship.invulnerabilityMs", "weapon.fireRateShotsPerSecond", "weapon.bulletSpeedUnitsPerSecond",
    "bomb.startBombs", "bomb.maxBombs", "bomb.radiusUnits", "waves.firstWave", "waves.intermissionMs", "waves.enemySpeedJitterFraction",
];
const MENU_TITLE = "S E T T I N G S";
const TITLE_BUTTON_TEXT = "SETTINGS";
const ADDED_LIVES = 2;
const SINGLE_MENU = 1;
const QUIT_ONCE = 1;
const NO_QUITS = 0;
const FIXED_SEED = 42;
const FRACTIONAL_SEED = "1.5";
const NEW_PILOT = "MAV";
const NOT_A_NUMBER = "abc";
const TYPED_JITTER = "0.333";
const SCRUB_STEPS = 2;
const PAST_TRACK_POSITIONS = 3;
const MAX_TABS = 40;
const UNSET_TEXT = "";
const SCALED_UI = 1.5;
const RAISED_UI_SCALE = 1.75;
const LOWERED_UI_SCALE = 1.25;
const UI_SCALE_DECIMALS = 2;
const SCALED_UNIT_WIDTH_PX = 12;
const HUD_ROOTS_ON_TITLE = 1;
const SETTINGS_ROOTS_WITH_MENU = 1;
const ROOTS_ON_TITLE_WITH_MENU = HUD_ROOTS_ON_TITLE + SETTINGS_ROOTS_WITH_MENU;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const RESET_QUESTION = "Reset config?";
const NOT_OPEN = 0;
const ONE_OPEN = 1;
const FULLSCREEN_FIELD = "fullscreen";
const SWITCHABLE = true;
const FIXED_WINDOW = false;
const FIELD_ON = 1;
const FIELD_OFF = 0;
const POINTER_INSIDE = {x: 10, y: 10};

function log(message: string) {
    process.stdout.write(message + "\n");
}

function savedSettingsOf(world: DebugWorld): ReadonlyMap<string, SavedSetting> {
    return world.resources.getOrCreate(SaveData).load(SETTINGS_DOCUMENT);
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
    private readonly pauseMenus: EntityQuery<[typeof SwarmPauseMenu]>;
    private readonly buttons: EntityQuery<[typeof SwarmSettingButton]>;
    private readonly values: EntityQuery<[typeof SwarmSettingValue]>;
    private readonly settings: EntityQuery<[typeof SwarmSetting]>;
    private readonly scrolls: EntityQuery<[typeof UiScroll]>;
    private readonly huds: EntityQuery<[typeof SwarmHud]>;
    private readonly modals: EntityQuery<[typeof UiModal]>;
    private readonly tooltipPopups: EntityQuery<[typeof UiPopup, typeof UiHitTest, typeof UiText]>;
    private readonly texts: EntityQuery<[typeof UiText]>;

    public constructor(private readonly backend: DrivenBackend) {
        const world = backend.world;
        this.input = world.resources.getOrCreate(Input);
        this.menus = new EntityQuery(world, [SwarmSettingsMenu]);
        this.pauseMenus = new EntityQuery(world, [SwarmPauseMenu]);
        this.buttons = new EntityQuery(world, [SwarmSettingButton]);
        this.values = new EntityQuery(world, [SwarmSettingValue]);
        this.settings = new EntityQuery(world, [SwarmSetting]);
        this.scrolls = new EntityQuery(world, [UiScroll]);
        this.huds = new EntityQuery(world, [SwarmHud]);
        this.modals = new EntityQuery(world, [UiModal]);
        this.tooltipPopups = new EntityQuery(world, [UiPopup, UiHitTest, UiText]);
        this.texts = new EntityQuery(world, [UiText]);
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

    public pauseMenuOpen(): boolean {
        return this.pauseMenus.hasEntity();
    }

    public modalCount(): number {
        return this.modals.enabledEntityCount();
    }

    public shownTooltips(): string[] {
        const shown: string[] = [];
        this.tooltipPopups.stream({read: {text: UiText}}).forEach(({text}) => shown.push(text.text));
        return shown;
    }

    public tooltipOf(field: string): string {
        const tooltip = this.world.entityManager.getComponent<UiTooltip>(this.row(field), UiTooltip);
        if (tooltip === undefined) throw new Error(`the ${field} row has no UiTooltip`);
        return tooltip.text;
    }

    public tooltipDelayFrames(): number {
        return Math.ceil(this.world.resources.get(UiTooltipTheme).delaySeconds * MS_PER_SECOND / FRAME_MS);
    }

    public hover(entity: Entity): void {
        const {x, y} = this.pointerAt(entity);
        this.input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        this.step();
    }

    public click(entity: Entity): void {
        this.clickAt(this.pointerAt(entity));
    }

    public clickTrack(slider: Entity, position: number): void {
        this.clickAt(this.pointerAtTrack(slider, position));
    }

    public dragTrack(slider: Entity, fromPosition: number, toPosition: number): void {
        this.drag(this.pointerAtTrack(slider, fromPosition), this.pointerAtTrack(slider, toPosition));
    }

    public scrub(entity: Entity, units: number): void {
        const from = this.pointerAt(entity);
        this.drag(from, {x: from.x + units * this.scaleOf(entity), y: from.y});
    }

    public trackPositionOf(field: string, value: number): number {
        const setting = this.settingOf(this.valueOf(field));
        if (setting === undefined) throw new Error(`the ${field} value sits in no settings row`);
        const lastPosition = this.world.resources.get(UiSliderTheme).trackColumns - 1;
        return Math.round((value - setting.min) / (setting.max - setting.min) * lastPosition);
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
        return this.world.resources.tryGet(UiDisplaySettings)?.glyphSource;
    }

    public reveal(entity: Entity): void {
        const scrollRegion = this.scrollRegion();
        for (let notch = 0; notch < MAX_WHEEL_NOTCHES && !this.fullyVisible(entity); notch++) {
            const rect = this.rectOf(entity);
            this.wheelOver(scrollRegion, rect.y < rect.clipTop ? -WHEEL_DOWN : WHEEL_DOWN);
        }
    }

    public textNode(text: string): Entity {
        const found: Entity[] = [];
        this.texts.stream({read: {label: UiText}}, {includeEntity: true}).forEach(({entity, label}) => {
            if (label.text === text) found.push(entity);
        });
        if (found.length !== 1) throw new Error(`expected one "${text}" text, found ${found.length}`);
        return found[0];
    }

    public focusedField(): string | undefined {
        return this.settingOf(this.focused())?.field;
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

    public listOf(field: string): Entity {
        const state = this.world.entityManager.getComponent<UiDropdownState>(this.valueOf(field), UiDropdownState);
        if (state === undefined) throw new Error(`the ${field} value is no UiDropdown`);
        return state.popup;
    }

    public listOpen(field: string): boolean {
        const list = this.listOf(field);
        return list !== NULL_ENTITY && this.world.entityManager.exists(list);
    }

    public option(field: string, label: string): Entity {
        const entityManager = this.world.entityManager;
        const rows = entityManager.getComponent<UiDropdownState>(this.valueOf(field), UiDropdownState)?.optionRows ?? [];
        const found = rows.filter(row => entityManager.getComponent<UiText>(row, UiText)?.text === label);
        if (found.length !== 1) throw new Error(`expected one "${label}" option in the open ${field} list, found ${found.length}`);
        return found[0];
    }

    public dropdownLabels(field: string): readonly string[] {
        const dropdown = this.world.entityManager.getComponent<UiDropdown>(this.valueOf(field), UiDropdown);
        if (dropdown === undefined) throw new Error(`the ${field} value is no UiDropdown`);
        return dropdown.options;
    }

    public drawnTrack(field: string, value: number): string {
        const position = this.trackPositionOf(field, value);
        const trackColumns = this.world.resources.get(UiSliderTheme).trackColumns;
        const glyphs = UI_SLIDER_GLYPHS;
        return glyphs.start + glyphs.filled.repeat(position) + glyphs.thumb + glyphs.empty.repeat(trackColumns - position - 1) + glyphs.end;
    }

    public sliderValue(field: string): number {
        const slider = this.world.entityManager.getComponent<UiSlider>(this.valueOf(field), UiSlider);
        if (slider === undefined) throw new Error(`the ${field} value is no UiSlider`);
        return slider.value;
    }

    public hudStatus(): string {
        const hud = hudOf(this.world), vitals = hudVitalsOf(this.world);
        if (hud === undefined || vitals === undefined) return "";
        return nodeText(this.world, hud.status) || nodeText(this.world, vitals.run);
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

    private scaleOf(entity: Entity): number {
        const tree = this.world.resources.get(UiTreeIndex);
        const node = tree.indexOf(entity);
        if (node === NOT_IN_TREE) throw new Error(`${this.world.entityManager.nameOf(entity)} is in no UI tree`);
        return tree.scaleOf(node);
    }

    private pointerAt(entity: Entity): PointerPosition {
        const rect = this.rectOf(entity), scale = this.scaleOf(entity);
        const left = Math.max(rect.x, rect.clipLeft), right = Math.min(rect.x + rect.width, rect.clipRight);
        const top = Math.max(rect.y, rect.clipTop), bottom = Math.min(rect.y + rect.height, rect.clipBottom);
        return {x: (left + right) * HALF * scale, y: (top + bottom) * HALF * scale};
    }

    private pointerAtTrack(slider: Entity, position: number): PointerPosition {
        const rect = this.rectOf(slider), scale = this.scaleOf(slider);
        const entityManager = this.world.entityManager;
        const layout = entityManager.getComponent<UiLayout>(slider, UiLayout);
        if (layout === undefined) throw new Error(`${entityManager.nameOf(slider)} has no UiLayout`);
        const contentLeft = rect.x + layout.paddingLeft + borderInsetOf(entityManager.getComponent<UiBox>(slider, UiBox));
        const top = Math.max(rect.y, rect.clipTop), bottom = Math.min(rect.y + rect.height, rect.clipBottom);
        return {x: (contentLeft + sliderStartColumns() + position + HALF) * scale, y: (top + bottom) * HALF * scale};
    }

    private clickAt({x, y}: PointerPosition): void {
        this.input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        this.step();
        this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        this.step(SETTLE_FRAMES);
    }

    private drag(from: PointerPosition, to: PointerPosition): void {
        this.input.enqueue({type: "pointerMove", x: from.x, y: from.y, ...NO_MODIFIERS});
        this.input.enqueue({type: "pointerDown", button: PointerButton.Left, x: from.x, y: from.y, ...NO_MODIFIERS});
        this.step();
        this.input.enqueue({type: "pointerMove", x: to.x, y: to.y, ...NO_MODIFIERS});
        this.step();
        this.input.enqueue({type: "pointerUp", button: PointerButton.Left, x: to.x, y: to.y, ...NO_MODIFIERS});
        this.step(SETTLE_FRAMES);
    }
}

function watchedValues(config: SwarmConfig): WatchedValues {
    return {startLives: config.ship.startLives, jitter: config.waves.enemySpeedJitterFraction, randomSeed: config.randomSeed};
}

function screenLineWith(text: string | undefined, label: string): string {
    return text?.split("\n").find(line => line.includes(label)) ?? "";
}

function projectPlatform(): MemoryPlatform {
    return new MemoryPlatform({fileSource: seededSwarmFiles(nodePlatform().files, SEED), inflate: nodePlatform().inflate});
}

function exerciseTooltips(driver: SettingsDriver, backend: DrivenBackend, isCells: boolean): void {
    const label = backend.label;
    const livesTip = driver.tooltipOf(LIVES_FIELD);
    driver.reveal(driver.row(LIVES_FIELD));
    driver.hover(driver.valueOf(LIVES_FIELD));
    expect(driver.shownTooltips().length === 0, `${label}: no tooltip shows the moment the pointer reaches the lives row`);
    driver.step(driver.tooltipDelayFrames() + SETTLE_FRAMES);
    const shown = driver.shownTooltips();
    expect(shown.length === 1 && shown[0] === livesTip, `${label}: resting the pointer on the lives row shows its tooltip ("${shown.join(", ")}")`);
    if (isCells) expect(backend.screenText()!.includes(livesTip), `${label}: the tooltip is drawn ("${livesTip}")`);
    driver.hover(driver.button(SwarmSettingAction.Close));
    driver.step(SETTLE_FRAMES);
    expect(driver.shownTooltips().length === 0, `${label}: leaving the row hides its tooltip`);
}

function exerciseResetConfirm(driver: SettingsDriver, backend: DrivenBackend, isCells: boolean): void {
    const label = backend.label;
    const config = backend.world.resources.get(SwarmConfig);
    const before = watchedValues(config);
    const unchanged = (): boolean => {
        const now = watchedValues(config);
        return now.startLives === before.startLives && now.jitter === before.jitter && now.randomSeed === before.randomSeed;
    };
    const settingsReset = driver.button(SwarmSettingAction.Reset);
    driver.click(settingsReset);
    expect(driver.modalCount() === ONE_OPEN && driver.focused() === driver.button(SwarmSettingAction.CancelReset) && unchanged(),
        `${label}: RESET opens the confirmation modal with CANCEL focused and resets nothing yet (${driver.nameOf(driver.focused())})`);
    if (isCells) expect(backend.screenText()!.includes(RESET_QUESTION), `${label}: the modal draws "${RESET_QUESTION}"`);
    driver.tap(Key.Tab);
    expect(driver.focused() === driver.button(SwarmSettingAction.ConfirmReset), `${label}: Tab moves to the modal's RESET (${driver.nameOf(driver.focused())})`);
    driver.tap(Key.Tab);
    expect(driver.focused() === driver.button(SwarmSettingAction.CancelReset), `${label}: Tab wraps inside the modal instead of reaching the menu (${driver.nameOf(driver.focused())})`);
    driver.click(driver.valueOf(SEED_FIELD));
    expect(driver.modalCount() === ONE_OPEN && driver.focused() !== driver.valueOf(SEED_FIELD), `${label}: a click on the menu below the modal reaches nothing (${driver.nameOf(driver.focused())})`);
    driver.tap(Key.Escape);
    expect(driver.modalCount() === NOT_OPEN && driver.menuOpen() && driver.focused() === settingsReset && unchanged(),
        `${label}: Esc closes the modal, keeps the menu open, resets nothing and hands focus back to RESET (${driver.nameOf(driver.focused())})`);
    driver.click(settingsReset);
    driver.click(driver.button(SwarmSettingAction.CancelReset));
    expect(driver.modalCount() === NOT_OPEN && driver.menuOpen() && driver.focused() === settingsReset && unchanged(),
        `${label}: CANCEL closes the modal, resets nothing and hands focus back to RESET (${driver.nameOf(driver.focused())})`);
    driver.click(settingsReset);
    driver.click(driver.button(SwarmSettingAction.ConfirmReset));
    expect(driver.modalCount() === NOT_OPEN && driver.menuOpen() && driver.focused() === settingsReset,
        `${label}: the modal's RESET closes it and hands focus back to RESET (${driver.nameOf(driver.focused())})`);
}

async function exerciseKeyboardOnly(driver: SettingsDriver, backend: DrivenBackend, isCells: boolean): Promise<void> {
    const world = backend.world;
    const config = world.resources.get(SwarmConfig);
    const state = world.resources.get(SwarmState);
    const hudShown = driver.hudShown();

    driver.tap(Key.O);
    expect(driver.menuOpen() && driver.focusedField() === ROW_ORDER[0] && driver.focusVisible(),
        `${backend.label}: O opens the menu with the first row control, the master volume slider, focused and its ring shown (${driver.nameOf(driver.focused())})`);
    const visited: string[] = [];
    let headerShownAboveSeed = !isCells;
    for (let tab = 0; tab < MAX_TABS; tab++) {
        const field = driver.focusedField();
        if (field === undefined) break;
        visited.push(field);
        if (isCells && field === SEED_FIELD) headerShownAboveSeed = backend.screenText()!.includes(CUSTOM_RUN_HEADER);
        driver.tap(Key.Tab);
    }
    expect(visited.join() === ROW_ORDER.join(), `${backend.label}: Tab visits every row in order, the custom run header skipped (${visited.join(", ")})`);
    expect(headerShownAboveSeed, `${backend.label}: the "${CUSTOM_RUN_HEADER}" header shows above the seed row`);
    expect(!world.entityManager.hasComponent(driver.textNode(CUSTOM_RUN_HEADER), UiFocusable), `${backend.label}: the custom run header takes no focus`);
    const livesSlider = driver.valueOf(LIVES_FIELD);
    driver.tabTo(livesSlider);
    expect(driver.focused() === livesSlider && driver.focusVisible() && driver.fullyVisible(livesSlider),
        `${backend.label}: Tab comes round to the lives slider and scrolls it into view (${driver.nameOf(driver.focused())})`);

    const livesBefore = config.ship.startLives;
    driver.tap(Key.Right);
    expect(config.ship.startLives === livesBefore + 1 && driver.sliderValue(LIVES_FIELD) === livesBefore + 1 && driver.shownValue(LIVES_FIELD) === String(livesBefore + 1),
        `${backend.label}: Right on the focused lives slider raises the lives (${livesBefore} -> ${config.ship.startLives}, shown ${driver.shownValue(LIVES_FIELD)})`);
    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Title && driver.menuOpen(), `${backend.label}: the Enter the menu used does not start a game (${state.phase})`);
    driver.tap(Key.Left);
    expect(config.ship.startLives === livesBefore, `${backend.label}: Left on the slider lowers the lives back (${config.ship.startLives})`);
    const livesSetting = driver.settingOf(livesSlider)!;
    driver.tap(Key.End);
    const endLives = config.ship.startLives;
    driver.tap(Key.Home);
    expect(endLives === livesSetting.max && config.ship.startLives === livesSetting.min,
        `${backend.label}: End and Home move the lives to ${livesSetting.max} and ${livesSetting.min} (${endLives}, ${config.ship.startLives})`);
    for (let lives = livesSetting.min; lives < livesBefore; lives++) driver.tap(Key.Right);

    const ringOnSlider = backend.frameDigest();
    driver.tap(Key.Tab);
    expect(hudShown && driver.hudShown(), `${backend.label}: Tab moves focus instead of hiding the HUD`);
    const speedField = driver.valueOf(SPEED_FIELD);
    expect(driver.focused() === speedField && world.entityManager.getComponent<UiState>(speedField, UiState)?.focusVisible === true,
        `${backend.label}: Tab reaches the ship speed number field and draws its ring (${driver.nameOf(driver.focused())})`);
    if (!isCells) expect(backend.frameDigest() !== ringOnSlider, `${backend.label}: the focus ring moves with focus`);

    exerciseSpeedField(driver, backend, speedField);
    exerciseTextFields(driver, backend);
}

function exerciseSpeedField(driver: SettingsDriver, backend: DrivenBackend, speedField: Entity): void {
    const config = backend.world.resources.get(SwarmConfig);
    const speedSetting = driver.settingOf(speedField)!;
    const speedBefore = config.ship.speedUnitsPerSecond;
    const raised = speedBefore + speedSetting.step;
    driver.tap(Key.Up);
    expect(config.ship.speedUnitsPerSecond === raised && driver.shownValue(SPEED_FIELD) === String(raised),
        `${backend.label}: ArrowUp on the focused speed field raises it one step (${speedBefore} -> ${config.ship.speedUnitsPerSecond}, shown ${driver.shownValue(SPEED_FIELD)})`);
    driver.tap(Key.Down, SHIFT);
    const lowered = Math.max(speedSetting.min, raised - NUMBER_FIELD_SHIFT_STEPS * speedSetting.step);
    expect(config.ship.speedUnitsPerSecond === lowered && driver.shownValue(SPEED_FIELD) === String(lowered),
        `${backend.label}: Shift+ArrowDown lowers it ten steps, stopping at the minimum (${config.ship.speedUnitsPerSecond}, shown ${driver.shownValue(SPEED_FIELD)})`);
    driver.tap(Key.A, CTRL);
    driver.type(NOT_A_NUMBER);
    expect(driver.fieldText(speedField) === NOT_A_NUMBER, `${backend.label}: typing over the selected speed replaces it (${driver.fieldText(speedField)})`);
    driver.tap(Key.Enter);
    expect(config.ship.speedUnitsPerSecond === lowered && driver.shownValue(SPEED_FIELD) === String(lowered),
        `${backend.label}: a speed that is not a number reverts the field (${config.ship.speedUnitsPerSecond}, shown ${driver.shownValue(SPEED_FIELD)})`);
    driver.tap(Key.A, CTRL);
    driver.type(String(speedBefore));
    driver.tap(Key.Enter);
    expect(config.ship.speedUnitsPerSecond === speedBefore, `${backend.label}: typing the speed back and Enter commits it (${config.ship.speedUnitsPerSecond})`);
}

function exerciseTextFields(driver: SettingsDriver, backend: DrivenBackend): void {
    const config = backend.world.resources.get(SwarmConfig);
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

    driver.click(titleButtonOf(driver.world, SwarmTitleAction.Settings));
    expect(driver.menuOpen(), `${backend.label}: clicking the title SETTINGS button opens the menu`);
    const titleIsHidden = driver.world.resources.get(UiTreeIndex).indexOf(titleButtonOf(driver.world, SwarmTitleAction.Settings)) === NOT_IN_TREE;
    expect(driver.menuCount() === SINGLE_MENU && titleIsHidden, `${backend.label}: one menu opens and the title is hidden behind it`);
    exerciseTooltips(driver, backend, isCells);

    const livesSlider = driver.valueOf(LIVES_FIELD);
    const livesSetting = driver.settingOf(livesSlider)!;
    const beforeLives = backend.frameDigest();
    const raisedLives = original.startLives + 1;
    driver.clickTrack(livesSlider, driver.trackPositionOf(LIVES_FIELD, raisedLives));
    const livesShown = String(raisedLives);
    expect(config.ship.startLives === raisedLives, `${backend.label}: clicking the lives track raises SwarmConfig.ship.startLives (${original.startLives} -> ${config.ship.startLives})`);
    expect(driver.sliderValue(LIVES_FIELD) === raisedLives && driver.shownValue(LIVES_FIELD) === livesShown,
        `${backend.label}: the lives slider holds and shows ${livesShown} (${driver.sliderValue(LIVES_FIELD)}, shown ${driver.shownValue(LIVES_FIELD)})`);
    expect(backend.frameDigest() !== beforeLives, `${backend.label}: the frame changes after the click`);
    if (isCells) {
        const line = screenLineWith(backend.screenText(), LIVES_LABEL);
        const track = driver.drawnTrack(LIVES_FIELD, raisedLives);
        expect(line.includes(`${track} ${livesShown}`), `${backend.label}: the drawn lives row reads ${track} ${livesShown} ("${line.trim()}")`);
    }
    driver.dragTrack(livesSlider, driver.trackPositionOf(LIVES_FIELD, raisedLives), driver.trackPositionOf(LIVES_FIELD, livesSetting.max) + PAST_TRACK_POSITIONS);
    expect(config.ship.startLives === livesSetting.max && driver.shownValue(LIVES_FIELD) === String(livesSetting.max),
        `${backend.label}: dragging the lives thumb past the track's end sets the most lives (${config.ship.startLives}, shown ${driver.shownValue(LIVES_FIELD)})`);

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
    const jitterField = driver.valueOf(JITTER_FIELD);
    driver.click(jitterField);
    driver.tap(Key.Down);
    const loweredJitter = roundToDecimals(original.jitter - jitterSetting.step, jitterSetting.decimals);
    expect(config.waves.enemySpeedJitterFraction === loweredJitter,
        `${backend.label}: ArrowDown on the clicked jitter field lowers the jitter by one step (${original.jitter} -> ${config.waves.enemySpeedJitterFraction})`);
    expect(driver.shownValue(JITTER_FIELD) === loweredJitter.toFixed(jitterSetting.decimals), `${backend.label}: the jitter field shows ${driver.shownValue(JITTER_FIELD)}`);
    driver.tap(Key.A, CTRL);
    driver.type(TYPED_JITTER);
    driver.tap(Key.Enter);
    const typedJitter = roundToDecimals(Number(TYPED_JITTER), jitterSetting.decimals);
    expect(config.waves.enemySpeedJitterFraction === typedJitter && driver.shownValue(JITTER_FIELD) === typedJitter.toFixed(jitterSetting.decimals),
        `${backend.label}: typing a jitter and Enter commits it rounded to the field's decimals (${config.waves.enemySpeedJitterFraction}, shown ${driver.shownValue(JITTER_FIELD)})`);
    driver.tap(Key.Tab);
    driver.scrub(jitterField, SCRUB_STEPS * SCRUB_UNITS_PER_STEP);
    const scrubbedJitter = roundToDecimals(typedJitter + SCRUB_STEPS * jitterSetting.step, jitterSetting.decimals);
    expect(config.waves.enemySpeedJitterFraction === scrubbedJitter && driver.shownValue(JITTER_FIELD) === scrubbedJitter.toFixed(jitterSetting.decimals) && driver.focused() !== jitterField,
        `${backend.label}: dragging the unfocused jitter field sideways scrubs it ${SCRUB_STEPS} steps and leaves it unfocused (${config.waves.enemySpeedJitterFraction}, shown ${driver.shownValue(JITTER_FIELD)})`);

    exerciseResetConfirm(driver, backend, isCells);
    const reset = watchedValues(config);
    expect(reset.startLives === original.startLives && reset.jitter === original.jitter && reset.randomSeed === original.randomSeed,
        `${backend.label}: RESET then the modal's RESET restores the asset values (lives ${reset.startLives}, jitter ${reset.jitter}, seed ${reset.randomSeed})`);
    expect(driver.shownValue(LIVES_FIELD) === String(original.startLives) && driver.shownValue(SEED_FIELD) === String(original.randomSeed),
        `${backend.label}: RESET refreshes the shown values (${driver.shownValue(LIVES_FIELD)}, ${driver.shownValue(SEED_FIELD)})`);
    expect(savedSettingsOf(backend.world).size === 0, `${backend.label}: RESET forgets the saved settings too (${savedSettingsOf(backend.world).size} left)`);

    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Title && driver.menuOpen(), `${backend.label}: Enter while the menu is open does not start a game (${state.phase})`);
    expect(driver.modalCount() === ONE_OPEN, `${backend.label}: Enter on the focused RESET opens the confirmation again`);
    driver.tap(Key.Escape);
    expect(driver.modalCount() === NOT_OPEN && driver.menuOpen(), `${backend.label}: Esc closes the confirmation and keeps the menu open`);

    driver.tap(Key.Escape);
    expect(!driver.menuOpen() && backend.platform.quitCount === 0, `${backend.label}: Esc closes the menu instead of quitting (quits ${backend.platform.quitCount})`);

    await exerciseKeyboardOnly(driver, backend, isCells);

    driver.tap(Key.O);
    driver.tabTo(driver.valueOf(LIVES_FIELD));
    for (let added = 0; added < ADDED_LIVES; added++) driver.tap(Key.Right);
    driver.tap(Key.O);
    const changedLives = original.startLives + ADDED_LIVES;
    expect(!driver.menuOpen() && config.ship.startLives === changedLives, `${backend.label}: the changed lives outlive closing the menu (${config.ship.startLives})`);
    const saved = savedSettingsOf(backend.world);
    expect(saved.get(LIVES_FIELD) === changedLives && saved.get(PILOT_FIELD) === NEW_PILOT,
        `${backend.label}: the changed lives and pilot name are saved for the next session (${saved.get(LIVES_FIELD)}, ${saved.get(PILOT_FIELD)})`);

    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    expect(state.phase === SwarmPhase.Playing && state.lives === changedLives, `${backend.label}: Enter starts a game with the changed lives (${state.phase}, ${state.lives} lives)`);
    const status = driver.hudStatus();
    expect(status.startsWith(NEW_PILOT + " "), `${backend.label}: the HUD shows the pilot name beside the score ("${status}")`);
    if (isCells) expect(backend.screenText()!.includes(status), `${backend.label}: the drawn HUD reads "${status}"`);

    driver.tap(Key.Escape);
    expect(driver.pauseMenuOpen() && backend.platform.quitCount === NO_QUITS, `${backend.label}: Esc during play opens the pause menu instead of quitting (quits ${backend.platform.quitCount})`);
    driver.tap(Key.O);
    driver.step(SETTLE_FRAMES);
    expect(driver.menuOpen() && !driver.pauseMenuOpen() && state.paused, `${backend.label}: O opens the settings over the pause menu and the game stays paused`);
    driver.tap(Key.Escape);
    driver.step(SETTLE_FRAMES);
    expect(!driver.menuOpen() && driver.pauseMenuOpen() && state.paused, `${backend.label}: Esc closes those settings back to the pause menu`);
    driver.tap(Key.C, CTRL);
    expect(backend.platform.quitCount === QUIT_ONCE, `${backend.label}: Ctrl+C quits from the pause menu`);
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
    expect(allScaled(driver.rootScales(), SCALED_UI), `${label}: the title UI roots take SwarmConfig.uiScale (${driver.rootScales().join(", ")})`);
    expect(world.resources.get(UiScaleSnapping).effectiveScale(SCALED_UI) === SCALED_UI, `${label}: UI scale 1.5 is a whole ${SCALED_UNIT_WIDTH_PX} px unit, so it needs no snapping`);

    driver.click(titleButtonOf(driver.world, SwarmTitleAction.Settings));
    const scales = driver.rootScales();
    expect(driver.menuOpen() && scales.length === ROOTS_ON_TITLE_WITH_MENU && allScaled(scales, SCALED_UI),
        `${label}: clicking SETTINGS at 1.5 opens the menu, spawned at the same scale (${scales.join(", ")})`);
    expect(driver.shownValue(UI_SCALE_FIELD) === SCALED_UI.toFixed(UI_SCALE_DECIMALS), `${label}: the ui scale row shows ${driver.shownValue(UI_SCALE_FIELD)}`);

    const lives = config.ship.startLives;
    driver.reveal(driver.row(LIVES_FIELD));
    driver.clickTrack(driver.valueOf(LIVES_FIELD), driver.trackPositionOf(LIVES_FIELD, lives + 1));
    expect(config.ship.startLives === lives + 1, `${label}: clicking the lives track at ${SCALED_UI} still lands on the clicked place (${lives} -> ${config.ship.startLives})`);

    exerciseGlyphSource(driver, label, hostGlyphs);
    const scrollRegion = driver.scrollRegion();

    const uiScaleField = driver.valueOf(UI_SCALE_FIELD);
    for (let notch = 0; notch < MAX_WHEEL_NOTCHES && !driver.fullyVisible(uiScaleField); notch++) driver.wheelOver(scrollRegion, -WHEEL_DOWN);
    driver.click(uiScaleField);
    driver.tap(Key.Up);
    expect(config.uiScale === RAISED_UI_SCALE && allScaled(driver.rootScales(), RAISED_UI_SCALE),
        `${label}: ArrowUp on the ui scale field raises every root to ${RAISED_UI_SCALE} (${driver.rootScales().join(", ")})`);
    driver.tap(Key.Down);
    driver.tap(Key.Down);
    expect(config.uiScale === LOWERED_UI_SCALE && allScaled(driver.rootScales(), LOWERED_UI_SCALE),
        `${label}: ArrowDown twice lowers every root to ${LOWERED_UI_SCALE} (${driver.rootScales().join(", ")})`);

    driver.click(driver.button(SwarmSettingAction.Close));
    expect(!driver.menuOpen() && allScaled(driver.rootScales(), LOWERED_UI_SCALE), `${label}: CLOSE still works at ${LOWERED_UI_SCALE} and the title root keeps the scale`);
}

function exerciseGlyphSource(driver: SettingsDriver, label: string, hostGlyphs: SolidGlyphSource): void {
    const config = driver.world.resources.get(SwarmConfig);
    const glyphRow = driver.row(GLYPH_SOURCE_FIELD);
    const scrollRegion = driver.scrollRegion();
    driver.reveal(glyphRow);
    expect(driver.fullyVisible(glyphRow), `${label}: wheeling scrolls the font row into view`);
    const labels = driver.dropdownLabels(GLYPH_SOURCE_FIELD);
    expect(labels.length === 2 && labels[0] === PIXEL_FONT_LABEL && labels[1] === SMOOTH_FONT_LABEL, `${label}: the font dropdown offers ${PIXEL_FONT_LABEL} and ${SMOOTH_FONT_LABEL} (${labels.join(", ")})`);
    expect(config.glyphSource === UI_GLYPH_SOURCES.host && driver.glyphSource() === UI_GLYPH_SOURCES.host && driver.shownValue(GLYPH_SOURCE_FIELD) === SMOOTH_FONT_LABEL && hostGlyphs.requests > 0,
        `${label}: the glyph source starts on ${SMOOTH_FONT_LABEL} and the menu text comes from the host's glyphs (${driver.glyphSource()}, shown "${driver.shownValue(GLYPH_SOURCE_FIELD)}", ${hostGlyphs.requests} glyphs)`);

    const dropdown = driver.valueOf(GLYPH_SOURCE_FIELD);
    driver.click(dropdown);
    expect(driver.listOpen(GLYPH_SOURCE_FIELD) && driver.focused() === driver.listOf(GLYPH_SOURCE_FIELD), `${label}: clicking the glyph source dropdown opens its list with focus in it`);
    driver.click(driver.option(GLYPH_SOURCE_FIELD, PIXEL_FONT_LABEL));
    expect(config.glyphSource === UI_GLYPH_SOURCES.pixelFont && driver.glyphSource() === UI_GLYPH_SOURCES.pixelFont && !driver.listOpen(GLYPH_SOURCE_FIELD)
        && driver.shownValue(GLYPH_SOURCE_FIELD) === PIXEL_FONT_LABEL && driver.focused() === dropdown && driver.menuOpen(),
        `${label}: clicking "${PIXEL_FONT_LABEL}" switches the UI to the pixel font, closes the list and keeps the menu open (${driver.glyphSource()}, shown "${driver.shownValue(GLYPH_SOURCE_FIELD)}")`);
    const requestsOnPixelFont = hostGlyphs.requests;
    driver.wheelOver(scrollRegion, -WHEEL_DOWN);
    expect(hostGlyphs.requests === requestsOnPixelFont, `${label}: on the pixel font no glyph comes from the host (${hostGlyphs.requests - requestsOnPixelFont} more)`);
    driver.wheelOver(scrollRegion, WHEEL_DOWN);

    driver.tabTo(dropdown);
    driver.tap(Key.Down, ALT);
    expect(driver.listOpen(GLYPH_SOURCE_FIELD) && driver.focused() === driver.listOf(GLYPH_SOURCE_FIELD), `${label}: Alt+ArrowDown on the focused dropdown opens its list`);
    driver.tap(Key.Down);
    driver.tap(Key.Enter);
    expect(config.glyphSource === UI_GLYPH_SOURCES.host && driver.glyphSource() === UI_GLYPH_SOURCES.host && !driver.listOpen(GLYPH_SOURCE_FIELD) && driver.menuOpen(),
        `${label}: ArrowDown and Enter in the list choose ${SMOOTH_FONT_LABEL} and switch back to the host's glyphs (${driver.glyphSource()})`);
    driver.tap(Key.Enter);
    driver.tap(Key.Up);
    driver.tap(Key.Escape);
    expect(config.glyphSource === UI_GLYPH_SOURCES.host && !driver.listOpen(GLYPH_SOURCE_FIELD) && driver.focused() === dropdown && driver.menuOpen(),
        `${label}: Esc in the open list closes it without choosing and leaves the menu open (${config.glyphSource}, menu open ${driver.menuOpen()})`);
    driver.tap(Key.Up);
    expect(config.glyphSource === UI_GLYPH_SOURCES.pixelFont && !driver.listOpen(GLYPH_SOURCE_FIELD), `${label}: ArrowUp on the closed dropdown steps to ${PIXEL_FONT_LABEL} without opening it (${config.glyphSource})`);
    driver.type(SMOOTH_FONT_INITIAL);
    expect(config.glyphSource === UI_GLYPH_SOURCES.host && driver.shownValue(GLYPH_SOURCE_FIELD) === SMOOTH_FONT_LABEL, `${label}: typing ${SMOOTH_FONT_INITIAL} on the dropdown selects ${SMOOTH_FONT_LABEL} (${config.glyphSource})`);

    config.glyphSource = UI_GLYPH_SOURCES.pixelFont;
    driver.step(SETTLE_FRAMES);
    expect(driver.shownValue(GLYPH_SOURCE_FIELD) === PIXEL_FONT_LABEL && driver.glyphSource() === UI_GLYPH_SOURCES.pixelFont,
        `${label}: the dropdown follows SwarmConfig.glyphSource set by code (shown "${driver.shownValue(GLYPH_SOURCE_FIELD)}")`);
    config.glyphSource = UI_GLYPH_SOURCES.host;
    driver.step(SETTLE_FRAMES);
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

function windowCommands(player: MemoryHostCommandPlayer, opcode: number): number[] {
    return player.played.filter(command => command.channel === HOST_WINDOW_CHANNEL_NAME && command.opcode === opcode).map(command => command.fields[0]);
}

function reportWindow(driver: SettingsDriver, fullscreen: boolean, fullscreenSwitchable: boolean): void {
    driver.world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable, fullscreenNeedsPlayerAction: false});
    driver.step(SETTLE_FRAMES);
}

function toggleShownOn(driver: SettingsDriver, field: string): boolean | undefined {
    return driver.world.entityManager.getComponent<UiToggle>(driver.valueOf(field), UiToggle)?.on;
}

async function runHostWindowOnPixels(): Promise<void> {
    log("--- Swarm fullscreen setting and pointer hiding on a desktop window");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const player = new MemoryHostCommandPlayer();
    world.resources.getOrCreate(HostCommands).player = player;
    const driver = new SettingsDriver({label: "window", world, platform, afterStep: () => presenter.frames.splice(0), frameDigest: () => "", screenText: () => undefined});
    const config = world.resources.get(SwarmConfig), state = world.resources.get(SwarmState);
    const setFullscreen = (): number[] => windowCommands(player, HOST_WINDOW_OPCODES.setFullscreen);
    const pointerHidden = (): number[] => windowCommands(player, HOST_WINDOW_OPCODES.setPointerHidden);

    driver.step(SETTLE_FRAMES);
    expect(windowCommands(player, HOST_WINDOW_OPCODES.reportState).length === 1 && setFullscreen().length === 0,
        `window: the game asks the host for its window state once and requests nothing before it answers (${setFullscreen().length} requests)`);
    reportWindow(driver, false, SWITCHABLE);
    expect(config.fullscreen && setFullscreen().join() === String(FIELD_ON), `window: the fullscreen setting, on by default, switches a windowed host to fullscreen (${setFullscreen().join()})`);
    reportWindow(driver, true, SWITCHABLE);

    driver.tap(Key.O);
    const toggleRow = driver.row(FULLSCREEN_FIELD), scrollRegion = driver.scrollRegion();
    for (let notch = 0; notch < MAX_WHEEL_NOTCHES && !driver.fullyVisible(toggleRow); notch++) driver.wheelOver(scrollRegion, WHEEL_DOWN);
    expect(driver.fullyVisible(toggleRow) && toggleShownOn(driver, FULLSCREEN_FIELD) === true, "window: the settings menu shows the fullscreen toggle on");
    driver.click(driver.valueOf(FULLSCREEN_FIELD));
    expect(!config.fullscreen && toggleShownOn(driver, FULLSCREEN_FIELD) === false && savedSettingsOf(world).get(FULLSCREEN_FIELD) === false,
        `window: clicking the toggle turns fullscreen off and saves it (${savedSettingsOf(world).get(FULLSCREEN_FIELD)})`);
    expect(setFullscreen().join() === [FIELD_ON, FIELD_OFF].join(), `window: and asks the host for a window (${setFullscreen().join()})`);
    reportWindow(driver, false, SWITCHABLE);

    reportWindow(driver, true, SWITCHABLE);
    expect(config.fullscreen && toggleShownOn(driver, FULLSCREEN_FIELD) === true && savedSettingsOf(world).get(FULLSCREEN_FIELD) === true && setFullscreen().length === 2,
        `window: a host switch (F11, Alt+Enter) turns the setting on, shows it and saves it without asking again (${setFullscreen().length} requests)`);
    driver.tap(Key.O);

    expect(pointerHidden().length === 0, "window: the pointer stays shown on the title");
    driver.tap(Key.Enter);
    await pendingWorkSettled();
    driver.step(SETTLE_FRAMES);
    driver.tap(Key.W);
    expect(state.phase === SwarmPhase.Playing && pointerHidden().join() === String(FIELD_ON), `window: a key press during play hides the pointer (${state.phase}, ${pointerHidden().join()})`);
    world.resources.get(Input).enqueue({type: "pointerMove", ...POINTER_INSIDE, ...NO_MODIFIERS});
    driver.step(SETTLE_FRAMES);
    expect(pointerHidden().join() === [FIELD_ON, FIELD_OFF].join(), `window: moving the mouse shows it again (${pointerHidden().join()})`);
    driver.tap(Key.W);
    driver.tap(Key.Escape);
    expect(driver.pauseMenuOpen() && pointerHidden().join() === [FIELD_ON, FIELD_OFF, FIELD_ON, FIELD_OFF].join(), `window: the pause menu shows the pointer (${pointerHidden().join()})`);
}

async function runBrowserWindowOnPixels(): Promise<void> {
    log("--- Swarm fullscreen setting on a page that cannot switch");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const player = new MemoryHostCommandPlayer();
    world.resources.getOrCreate(HostCommands).player = player;
    const driver = new SettingsDriver({label: "browser", world, platform, afterStep: () => presenter.frames.splice(0), frameDigest: () => "", screenText: () => undefined});
    driver.step(SETTLE_FRAMES);
    reportWindow(driver, false, FIXED_WINDOW);
    reportWindow(driver, true, FIXED_WINDOW);
    expect(windowCommands(player, HOST_WINDOW_OPCODES.setFullscreen).length === 0 && world.resources.get(SwarmConfig).fullscreen && !savedSettingsOf(world).has(FULLSCREEN_FIELD),
        "browser: a page that cannot switch gets no fullscreen requests and its own fullscreen leaves the setting alone");
}

async function main(): Promise<void> {
    await runOnCells();
    await runCtrlCQuitsWithMenuOpen();
    await runOnPixels();
    await runAtUiScaleOnPixels();
    await runHostWindowOnPixels();
    await runBrowserWindowOnPixels();
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);

    if (failures > 0) {
        console.error(`${failures} swarm settings integration failures`);
        process.exit(1);
    }
    log("swarm settings integration test OK");
}

void main();
