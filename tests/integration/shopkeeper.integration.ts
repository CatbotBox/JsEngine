import {App, EntityQuery} from "../../src/engine/core";
import type {Component, DebugWorld, Entity} from "../../src/engine/core";
import {readFileSync} from "fs";
import {AUDIO_CHANNEL_NAME, AudioMixer, readAudioCommand} from "../../src/engine/audio";
import type {AudioClip, AudioCommand} from "../../src/engine/audio";
import {MUSIC_BUS_NAME, MusicPlayer} from "../../src/engine/audio/music";
import {HostCommandReader, HostCommands} from "../../src/engine/hostCommands";
import {GamepadButton, Input, Key, NO_MODIFIERS, PointerButton, PointerKind} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {Sprite} from "../../src/engine/rendering/2d";
import {MemorySaveDataStore, SaveData, saveDocumentText, savedEnvelopeOf} from "../../src/engine/saveData";
import {SceneLoader} from "../../src/engine/scene";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {LocalPosition} from "../../src/engine/translation";
import {UiFocus, UiInteractable, UiListSelection, UiNumberField, UiOffset, UiRect, UiSlider, UiText, UiTooltip} from "../../src/engine/ui";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalScreen} from "../support/terminalScreen";
import {SHOPKEEPER_PROJECT, startCellsDemo} from "../support/demoProjects";
import {Customer, ShelfItem, ShopDaySummary, ShopMenuAction, ShopMenuButton, ShopPauseMenu, ShopSalePopup, ShopTitle, ShopUi, ShopVolume, ShopVolumeSlider} from "../../demo/shopkeeper/scripts/components";
import {SHOP_SCENE_FILE, TITLE_SCENE_FILE} from "../../demo/shopkeeper/scripts/shopFlow";
import {openingAskOf} from "../../demo/shopkeeper/scripts/shopRules";
import {RUN_OPTIONS_DOCUMENT, SHOP_DOCUMENT, SHOP_RECORD_DOCUMENT, SHOP_RECORDS_DOCUMENT, VOLUMES_DOCUMENT} from "../../demo/shopkeeper/scripts/shopSave";
import {EFFECTS_BUS} from "../../demo/shopkeeper/scripts/shopSounds";
import {ShopConfig, ShopPhase, ShopState} from "../../demo/shopkeeper/generated/config";
import type {Difficulty, HintText} from "../../demo/shopkeeper/generated/config";

const SEED = 20261209;
const FRAME_MS = 1000 / 60;
const SIZE = {columns: 80, rows: 24};
const MAX_WAIT_FRAMES = 1200;
const MAX_SCENE_FRAMES = 60;
const NEXT_TASK_DELAY_MS = 0;
const KEY_FRAMES = 2;
const SETTLE_FRAMES = 5;
const PAUSE_FRAMES = 30;
const POTION = 0;
const BREAD = 1;
const LANTERN = 3;
const LOW_OFFER_GOLD = 5;
const HIGHEST_PRICE_GOLD = 14;
const ABOVE_LIST_OFFER_GOLD = 9;
const TWO_TRIES = 2;
const ONE_TRY = 1;
const STEEP_ASK_GOLD = 20;
const RAISED_OFFER_GOLD = 10;
const FAIR_ASK_GOLD = 13;
const FAIR_SALE_MARGIN_GOLD = 7;
const OUTRAGEOUS_ASK_GOLD = 999;
const BARGAIN_HUNTER = 0;
const BARGAIN_OFFER_GOLD = 6;
const BARGAIN_LIMIT_GOLD = 10;
const BELOW_LIST_ASK_GOLD = 11;
const THREE_TRIES = 3;
const STARTING_GOLD = 40;
const FIRST_RENT_GOLD = 8;
const NO_GOLD = 0;
const EMPTY_SHELF = 0;
const FIRST_DAY = 1;
const SHOWN = 1;
const PAD = 0;
const PAD_ID = "scripted pad";
const STANDARD_MAPPING = true;
const PRESSED = true;
const RELEASED = false;
const FULL_PRESS = 1;
const NO_PRESS = 0;
const HALF = 0.5;
const MIDDLE_ASK_GOLD = 10;
const TWO_STEPS = 2;
const PAD_SALE_OFFER_GOLD = 4;
const PAST_LAST_ITEM_PRESSES = LANTERN + 2;
const DEED_SOUND_FILE = "demo/shopkeeper/sounds/deed.wav";
const SLIDER_TRACK_START_UNITS = 1.5;
const SILENT = 0;
const FULL_VOLUME = 1;
const MUSIC_STEPS_UP = 3;
const RAISED_MUSIC_VOLUME = 0.3;
const LOWERED_SOUND_VOLUME = 0.9;
const NO_CUSTOMER_X = Number.NaN;
const EMPTY_FLOOR_X = 30;
const EMPTY_FLOOR_Y = 10;
const LINE_BREAK = "\n";
const ASK_STEPPER_ROW = / Sell \d+g +- +\d+ +\+ +Ask +No /;
const EASY_NAME = "Easy";
const NORMAL_NAME = "Normal";
const HARD_NAME = "Hard";
const NOT_LISTED = -1;
const ORIGINAL_RENT_RISE_GOLD = 2;
const ORIGINAL_DEED_GOLD = 200;
const ORIGINAL_CUSTOMERS_PER_DAY = 6;
const SPARE_GOLD = 10;
const FIRST_RANK = 0;
const SECOND_RANK = 1;
const SECOND_RANK_NUMBER = 2;
const EASY_WINS = 2;
const OLDER_RECORD_VERSION = 1;
const OLDER_RECORD_DAYS = 7;
const OLDER_SHOP_VERSION = 2;
const OLDER_SAVE_DAY = 3;
const OLDER_SAVE_GOLD = 55;
const OLDER_SAVE_STOCK = [1, 2, 3, 0];
const OLDER_SAVE_CUSTOMERS = 2;
const OLDER_SAVE_SALES = 1;
const OLDER_SAVE_EARNED_GOLD = 5;
const OLDER_SAVE_LEDGER = ["Sold Bread: 5g (+3)."];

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

function pendingWorkSettled(): Promise<void> {
    return new Promise(done => setTimeout(done, NEXT_TASK_DELAY_MS));
}

interface Shop {
    readonly world: DebugWorld;
    readonly platform: MemoryPlatform;
    readonly screen: TerminalScreen;
    step(frames?: number): void;
    state(): ShopState;
    shopUi(): ShopUi;
    tap(key: Key): void;
    tapPad(button: GamepadButton): void;
    click(button: Entity): void;
    clickAt(x: number, y: number): void;
    touchAt(x: number, y: number): void;
    waitFor(phase: ShopPhase): boolean;
    enterScene(path: string): Promise<boolean>;
    customer(): Customer | undefined;
    customerX(): number;
    menuButton(action: ShopMenuAction): Entity;
    focusedMenuAction(): ShopMenuAction | undefined;
    musicTrack(): AudioClip | undefined;
    busVolume(name: string): number | undefined;
    paused(): boolean;
}

async function openGame(store: MemorySaveDataStore, audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const platform = new MemoryPlatform({fileSource: nodePlatform().files});
    const terminal = new MemoryTerminal(SIZE);
    const screen = new TerminalScreen(SIZE.columns, SIZE.rows);
    const world = new App({platform}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    world.resources.insert(new Random(SEED));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SHOPKEEPER_PROJECT);
    if (audio !== undefined) world.resources.getOrCreate(HostCommands).player = audio;
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    const customers = new EntityQuery(world, [Customer]);
    const walkers = new EntityQuery(world, [Customer, LocalPosition]);
    const shopUis = new EntityQuery(world, [ShopUi]);
    const menuButtons = new EntityQuery(world, [ShopMenuButton]);
    const step = (frames = 1) => {
        for (let frame = 0; frame < frames; frame++) {
            const before = terminal.length;
            world.step(FRAME_MS);
            screen.write(terminal.text().slice(before));
        }
    };
    const state = () => world.resources.get(ShopState);
    const scenePath = () => world.resources.get(SceneLoader).active()?.path;
    const clickAt = (x: number, y: number) => {
        input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
        input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        step(KEY_FRAMES);
        input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        step(KEY_FRAMES);
    };
    const touchAt = (x: number, y: number) => {
        input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS});
        step(KEY_FRAMES);
        input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS});
        step(KEY_FRAMES);
    };
    return {
        world, platform, screen, step, state, clickAt, touchAt,
        shopUi: () => shopUis.getSingleton({shopUi: ShopUi}).shopUi,
        tap: key => {
            pressKey(world, key);
            step(KEY_FRAMES);
            releaseKey(world, key);
            step(KEY_FRAMES);
        },
        tapPad: button => {
            input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: PRESSED, value: FULL_PRESS});
            step(KEY_FRAMES);
            input.enqueue({type: "gamepadButton", pad: PAD, button, pressed: RELEASED, value: NO_PRESS});
            step(KEY_FRAMES);
        },
        click: button => {
            const rect = world.entityManager.getComponent<UiRect>(button, UiRect)!;
            clickAt(rect.x + rect.width * HALF, rect.y + rect.height * HALF);
        },
        waitFor: phase => {
            for (let frame = 0; frame < MAX_WAIT_FRAMES && state().phase !== phase; frame++) step();
            step(KEY_FRAMES);
            return state().phase === phase;
        },
        enterScene: async path => {
            for (let frame = 0; frame < MAX_SCENE_FRAMES && scenePath() !== path; frame++) {
                await pendingWorkSettled();
                step();
            }
            step(SETTLE_FRAMES);
            return scenePath() === path;
        },
        customer: () => {
            let found: Customer | undefined;
            customers.stream({read: {customer: Customer}}).forEach(({customer}) => {
                if (!customer.leaving) found = customer as Customer;
            });
            return found;
        },
        customerX: () => {
            let x = NO_CUSTOMER_X;
            walkers.stream({read: {position: LocalPosition}}).forEach(({position}) => {
                x = position.x;
            });
            return x;
        },
        menuButton: action => {
            let found: Entity | undefined;
            menuButtons.stream({read: {button: ShopMenuButton}}, {includeEntity: true}).forEach(({entity, button}) => {
                if (button.action === action) found = entity;
            });
            if (found === undefined) throw new Error(`no ${action} menu button`);
            return found;
        },
        focusedMenuAction: () => {
            const focused = world.resources.get(UiFocus).focused;
            return world.entityManager.exists(focused) ? world.entityManager.getComponent<ShopMenuButton>(focused, ShopMenuButton)?.action : undefined;
        },
        musicTrack: () => world.resources.get(MusicPlayer).track,
        busVolume: name => world.resources.get(AudioMixer).buses.find(bus => bus.name === name)?.volume,
        paused: () => state().paused && new EntityQuery(world, [ShopPauseMenu]).entityCountIncludingDisabled() > 0,
    };
}

function component<T extends Component>(shop: Shop, entity: Entity, ctor: new () => T): T {
    const found = shop.world.entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`${shop.world.entityManager.nameOf(entity)} has no ${ctor.name}`);
    return found;
}

function setCustomer(shop: Shop, item: number, offerGold: number, highestPriceGold: number, patience: number): Customer {
    const customer = shop.customer()!;
    customer.item = item;
    customer.offer = offerGold;
    customer.highestPrice = highestPriceGold;
    customer.patience = patience;
    shop.step(KEY_FRAMES);
    return customer;
}

function ask(shop: Shop, gold: number): void {
    component(shop, shop.shopUi().ask, UiNumberField).value = gold;
    shop.tap(Key.A);
}

function shownLanternSlots(shop: Shop): number {
    let shown = 0;
    new EntityQuery(shop.world, [ShelfItem, Sprite]).stream({read: {shelfItem: ShelfItem, sprite: Sprite}}).forEach(({shelfItem, sprite}) => {
        if (shelfItem.item === LANTERN && sprite.opacity === SHOWN) shown++;
    });
    return shown;
}

function volumeSlider(shop: Shop, volume: ShopVolume): Entity {
    let found: Entity | undefined;
    new EntityQuery(shop.world, [ShopVolumeSlider]).stream({read: {slider: ShopVolumeSlider}}, {includeEntity: true}).forEach(({entity, slider}) => {
        if (slider.volume === volume) found = entity;
    });
    if (found === undefined) throw new Error(`no ${volume} volume slider`);
    return found;
}

type BusGainCommand = Extract<AudioCommand, {readonly kind: "setBusGain"}>;

interface SalePopupView {
    readonly text: string;
    readonly y: number;
}

function salePopups(shop: Shop): SalePopupView[] {
    const popups: SalePopupView[] = [];
    new EntityQuery(shop.world, [ShopSalePopup, UiText, UiOffset]).stream({read: {text: UiText, offset: UiOffset}}).forEach(({text, offset}) => {
        popups.push({text: text.text, y: offset.y});
    });
    return popups;
}

function framesFor(durationMs: number): number {
    return Math.ceil(durationMs / FRAME_MS);
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
    return left.length === right.length && left.every((byte, i) => byte === right[i]);
}

function audioCommandsOf(player: MemoryHostCommandPlayer): AudioCommand[] {
    const reader = new HostCommandReader(), commands: AudioCommand[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel === AUDIO_CHANNEL_NAME) commands.push(readAudioCommand(reader));
        }
    }
    return commands;
}

function playsOf(player: MemoryHostCommandPlayer, soundFile: string): number {
    const sound = new Uint8Array(readFileSync(soundFile));
    const soundClips = new Set<number>();
    let plays = 0;
    for (const command of audioCommandsOf(player)) {
        if (command.kind === "loadClip" && sameBytes(new Uint8Array(command.bytes), sound)) soundClips.add(command.clip);
        else if (command.kind === "play" && soundClips.has(command.clip)) plays++;
    }
    return plays;
}

function refuseUntil(shop: Shop, phase: ShopPhase): void {
    while (shop.state().phase !== phase && shop.waitFor(ShopPhase.Haggling)) shop.tap(Key.R);
    shop.waitFor(phase);
}

function customerCount(shop: Shop): number {
    return new EntityQuery(shop.world, [Customer]).entityCountIncludingDisabled();
}

async function checkTitleAndNewShop(shop: Shop, store: MemorySaveDataStore, config: ShopConfig): Promise<void> {
    shop.step(SETTLE_FRAMES);
    const title = shop.screen.text();
    expect(title.includes("S H O P K E E P E R") && title.includes("Haggle, restock and pay the rent until the shop is yours.") && title.includes("New shop") && title.includes("Quit"),
        "the title shows the name, the pitch and the menu at 80x24");
    expect(!title.includes("Continue") && !title.includes("Best:"), "without a saved shop or a record the title offers no Continue and shows no best");
    expect(shop.focusedMenuAction() === ShopMenuAction.NewShop && shop.musicTrack() === config.music.title, "New shop has the focus and the title tune plays");
    shop.tap(Key.Down);
    const afterDown = shop.focusedMenuAction();
    shop.tap(Key.Down);
    const afterWrap = shop.focusedMenuAction();
    const keysHint = showsEveryLine(shop, config.hints.title.keys);
    shop.tapPad(GamepadButton.DPadUp);
    expect(afterDown === ShopMenuAction.Quit && afterWrap === ShopMenuAction.NewShop && shop.focusedMenuAction() === ShopMenuAction.Quit, "Down and the D-pad move between the title buttons and wrap");
    expect(keysHint && showsEveryLine(shop, config.hints.title.pad), "the title hint names keys after a key press and pad buttons after a pad press");
    shop.tap(Key.Up);
    shop.tap(Key.Escape);
    expect(shop.focusedMenuAction() === ShopMenuAction.Quit && shop.platform.quitCount === 0, "Esc on the title moves to Quit without quitting");
    shop.touchAt(EMPTY_FLOOR_X, EMPTY_FLOOR_Y);
    expect(showsEveryLine(shop, config.hints.title.touch), "a touch on the title switches its hint to tap wording");
    shop.click(shop.menuButton(ShopMenuAction.NewShop));
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.state().day === FIRST_DAY && shop.state().gold === STARTING_GOLD && shop.state().phase !== ShopPhase.Title,
        "clicking New shop opens day 1 of a fresh shop");
    await shop.world.resources.get(SaveData).flush();
    expect(store.texts.has(SHOP_DOCUMENT.key) && shop.musicTrack() === config.music.shop, "a new shop is saved at once and the shop tune takes over");
}

function checkPause(shop: Shop, config: ShopConfig): void {
    expect(shop.waitFor(ShopPhase.Arriving), "the first customer comes through the door");
    shop.step(PAUSE_FRAMES);
    shop.tap(Key.Escape);
    const pausedX = shop.customerX();
    shop.step(PAUSE_FRAMES);
    expect(shop.paused() && shop.screen.text().includes("Paused") && shop.customerX() === pausedX && shop.focusedMenuAction() === ShopMenuAction.Resume,
        "Esc pauses: the menu opens on Resume and the arriving customer stands still");
    expect(shop.world.resources.get(MusicPlayer).duckVolume === config.music.pausedVolume, "pausing ducks the music");
    shop.tap(Key.Enter);
    shop.step(PAUSE_FRAMES);
    expect(!shop.state().paused && !shop.screen.text().includes("Paused") && shop.customerX() > pausedX && shop.world.resources.get(MusicPlayer).duckVolume === FULL_VOLUME,
        "Enter on Resume closes the menu, lifts the duck and the customer walks on");
    shop.tapPad(GamepadButton.Start);
    const padPaused = shop.paused();
    const padHint = showsEveryLine(shop, config.hints.pause.pad);
    shop.tapPad(GamepadButton.Start);
    expect(padPaused && !shop.state().paused, "pad Start pauses and resumes");
    expect(padHint, "the pause menu opened with the pad names pad buttons");
    shop.click(shop.menuButton(ShopMenuAction.Pause));
    const clickPaused = shop.paused();
    shop.click(shop.menuButton(ShopMenuAction.Resume));
    expect(clickPaused && !shop.state().paused, "the HUD Pause button and the Resume button work with the pointer");
}

async function checkVolumes(shop: Shop, store: MemorySaveDataStore): Promise<void> {
    shop.tap(Key.Escape);
    shop.tap(Key.Down);
    const slider = component(shop, volumeSlider(shop, ShopVolume.Music), UiRect);
    shop.clickAt(slider.x + SLIDER_TRACK_START_UNITS, slider.y + slider.height * HALF);
    const clickedVolume = shop.busVolume(MUSIC_BUS_NAME);
    for (let press = 0; press < MUSIC_STEPS_UP; press++) shop.tap(Key.Right);
    shop.tapPad(GamepadButton.DPadDown);
    shop.tapPad(GamepadButton.DPadLeft);
    expect(clickedVolume === SILENT && shop.busVolume(MUSIC_BUS_NAME) === RAISED_MUSIC_VOLUME && shop.busVolume(EFFECTS_BUS) === LOWERED_SOUND_VOLUME,
        `a click on the music slider, Right on the music row and the D-pad on the sound row set the bus volumes (${clickedVolume}, ${shop.busVolume(MUSIC_BUS_NAME)}, ${shop.busVolume(EFFECTS_BUS)})`);
    expect(shop.screen.text().includes("30%") && shop.screen.text().includes("90%"), "the sliders show the volumes");
    await shop.world.resources.get(SaveData).flush();
    expect(store.texts.has(VOLUMES_DOCUMENT.key), "volume changes are saved");
    shop.tap(Key.Escape);
}

async function checkBackToTitleFromPause(shop: Shop, config: ShopConfig): Promise<void> {
    shop.tap(Key.Escape);
    shop.tap(Key.Up);
    const chosen = shop.focusedMenuAction();
    shop.tap(Key.Enter);
    expect(chosen === ShopMenuAction.BackToTitle && await shop.enterScene(TITLE_SCENE_FILE) && shop.state().phase === ShopPhase.Title && !shop.state().paused && customerCount(shop) === 0,
        "Up from Resume reaches Back to title, which clears the shop and loads the title");
    expect(shop.screen.text().includes("Continue") && shop.focusedMenuAction() === ShopMenuAction.Continue && shop.musicTrack() === config.music.title,
        "the title offers Continue first and the title tune returns");
    shop.tap(Key.Enter);
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.state().day === FIRST_DAY && shop.state().gold === STARTING_GOLD && shop.state().phase !== ShopPhase.Title && shop.musicTrack() === config.music.shop,
        "Continue reopens the saved shop");
}

function difficultyIndex(config: ShopConfig, name: string): number {
    const index = config.difficulties.findIndex(difficulty => difficulty.name === name);
    if (index === NOT_LISTED) throw new Error(`no ${name} difficulty in the config`);
    return index;
}

function difficultyNamed(config: ShopConfig, name: string): Difficulty {
    return config.difficulties[difficultyIndex(config, name)];
}

function rentOn(difficulty: Difficulty, day: number): number {
    return difficulty.rent.firstDayGold + difficulty.rent.risePerDayGold * (day - FIRST_DAY);
}

function shownDifficulty(shop: Shop): string {
    const title = new EntityQuery(shop.world, [ShopTitle]).getSingleton({title: ShopTitle}).title;
    return component(shop, title.difficulty, UiText).text;
}

function hudShows(shop: Shop, difficultyName: string, day: number, gold: number, deedGold: number): boolean {
    const shopUi = shop.shopUi(), screen = shop.screen.text(), deedBar = component(shop, shopUi.deedBar, UiSlider);
    return component(shop, shopUi.difficulty, UiText).text === difficultyName && screen.includes(` ${difficultyName} `) && screen.includes(` Day ${day} `)
        && screen.includes(` Gold ${gold}g `) && screen.includes(`Deed ${gold}/${deedGold}g`) && deedBar.value === Math.min(gold, deedGold) && deedBar.max === deedGold;
}

function tapOn(shop: Shop, button: Entity): void {
    const rect = component(shop, button, UiRect);
    shop.touchAt(rect.x + rect.width * HALF, rect.y + rect.height * HALF);
}

function storedData(store: MemorySaveDataStore, key: string): unknown {
    const text = store.texts.get(key);
    return text === undefined ? undefined : savedEnvelopeOf(text)?.data;
}

function storedVersion(store: MemorySaveDataStore, key: string): number | undefined {
    const text = store.texts.get(key);
    return text === undefined ? undefined : savedEnvelopeOf(text)?.version;
}

function storedRecords(store: MemorySaveDataStore): Record<string, {days: number; goldLeft: number}[]> {
    return (storedData(store, SHOP_RECORDS_DOCUMENT.key) ?? {}) as Record<string, {days: number; goldLeft: number}[]>;
}

function winToday(shop: Shop, difficulty: Difficulty, goldLeft: number): void {
    shop.state().gold = difficulty.deedGold + rentOn(difficulty, shop.state().day) + goldLeft;
    refuseUntil(shop, ShopPhase.Won);
}

async function backToTitleFromPause(shop: Shop): Promise<boolean> {
    shop.tap(Key.Escape);
    shop.tap(Key.Up);
    shop.tap(Key.Enter);
    return shop.enterScene(TITLE_SCENE_FILE);
}

async function checkDifficultyChoice(): Promise<void> {
    const store = new MemorySaveDataStore();
    const picker = await openGame(store);
    const config = picker.world.resources.get(ShopConfig);
    const easy = difficultyNamed(config, EASY_NAME), normal = difficultyNamed(config, NORMAL_NAME), hard = difficultyNamed(config, HARD_NAME);
    picker.step(SETTLE_FRAMES);
    expect(shownDifficulty(picker) === NORMAL_NAME && picker.screen.text().includes(`Start ${normal.startingGold}g`) && picker.screen.text().includes(`Deed ${normal.deedGold}g`),
        "the title starts on Normal and shows its terms");
    picker.tap(Key.Right);
    const afterRight = shownDifficulty(picker), hardTerms = picker.screen.text().includes(`Deed ${hard.deedGold}g`);
    picker.tapPad(GamepadButton.DPadRight);
    const afterPad = shownDifficulty(picker);
    picker.click(picker.menuButton(ShopMenuAction.NextDifficulty));
    const afterClick = shownDifficulty(picker);
    tapOn(picker, picker.menuButton(ShopMenuAction.PreviousDifficulty));
    expect(afterRight === HARD_NAME && hardTerms && afterPad === EASY_NAME && afterClick === NORMAL_NAME && shownDifficulty(picker) === EASY_NAME,
        `Right, the D-pad, a click on > and a tap on < step the difficulty and wrap (${afterRight}, ${afterPad}, ${afterClick}, ${shownDifficulty(picker)})`);
    picker.click(picker.menuButton(ShopMenuAction.NewShop));
    expect(await picker.enterScene(SHOP_SCENE_FILE) && picker.state().difficulty === difficultyIndex(config, EASY_NAME) && picker.state().gold === easy.startingGold,
        "New shop starts with the chosen difficulty's starting gold");
    picker.step(SETTLE_FRAMES);
    expect(hudShows(picker, EASY_NAME, FIRST_DAY, easy.startingGold, easy.deedGold) && picker.screen.text().includes(`Rent ${easy.rent.firstDayGold}g`),
        "the HUD shows the difficulty, its rent and its deed price and progress at 80x24");
    await picker.world.resources.get(SaveData).flush();
    expect(storedVersion(store, SHOP_DOCUMENT.key) === SHOP_DOCUMENT.version && (storedData(store, SHOP_DOCUMENT.key) as {difficulty?: string}).difficulty === EASY_NAME
        && (storedData(store, RUN_OPTIONS_DOCUMENT.key) as {difficulty?: string}).difficulty === EASY_NAME, "the shop save and the run options name the difficulty");

    expect(await backToTitleFromPause(picker) && picker.screen.text().includes(`Continue (${EASY_NAME})`), "the title names the saved shop's difficulty on Continue");
    picker.tap(Key.Right);
    picker.tap(Key.Right);
    const chosenBeforeContinue = shownDifficulty(picker);
    picker.tap(Key.Enter);
    expect(chosenBeforeContinue === HARD_NAME && await picker.enterScene(SHOP_SCENE_FILE) && picker.state().difficulty === difficultyIndex(config, EASY_NAME) && picker.state().gold === easy.startingGold,
        "Continue keeps the saved shop's difficulty whatever the title has chosen");

    winToday(picker, easy, SPARE_GOLD);
    const firstWin = picker.screen.text();
    expect(firstWin.includes(`the shop is yours! (${EASY_NAME})`) && firstWin.includes(`Rank #1 on ${EASY_NAME}`) && firstWin.includes("New best!"), "the first Easy win ranks first and is a new best");
    picker.tapPad(GamepadButton.South);
    expect(picker.state().difficulty === difficultyIndex(config, EASY_NAME) && picker.state().gold === easy.startingGold && picker.state().bestDays === FIRST_DAY,
        "starting over after a win keeps the difficulty and its best");
    winToday(picker, easy, NO_GOLD);
    const secondWin = picker.screen.text();
    expect(secondWin.includes(`Rank #${SECOND_RANK_NUMBER} on ${EASY_NAME}`) && !secondWin.includes("New best!") && secondWin.includes("Best: 1 day"),
        "an equally fast win with less gold left ranks second, under the best");
    await picker.world.resources.get(SaveData).flush();
    const records = storedRecords(store);
    expect(Object.keys(records).join() === EASY_NAME && records[EASY_NAME].length === EASY_WINS && records[EASY_NAME][FIRST_RANK].goldLeft === SPARE_GOLD && records[EASY_NAME][SECOND_RANK].goldLeft === NO_GOLD,
        "the records are kept per difficulty, fewest days first and more gold left as the tiebreak");

    picker.tapPad(GamepadButton.DPadRight);
    picker.tapPad(GamepadButton.South);
    expect(await picker.enterScene(TITLE_SCENE_FILE) && shownDifficulty(picker) === HARD_NAME && picker.screen.text().includes("No deed bought yet"), "the title shows no best for a difficulty never won");
    picker.tap(Key.Right);
    expect(shownDifficulty(picker) === EASY_NAME && picker.screen.text().includes("Best: the deed in 1 day"), "the title shows the selected difficulty's best");
    await picker.world.resources.get(SaveData).flush();
    picker.world.stop();

    const reopened = await openGame(store);
    reopened.step(SETTLE_FRAMES);
    expect(shownDifficulty(reopened) === EASY_NAME, "a reopened world remembers the chosen difficulty");
    reopened.world.stop();
}

async function checkOlderSaves(): Promise<void> {
    const store = new MemorySaveDataStore([
        [SHOP_RECORD_DOCUMENT.key, saveDocumentText(OLDER_RECORD_VERSION, {fewestDaysToDeed: OLDER_RECORD_DAYS})],
        [SHOP_DOCUMENT.key, saveDocumentText(OLDER_SHOP_VERSION, {
            day: OLDER_SAVE_DAY, gold: OLDER_SAVE_GOLD, stock: OLDER_SAVE_STOCK, customersServed: OLDER_SAVE_CUSTOMERS,
            salesToday: OLDER_SAVE_SALES, earnedToday: OLDER_SAVE_EARNED_GOLD, spentToday: NO_GOLD, rentPaid: NO_GOLD, ledger: OLDER_SAVE_LEDGER,
        })],
    ]);
    const older = await openGame(store);
    const config = older.world.resources.get(ShopConfig), normal = difficultyNamed(config, NORMAL_NAME);
    older.step(SETTLE_FRAMES);
    expect(shownDifficulty(older) === NORMAL_NAME && older.screen.text().includes(`Best: the deed in ${OLDER_RECORD_DAYS} days`) && older.screen.text().includes(`Continue (${NORMAL_NAME})`),
        "an older single record shows as Normal's best and an older shop save offers to continue as Normal");
    await older.world.resources.get(SaveData).flush();
    const records = storedRecords(store);
    expect(!store.texts.has(SHOP_RECORD_DOCUMENT.key) && Object.keys(records).join() === NORMAL_NAME && records[NORMAL_NAME][FIRST_RANK].days === OLDER_RECORD_DAYS && records[NORMAL_NAME][FIRST_RANK].goldLeft === NO_GOLD,
        "the older record moves into Normal's list and its document is removed");
    older.tap(Key.Enter);
    expect(await older.enterScene(SHOP_SCENE_FILE) && older.state().difficulty === difficultyIndex(config, NORMAL_NAME) && older.state().day === OLDER_SAVE_DAY && older.state().gold === OLDER_SAVE_GOLD
        && older.state().customersServed === OLDER_SAVE_CUSTOMERS && older.state().ledger.join() === OLDER_SAVE_LEDGER.join() && older.state().bestDays === OLDER_RECORD_DAYS,
        "an older shop save continues as Normal with its day, gold, customers and ledger");
    older.step(SETTLE_FRAMES);
    expect(hudShows(older, NORMAL_NAME, OLDER_SAVE_DAY, OLDER_SAVE_GOLD, normal.deedGold) && older.screen.text().includes(`Rent ${rentOn(normal, OLDER_SAVE_DAY)}g`) && older.screen.text().includes(`Best ${OLDER_RECORD_DAYS} days`),
        "the HUD shows Normal's rent for the restored day and the migrated best");
    older.world.stop();
}

function showsEveryLine(shop: Shop, text: string): boolean {
    const screen = shop.screen.text();
    return text.split(LINE_BREAK).every(line => screen.includes(line));
}

function lineCountOf(text: string): number {
    return text.split(LINE_BREAK).length;
}

function checkHintLines(config: ShopConfig): void {
    const uneven = (Object.entries(config.hints) as [string, HintText][])
        .filter(([, hint]) => lineCountOf(hint.pad) !== lineCountOf(hint.keys) || lineCountOf(hint.touch) !== lineCountOf(hint.keys))
        .map(([name]) => name);
    expect(uneven.length === 0, `every hint has as many lines for keys, pad and touch, so a device switch never moves the layout (${uneven.join(", ")})`);
}

function checkHaggleHints(shop: Shop, config: ShopConfig): void {
    const hints = config.hints, sellTooltip = () => component(shop, shop.shopUi().sellButton, UiTooltip).text;
    shop.tapPad(GamepadButton.LeftBumper);
    expect(showsEveryLine(shop, hints.answers.pad) && showsEveryLine(shop, hints.restock.pad) && sellTooltip() === hints.sellTip.pad && !shop.screen.text().includes(hints.answers.keys),
        "after a pad press the answer line, the restock hint and the tooltips name pad buttons at 80x24");
    shop.touchAt(EMPTY_FLOOR_X, EMPTY_FLOOR_Y);
    expect(showsEveryLine(shop, hints.answers.touch) && showsEveryLine(shop, hints.restock.touch) && sellTooltip() === hints.sellTip.touch,
        "after a touch the hints use tap wording");
    shop.tap(Key.Z);
    expect(showsEveryLine(shop, hints.answers.keys) && showsEveryLine(shop, hints.restock.keys) && sellTooltip() === hints.sellTip.keys,
        "a key press brings the key hints back");
}

function checkPausedShopIgnoresInput(shop: Shop): void {
    const goldBefore = shop.state().gold;
    shop.tap(Key.Escape);
    shop.click(shop.shopUi().sellButton);
    shop.tap(Key.S);
    shop.tapPad(GamepadButton.South);
    expect(shop.paused() && shop.state().phase === ShopPhase.Haggling && shop.state().gold === goldBefore, "while paused the shop's buttons, keys and pad do nothing");
    shop.tap(Key.Escape);
    expect(!shop.state().paused && shop.state().phase === ShopPhase.Haggling, "Esc resumes the haggle");
}

async function main(): Promise<void> {
    const store = new MemorySaveDataStore();
    const shop = await openGame(store);
    const config = shop.world.resources.get(ShopConfig), normal = difficultyNamed(config, NORMAL_NAME);
    expect(normal.startingGold === STARTING_GOLD && normal.rent.firstDayGold === FIRST_RENT_GOLD && normal.rent.risePerDayGold === ORIGINAL_RENT_RISE_GOLD
        && normal.deedGold === ORIGINAL_DEED_GOLD && normal.customersPerDay === ORIGINAL_CUSTOMERS_PER_DAY, "Normal keeps the original tuning");

    checkHintLines(config);
    await checkTitleAndNewShop(shop, store, config);
    checkPause(shop, config);
    await checkVolumes(shop, store);
    await checkBackToTitleFromPause(shop, config);

    expect(shop.waitFor(ShopPhase.Haggling), "the first customer walks to the counter");
    checkPausedShopIgnoresInput(shop);
    expect(hudShows(shop, NORMAL_NAME, FIRST_DAY, STARTING_GOLD, normal.deedGold) && shop.screen.text().includes(`Rent ${FIRST_RENT_GOLD}g`) && shop.screen.text().includes("Patience"), "the HUD shows the difficulty, the rent and the deed progress and the dialogue opens at 80x24");
    expect(shop.screen.text().includes(`${config.customerKinds[shop.customer()!.kind].name}: "`), "the dialogue names the customer's kind");
    checkHaggleHints(shop, config);
    expect(shop.screen.text().includes("S sell  A ask (-/+)  R refuse") && ASK_STEPPER_ROW.test(shop.screen.text()) && shop.screen.text().includes(" No ") && shop.screen.text().includes("Pause"), "the dialogue shows the step buttons and the key hints, and the HUD a Pause button, at 80x24");

    const askField = component(shop, shop.shopUi().ask, UiNumberField);
    const stepGold = config.haggle.askStepGold;
    expect(askField.value === openingAskOf(config, shop.customer()!) && askField.value > shop.customer()!.offer, "the ask opens above the customer's offer");
    askField.value = MIDDLE_ASK_GOLD;
    shop.click(shop.shopUi().askMoreButton);
    const afterMoreButton = askField.value;
    shop.click(shop.shopUi().askLessButton);
    shop.click(shop.shopUi().askLessButton);
    expect(afterMoreButton === MIDDLE_ASK_GOLD + stepGold && askField.value === MIDDLE_ASK_GOLD - stepGold, "the + and - buttons step the ask by the configured gold");
    askField.value = MIDDLE_ASK_GOLD;
    shop.tap(Key.Equal);
    shop.tap(Key.Right);
    const afterMoreKeys = askField.value;
    shop.tap(Key.Minus);
    shop.tap(Key.Left);
    shop.tap(Key.Left);
    expect(afterMoreKeys === MIDDLE_ASK_GOLD + TWO_STEPS * stepGold && askField.value === MIDDLE_ASK_GOLD - stepGold, "= and Right raise the ask, - and Left lower it");
    askField.value = MIDDLE_ASK_GOLD;
    shop.tapPad(GamepadButton.DPadRight);
    const afterPadRight = askField.value;
    shop.tapPad(GamepadButton.DPadLeft);
    shop.tapPad(GamepadButton.DPadLeft);
    expect(afterPadRight === MIDDLE_ASK_GOLD + stepGold && askField.value === MIDDLE_ASK_GOLD - stepGold, "the pad's D-pad steps the ask");
    askField.value = config.haggle.highestAsk;
    shop.tap(Key.Equal);
    const atHighest = askField.value;
    askField.value = askField.min;
    shop.tap(Key.Minus);
    shop.click(shop.shopUi().askLessButton);
    expect(atHighest === config.haggle.highestAsk && askField.value === askField.min, "stepping stops at the field's limits");

    const haggled = setCustomer(shop, POTION, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    ask(shop, STEEP_ASK_GOLD);
    expect(shop.state().phase === ShopPhase.Haggling && haggled.patience === ONE_TRY && haggled.offer === RAISED_OFFER_GOLD, "a steep ask costs patience and the customer raises the offer halfway to their limit");
    expect(shop.screen.text().includes(`"Way too steep! I'll do ${RAISED_OFFER_GOLD}g."`), "an ask far over the limit gets the steep reply with the raised offer");
    expect(shop.screen.text().includes("Last chance!"), "the dialogue warns when one try is left");
    askField.value = FAIR_ASK_GOLD;
    shop.tapPad(GamepadButton.West);
    expect(shop.state().gold === STARTING_GOLD + FAIR_ASK_GOLD && shop.state().stock[POTION] === 1, "an ask within the limit, asked with the pad, sells at the asked price");
    expect(shop.state().ledger.at(-1) === `Sold Potion: ${FAIR_ASK_GOLD}g (+${FAIR_SALE_MARGIN_GOLD}).`, "the sale line shows the margin over the item's cost");

    expect(shop.waitFor(ShopPhase.Haggling), "a bargain hunter arrives");
    const bargainHunter = setCustomer(shop, POTION, BARGAIN_OFFER_GOLD, BARGAIN_LIMIT_GOLD, THREE_TRIES);
    bargainHunter.kind = BARGAIN_HUNTER;
    shop.step(KEY_FRAMES);
    expect(shop.screen.text().includes(`${config.customerKinds[BARGAIN_HUNTER].name}: "A Potion for ${BARGAIN_OFFER_GOLD}g, please."`), "the opening line names the kind, the item and the offer");
    ask(shop, BELOW_LIST_ASK_GOLD);
    expect(shop.state().phase === ShopPhase.Haggling && shop.state().stock[POTION] === 1 && BELOW_LIST_ASK_GOLD < config.items[POTION].price, "a low-limit customer refuses an ask below the list price");
    expect(shop.screen.text().includes(`"Close! I'll do ${bargainHunter.offer}g."`) && shop.screen.text().includes("Patience **"), "an ask just over the limit gets the close reply and keeps the patience count");
    ask(shop, BARGAIN_LIMIT_GOLD);
    expect(shop.state().stock[POTION] === EMPTY_SHELF && shop.state().ledger.at(-1)!.startsWith(`Sold Potion: ${BARGAIN_LIMIT_GOLD}g`), "the bargain hunter buys at their limit");

    expect(shop.waitFor(ShopPhase.Haggling), "the next customer arrives");
    setCustomer(shop, LANTERN, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    expect(component(shop, shop.shopUi().sellButton, UiInteractable).disabled && component(shop, shop.shopUi().askMoreButton, UiInteractable).disabled, "selling and stepping the ask are disabled when the shelf is empty");
    shop.tap(Key.S);
    shop.tapPad(GamepadButton.South);
    expect(shop.state().phase === ShopPhase.Haggling, "the sell key and pad button do nothing for an item that is not in stock");
    shop.tapPad(GamepadButton.East);
    expect(shop.state().ledger.at(-1) === "Missed a sale: no Lantern on the shelf.", "refusing with the pad sends the customer away and logs the missed sale");

    expect(shop.waitFor(ShopPhase.Haggling), "a third customer arrives");
    const goldBeforeWalkOut = shop.state().gold;
    setCustomer(shop, BREAD, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, ONE_TRY);
    ask(shop, OUTRAGEOUS_ASK_GOLD);
    expect(shop.state().phase === ShopPhase.Leaving && shop.state().gold === goldBeforeWalkOut, "running out of patience walks the customer out without a sale");

    const stockSelection = component(shop, shop.shopUi().stock, UiListSelection);
    const unpickedBeforeKeys = stockSelection.selected.length === 0;
    shop.tap(Key.Down);
    const pickedByFirstDown = stockSelection.selected[0];
    shop.tap(Key.Down);
    shop.tap(Key.Up);
    const potionsBeforeKeyBuy = shop.state().stock[POTION], goldBeforeKeyBuy = shop.state().gold;
    shop.tap(Key.B);
    expect(unpickedBeforeKeys && pickedByFirstDown === POTION && stockSelection.selected[0] === POTION, "with nothing picked, Down picks the first stock item, and Down then Up comes back to it");
    expect(shop.state().stock[POTION] === potionsBeforeKeyBuy + 1 && shop.state().gold === goldBeforeKeyBuy - config.items[POTION].cost, "B buys the item picked with the keyboard");
    expect(showsEveryLine(shop, config.hints.restock.keys), "the restock hint names the Up/Down keys");

    for (let press = 0; press < PAST_LAST_ITEM_PRESSES; press++) shop.tapPad(GamepadButton.DPadDown);
    expect(component(shop, shop.shopUi().stock, UiListSelection).selected[0] === LANTERN, "the pad's D-pad picks stock items and stops at the last one");
    shop.tapPad(GamepadButton.North);
    for (let bought = 0; bought < config.shelfCapacity; bought++) shop.tap(Key.B);
    expect(shop.state().stock[LANTERN] === config.shelfCapacity && shop.state().message.includes("shelf is full"), "restocking stops at the shelf capacity");
    expect(shownLanternSlots(shop) === config.shelfCapacity, "the shelf shows one icon per item in stock");

    expect(shop.waitFor(ShopPhase.Haggling), "a customer arrives for a pad sale");
    const goldBeforePadSale = shop.state().gold;
    setCustomer(shop, BREAD, PAD_SALE_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    shop.tapPad(GamepadButton.South);
    expect(shop.state().gold === goldBeforePadSale + PAD_SALE_OFFER_GOLD && shop.state().phase === ShopPhase.Leaving, "the pad's sell button sells at the customer's offer");
    const popupAtSale = salePopups(shop);
    expect(popupAtSale.length === 1 && popupAtSale[0].text === `+${PAD_SALE_OFFER_GOLD}g`, `the sale pops up the gold it brought in (${popupAtSale.map(popup => popup.text).join(", ")})`);
    shop.step(framesFor(config.salePopup.durationMs * HALF));
    const popupMidway = salePopups(shop);
    expect(popupMidway.length === 1 && popupMidway[0].y < popupAtSale[0].y, "the popup floats up");
    shop.step(framesFor(config.salePopup.durationMs * HALF) + KEY_FRAMES);
    expect(salePopups(shop).length === 0, "the popup is gone after its duration");

    expect(shop.waitFor(ShopPhase.Haggling), "a customer who offers more than the list price arrives");
    const generous = setCustomer(shop, BREAD, ABOVE_LIST_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES), listPrice = config.items[BREAD].price;
    expect(generous.offer > listPrice && openingAskOf(config, generous) === ABOVE_LIST_OFFER_GOLD + stepGold && askField.min === ABOVE_LIST_OFFER_GOLD, "for an offer above the list price the ask opens one step over the offer and cannot step under it");
    const goldBeforeLowAsk = shop.state().gold;
    ask(shop, listPrice);
    expect(shop.state().gold === goldBeforeLowAsk + ABOVE_LIST_OFFER_GOLD, "asking less than the customer offers sells at the offer");

    refuseUntil(shop, ShopPhase.DayOver);
    const goldAfterRent = shop.state().gold;
    expect(shop.state().rentPaid === FIRST_RENT_GOLD && shop.screen.text().includes("Day 1 is over"), "closing pays the rent and shows the day summary");
    expect(shop.screen.text().includes("Profit: ") && shop.screen.text().includes(`Deed: ${goldAfterRent}/${normal.deedGold}g`) && shop.screen.text().includes("Back to title"), "the day summary shows the profit, the deed progress and Back to title");
    const daySummary = new EntityQuery(shop.world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}).summary;
    const summaryFocus = shop.world.resources.get(UiFocus);
    expect(summaryFocus.focused === daySummary.button && summaryFocus.focusVisible, "the day summary opens with its first button highlighted, like the pause menu");
    const summaryKeysHint = showsEveryLine(shop, config.hints.daySummary.keys);
    shop.tapPad(GamepadButton.LeftBumper);
    expect(summaryKeysHint && showsEveryLine(shop, config.hints.daySummary.pad), "the day summary hint follows the last device");
    shop.tap(Key.Right);
    shop.tap(Key.Enter);
    expect(await shop.enterScene(TITLE_SCENE_FILE) && shop.state().phase === ShopPhase.Title && shop.screen.text().includes("Continue"), "Right and Enter on the day summary go back to the title, which offers Continue");
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();

    const reopenedAudio = new MemoryHostCommandPlayer();
    const reopened = await openGame(store, reopenedAudio);
    reopened.step(SETTLE_FRAMES);
    expect(reopened.busVolume(MUSIC_BUS_NAME) === RAISED_MUSIC_VOLUME && reopened.busVolume(EFFECTS_BUS) === LOWERED_SOUND_VOLUME, "a reopened world applies the saved volumes to the mixer buses");
    reopened.tapPad(GamepadButton.South);
    expect(await reopened.enterScene(SHOP_SCENE_FILE) && reopened.state().phase === ShopPhase.DayOver && reopened.state().gold === goldAfterRent && reopened.state().stock[LANTERN] === config.shelfCapacity,
        "Continue with the pad restores the closed day with its gold and stock");
    expect(reopened.screen.text().includes("Day 1 is over"), "the restored closed day shows its summary again");
    reopened.tap(Key.Enter);
    expect(reopened.state().day === 2 && reopened.state().phase !== ShopPhase.DayOver, "Enter on the summary opens the next day");

    reopened.state().gold = NO_GOLD;
    refuseUntil(reopened, ShopPhase.Bankrupt);
    await reopened.world.resources.get(SaveData).flush();
    expect(reopened.screen.text().includes("bankrupt") && !store.texts.has(SHOP_DOCUMENT.key), "missing the rent bankrupts the shop and forgets the save");
    reopened.tapPad(GamepadButton.Start);
    expect(reopened.state().phase === ShopPhase.Bankrupt && !reopened.state().paused, "pad Start neither confirms a summary nor pauses over it");
    reopened.tapPad(GamepadButton.South);
    expect(reopened.state().day === 1 && reopened.state().gold === STARTING_GOLD && new EntityQuery(reopened.world, [ShopDaySummary]).entityCountIncludingDisabled() === 0, "the pad's South confirms the summary, and starting over reloads the starting state");

    reopened.state().gold = normal.deedGold + FIRST_RENT_GOLD;
    refuseUntil(reopened, ShopPhase.Won);
    await reopened.world.resources.get(SaveData).flush();
    expect(reopened.state().phase === ShopPhase.Won && reopened.state().gold === NO_GOLD && !store.texts.has(SHOP_DOCUMENT.key), "reaching the deed's price after rent buys the deed, wins the run and forgets the shop save");
    expect(reopened.screen.text().includes("the shop is yours") && reopened.screen.text().includes("in 1 day.") && reopened.screen.text().includes("New best!"), "the win summary shows the days taken and a new best");
    expect(reopened.state().bestDays === FIRST_DAY && store.texts.has(SHOP_RECORDS_DOCUMENT.key), "the best days are saved as a record");
    expect(playsOf(reopenedAudio, DEED_SOUND_FILE) === 1, "buying the deed plays the deed sound");
    reopened.tapPad(GamepadButton.South);
    expect(reopened.state().day === 1 && reopened.state().phase !== ShopPhase.Won && reopened.state().bestDays === FIRST_DAY, "the pad's South confirms the win summary, and starting over keeps the record");
    expect(reopened.screen.text().includes("Best 1 day"), "the HUD shows the record");
    const audio = audioCommandsOf(reopenedAudio);
    const musicBus = audio.find((command): command is BusGainCommand => command.kind === "setBusGain" && command.gain === RAISED_MUSIC_VOLUME);
    expect(musicBus !== undefined && audio.some(command => command.kind === "play" && command.loop && command.bus === musicBus.bus),
        "the audio command stream decodes, sends the saved music volume to its bus and loops the music on that bus");
    await reopened.world.resources.get(SaveData).flush();
    reopened.world.stop();

    const afterWin = await openGame(store);
    afterWin.step(SETTLE_FRAMES);
    expect(afterWin.screen.text().includes("Best: the deed in 1 day") && afterWin.focusedMenuAction() === ShopMenuAction.Continue, "the title shows the best record and offers to continue the new shop");
    afterWin.tap(Key.Enter);
    expect(await afterWin.enterScene(SHOP_SCENE_FILE) && afterWin.state().bestDays === FIRST_DAY && afterWin.state().day === 1, "a reopened world restores the record and continues the fresh shop");
    afterWin.state().gold = NO_GOLD;
    refuseUntil(afterWin, ShopPhase.Bankrupt);
    afterWin.tapPad(GamepadButton.DPadRight);
    afterWin.tapPad(GamepadButton.South);
    expect(await afterWin.enterScene(TITLE_SCENE_FILE) && afterWin.state().phase === ShopPhase.Title, "the D-pad and South on the bankrupt summary go back to the title");
    await afterWin.world.resources.get(SaveData).flush();
    expect(afterWin.screen.text().includes("Best: the deed in 1 day") && !afterWin.screen.text().includes("Continue") && store.texts.has(SHOP_RECORDS_DOCUMENT.key),
        "after a bankruptcy the title keeps the record and has no shop to continue");
    afterWin.tap(Key.Escape);
    afterWin.tap(Key.Escape);
    expect(afterWin.platform.quitCount === 1, "a second Esc on the title quits");
    afterWin.world.stop();

    await checkDifficultyChoice();
    await checkOlderSaves();

    if (failures > 0) {
        log(`${failures} shopkeeper check(s) failed`);
        process.exit(1);
    }
    log("shopkeeper ok");
}

main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
});
