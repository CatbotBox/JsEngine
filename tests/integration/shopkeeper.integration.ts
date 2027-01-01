import {CellCameraSizingSystem} from "../../src/backends/cells";
import {PixelRenderSettings, pixelsPerScreenUnitXOf} from "../../src/backends/pixels";
import {App, EntityQuery, INCLUDING_DISABLED, NULL_ENTITY} from "../../src/engine/core";
import type {Component, DebugWorld, Entity} from "../../src/engine/core";
import {readdirSync, readFileSync} from "fs";
import {basename, dirname, join} from "path";
import {SpriteAnimator, TweenUiOffset} from "../../src/engine/animation";
import {AUDIO_CHANNEL_NAME, AudioMixer, readAudioCommand} from "../../src/engine/audio";
import type {AudioClip, AudioCommand} from "../../src/engine/audio";
import {MUSIC_BUS_NAME, MusicPlayer} from "../../src/engine/audio/music";
import {SettingRow, SETTINGS_DOCUMENT, SettingValue} from "../../src/engine/gameSettings";
import {HostCommandReader, HostCommands} from "../../src/engine/hostCommands";
import {HOST_WINDOW_CHANNEL_NAME, readHostWindowCommand} from "../../src/engine/hostWindow";
import {GamepadButton, Input, InputDevice, Key, NO_MODIFIERS, PointerButton, PointerKind} from "../../src/engine/input";
import type {Modifiers} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {coveredScreenEdgesOf, NO_COVERED_SCREEN_EDGES, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSafeArea} from "../../src/engine/rendering";
import type {CoveredScreenEdges} from "../../src/engine/rendering";
import {Sprite} from "../../src/engine/rendering/2d";
import {MemorySaveDataStore, SaveData, saveDocumentText, savedEnvelopeOf} from "../../src/engine/saveData";
import {SceneLoader} from "../../src/engine/scene";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {LocalPosition, Parent} from "../../src/engine/translation";
import {formatHudText, NOT_IN_TREE, UiButton, UiFocus, UiInteractable, UiLayout, UiList, UiListRow, UiListSelection, UiModal, UiNumberField, UiOffset, UiRect, UiScroll, UiSize, UiText, UiTooltip, UiTreeIndex} from "../../src/engine/ui";
import type {HudValues} from "../../src/engine/ui";
import {COLUMN_METRICS} from "../../src/engine/ui/text/textMetrics";
import {wrapTextLines} from "../../src/engine/ui/text/wrapTextLines";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalScreen} from "../support/terminalScreen";
import {SHOPKEEPER_PROJECT, startCellsDemo, startPixelsDemo} from "../support/demoProjects";
import {ConsoleOutput, expect, finishTest, recordConsole, stopRecordingConsole, TestEnd} from "../support/integrationReport";
import {PHONE_SCREENS, PhonePixelPresenter} from "../support/phoneScreens";
import type {PhoneScreen} from "../support/phoneScreens";
import {buttonsIn, panelArea, problemsBesideCoveredEdges, uncoveredArea} from "../support/uiPanels";
import type {ScreenUnits} from "../support/uiPanels";
import {pressPointer, releasePointer, wrongButtonsUnderFinger} from "../support/uiPointer";
import type {ScreenPoint} from "../support/uiPointer";
import {CoachTip, EVERY_COACH_TIP, shopCoachingOf} from "../../demo/shopkeeper/scripts/coaching";
import {BoardSide, Customer, CustomerMood, LotRow, ShelfItem, ShopAuctionBid, ShopAuctionPage, ShopBoard, ShopDaySummary, ShopDecorButton, ShopDecorPiece, ShopEffect, ShopEmote, ShopFairLetter, ShopFairLotPage, ShopHintKind, ShopHintText, ShopList, ShopListKind, ShopLotRow, ShopMenuAction, ShopMenuButton, ShopSalePopup, ShopStepArrow, ShopTitle, ShopTouchButton, ShopTouchPlace, ShopUi, ShopUpgradeButton, ShopUpgradeDecor} from "../../demo/shopkeeper/scripts/components";
import {openingAskOf, orderFineOf, repairGoldOf} from "../../demo/shopkeeper/scripts/dealRules";
import {capitalized, goodsCountOf, goodsPhrase, goodsTally, listPriceOf, NO_ITEM, requireItemNamed, stockOf, unitsIn} from "../../demo/shopkeeper/scripts/goods";
import {loadedSettingsOf} from "../../demo/shopkeeper/scripts/loadedSettings";
import {leaningOf, mannerNamed, NO_MANNER} from "../../demo/shopkeeper/scripts/manners";
import {LotOutcome, sendNothing, setFairLot} from "../../demo/shopkeeper/scripts/fairAuction";
import {changedChoice} from "../../demo/shopkeeper/scripts/fairLotChoice";
import {deliveryCostOf, marketCostOf, rolledMarketOf} from "../../demo/shopkeeper/scripts/market";
import {fairLabelOf} from "../../demo/shopkeeper/scripts/marketSummary";
import {NO_REGULAR} from "../../demo/shopkeeper/scripts/regulars";
import {rumourLineOf, spreadRumour} from "../../demo/shopkeeper/scripts/rumours";
import {chosenDecorOf} from "../../demo/shopkeeper/scripts/shopDecor";
import {customersLostToGossip, customersPerDayOf, highestPriceFactorOf, NO_EVENT, rolledNewsFor} from "../../demo/shopkeeper/scripts/shopEvents";
import {SHOP_SCENE_FILE, TITLE_SCENE_FILE} from "../../demo/shopkeeper/scripts/shopFlow";
import {finishVisit, rentDueOn, welcomeCustomer} from "../../demo/shopkeeper/scripts/shopRules";
import {goalDescription, hasEarnedGoal, shopGoalsOf} from "../../demo/shopkeeper/scripts/shopGoals";
import {COACHING_DOCUMENT, DECOR_DOCUMENT, GOALS_DOCUMENT, RUN_OPTIONS_DOCUMENT, SHOP_DOCUMENT, SHOP_RECORDS_DOCUMENT} from "../../demo/shopkeeper/scripts/shopSave";
import type {SavedShop} from "../../demo/shopkeeper/scripts/shopSave";
import {NO_SPECIAL, planSpecialDay, startSpecialDay} from "../../demo/shopkeeper/scripts/specialDays";
import {EFFECTS_BUS} from "../../demo/shopkeeper/scripts/shopSounds";
import {availableUpgradesOf, isItemUnlocked, shelfCapacityOf, soldItemsOf} from "../../demo/shopkeeper/scripts/shopUpgrades";
import {auctionResultOf, bidderOf, crowdLineOf, fairCrowdOn, fairResultLineOf, largestLotsOf, lastYearGoldOf} from "../../demo/shopkeeper/scripts/townFair";
import {isGreatSale} from "../../demo/shopkeeper/scripts/salePopup";
import {NO_NEED, rollVisit} from "../../demo/shopkeeper/scripts/visitRolling";
import {requestOf} from "../../demo/shopkeeper/scripts/visitView";
import {wordsFor} from "../../demo/shopkeeper/scripts/visitWords";
import {FairLot, ShopConfig, ShopPeople, ShopPhase, ShopState, SpecialKind, Visit, VisitForm, Wince} from "../../demo/shopkeeper/generated/resources";
import type {DailyEvent, Difficulty, GoodsCount, HintText, Manner, Upgrade} from "../../demo/shopkeeper/generated/resources";

const FIRST_ARGUMENT = 2;
const SEED = 20261209;
const FRAME_MS = 1000 / 60;
const SIZE = {columns: 80, rows: 24};
const SCREEN_ROWS = CellCameraSizingSystem.frameSizeFor(new AnsiCellPresenter(new MemoryTerminal(SIZE)).size()).y;
const WHOLE_SCREEN = 1;
const ROUNDING_ROWS = 1e-6;
const PHONE_COVERED_EDGES: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, bottom: 1 / SCREEN_ROWS};
const SHORT_SCREEN_COVERED_EDGES: CoveredScreenEdges = {...NO_COVERED_SCREEN_EDGES, bottom: 6 / SCREEN_ROWS};
const MAX_WAIT_FRAMES = 1200;
const MAX_SCENE_FRAMES = 60;
const NEXT_TASK_DELAY_MS = 0;
const KEY_FRAMES = 2;
const FRAMES_TO_FIT = 2;
const SUMMARY_PANEL = "daySummaryDialog";
const SCREEN_CORNER: ScreenPoint = {x: 0, y: 0};
const SHOWN_ROUNDING_ROWS = 0.01;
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
const FAIR_ASK_GOLD = 13;
const OUTRAGEOUS_ASK_GOLD = 999;
const HAGGLER_NAME = "Haggler";
const HAGGLER_OFFER_GOLD = 6;
const PLAIN_MANNER = "plain";
const LATE_DAY = 99;
const PAIR = 2;
const SHOWN_CUT_LINES = 5;
const SELLER_OFFER_GOLD = 16;
const SELLER_LIMIT_GOLD = 8;
const ORDER_GOLD = 30;
const PLENTY_OF_GOLD = 200;
const FLAWED = true;
const SOUND = false;
const THREE_TRIES = 3;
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
const TAKE_NUMBER = /\d(?=\.wav$)/;
const DEED_SOUND_FILE = "demo/shopkeeper/sounds/deed.wav";
const SALE_SOUND_FILE = "demo/shopkeeper/sounds/sale.wav";
const DOOR_BELL_SOUND_FILE = "demo/shopkeeper/sounds/doorBell.wav";
const GREAT_SALE_SOUND_FILE = "demo/shopkeeper/sounds/greatSale.wav";
const STORM_OUT_SOUND_FILE = "demo/shopkeeper/sounds/stormOut.wav";
const WALK_OUT_SOUND_FILE = "demo/shopkeeper/sounds/walkOut.wav";
const SLIDER_TRACK_START_UNITS = 1.5;
const SILENT = 0;
const FULL_VOLUME = 1;
const MUSIC_STEPS_UP = 3;
const RAISED_MUSIC_VOLUME = 0.3;
const LOWERED_SOUND_VOLUME = 0.9;
const MUSIC_VOLUME_FIELD = "musicVolumePercent";
const NEXT = 1;
const PREVIOUS = -1;
const NO_CUSTOMER_X = Number.NaN;
const EMPTY_FLOOR_X = 30;
const EMPTY_FLOOR_Y = 10;
const MID_SLIDE_FRAMES = 5;
const NOT_SLID_MS = 0;
const SMALLEST_SHOWN_UNITS = 0.001;
const TITLE_WALL_X = 4;
const TITLE_WALL_Y = 4;
const LINE_BREAK = "\n";
const ASK_STEPPER_ROW = / Sell \d+g +- +\d+ +\+ +Ask +No /;
const EASY_NAME = "Easy";
const NORMAL_NAME = "Normal";
const HARD_NAME = "Hard";
const UNLISTED_DIFFICULTY = "Nightmare";
const NOT_LISTED = -1;
const SPARE_GOLD = 10;
const FIRST_RANK = 0;
const FIRST_REGULAR = 0;
const SECOND_RANK = 1;
const SECOND_RANK_NUMBER = 2;
const EASY_WINS = 2;
const RECORD_DAYS = 7;
const GIVEN_UP_DAY = 3;
const UNKNOWN_INDEX = 99;
const DAYS_TO_FAIR_EVE = 9;
const LOT_UNITS = 2;
const LOWEST_LOT_GOLD = 40;
const SKIPPING_PRESSES = 4;
const IMPOSSIBLE_INDEX = -2;
const VILLAGER_NAME = "Villager";
const HERBS_NAME = "Herbs";
const SWORD_NAME = "Sword";
const SPELLBOOK_NAME = "Spellbook";
const NOBLE_NAME = "Noble";
const ADVENTURER_NAME = "Adventurer";
const HERB_SUPPLIER = "Herb supplier";
const SMITHY_CONTRACT = "Smithy contract";
const ARCANE_SUPPLIER = "Arcane supplier";
const BIGGER_SHELVES = "Bigger shelves I";
const SHOP_SIGN = "Shop sign";
const PAINTED_SIGN = "Painted sign";
const DISPLAY_RUG = "Display rug";
const TEA_KETTLE = "Tea kettle";
const QUIET_DAY = "Quiet day";
const MARKET_DAY = "Market day";
const RAINY_DAY = "Rainy day";
const FESTIVAL = "Festival";
const ADVENTURERS_IN_TOWN = "Adventurers in town";
const MUDDY_ROADS = "Muddy roads";
const UPGRADES_TITLE = "Spend on upgrades, or save for the deed:";
const NOTHING_OWNED = "Owned: none yet";
const NO_NOTICE = "";
const NO_SCROLLBAR = 0;
const NO_CHANGE = 0;
const RESTOCK_SOUND_FILE = "demo/shopkeeper/sounds/restock.wav";
const SHORT_OF_GOLD = 10;
const ROLLED_CUSTOMERS = 200;
const ROLLED_DAYS = 200;
const SECOND_DAY = 2;
const FIRST_OWNED = 0;
const PERCENT = 100;
const FULL_PRICE = 1;
const PRICE_FACTOR_TOLERANCE = 1e-9;
const COACH_LINES = 2;
const CUSTOMER_KNEE_ROW = 12.5;
const LAST_CUSTOMERS = 2;
const MENU_ROWS_LIMIT = 12;
const HOW_TO_PLAY = "How to play";
const TITLE_BUTTONS_BELOW_NEW_SHOP: readonly ShopMenuAction[] = [ShopMenuAction.HowToPlay, ShopMenuAction.Goals, ShopMenuAction.Settings, ShopMenuAction.Quit];
const FIRST_SHOP_TIPS: readonly CoachTip[] = [CoachTip.Offer, CoachTip.Ask, CoachTip.Reply, CoachTip.Rush, CoachTip.Rent, CoachTip.Evening];
const TIPS_ON_LABEL = "Shop tips: on";
const TIPS_OFF_LABEL = "Shop tips: off";
const FULLSCREEN_ON_LABEL = "Fullscreen: on";
const FULLSCREEN_OFF_LABEL = "Fullscreen: off";
const RESET_WARNING = "Reset records?";
const KEPT_AFTER_RESET: readonly string[] = ["Goals, decorations and a shop in", "progress are kept."];
const UNKNOWN_GOAL = "a goal from later";
const GOAL_REACHED = "Goal reached:";
const GIVE_UP_LABEL = "End the old shop?";
const SMALLEST_TOUCH_ROWS = 1.5;
const MOST_UPGRADES_OFFERED = 7;
const MASHED_PRESSES = 1200;
const MASHED_KEYS: readonly Key[] = [Key.Enter, Key.Enter, Key.Escape, Key.S, Key.A, Key.R, Key.B, Key.L, Key.T, Key.Up, Key.Down, Key.Left, Key.Right];
const STATUS_ROW_Y = 0;
const RESET_DONE = "Records cleared.";
const SWITCHABLE = true;
const NEEDS_PLAYER_ACTION = true;
const SWITCHES_FREELY = false;
const FULLSCREEN = true;
const WINDOWED = false;
const FRAMES_BEFORE_REPORT = 10;
const FIRST_PRESS = false;
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const NAMES_QUITTING = /quit/i;
const NO_QUITS = 0;
const ONE_QUIT = 1;
const ONE_FRAME = 1;
const TITLE_BUTTONS_IN_BROWSER: readonly ShopMenuAction[] = [ShopMenuAction.NewShop, ShopMenuAction.HowToPlay, ShopMenuAction.Goals, ShopMenuAction.Settings];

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
    coverEdges(edges: CoveredScreenEdges): void;
    touch(button: Entity): void;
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

function pauseMenuCount(world: DebugWorld): number {
    let count = 0;
    new EntityQuery(world, [ShopMenuButton]).stream({read: {button: ShopMenuButton}}, INCLUDING_DISABLED).consume(({button}) => {
        if (button.action === ShopMenuAction.Resume) count++;
    });
    return count;
}

async function openGame(store: MemorySaveDataStore, audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const platform = new MemoryPlatform({fileSource: nodePlatform().files, inflate: nodePlatform().inflate});
    const terminal = new MemoryTerminal(SIZE);
    const screen = new TerminalScreen(SIZE.columns, SIZE.rows);
    const world = new App({platform}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    world.resources.insert(new Random(SEED));
    let covered = NO_COVERED_SCREEN_EDGES;
    await startCellsDemo(world, Object.assign(new AnsiCellPresenter(terminal), {safeArea: () => covered}), SHOPKEEPER_PROJECT);
    if (audio !== undefined) world.resources.getOrCreate(HostCommands).player = audio;
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    const customers = new EntityQuery(world, [Customer]);
    const walkers = new EntityQuery(world, [Customer, LocalPosition]);
    const shopUis = new EntityQuery(world, [ShopUi]);
    const menuButtons = new EntityQuery(world, [ShopMenuButton]);
    const step = (frames = 1) => {
        for (let frame = 0; frame < frames; frame++) {
            terminal.clear();
            world.step(FRAME_MS);
            screen.write(terminal.text());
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
    const middleOf = (button: Entity) => {
        const rect = world.entityManager.getComponent<UiRect>(button, UiRect)!;
        return {x: rect.x + rect.width * HALF, y: rect.y + rect.height * HALF};
    };
    return {
        world, platform, screen, step, state, clickAt, touchAt,
        coverEdges: edges => {
            covered = edges;
            world.resources.getOrCreate(ScreenSafeArea).cover(edges);
            step(SETTLE_FRAMES);
        },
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
            const {x, y} = middleOf(button);
            clickAt(x, y);
        },
        touch: button => {
            const {x, y} = middleOf(button);
            touchAt(x, y);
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
        paused: () => state().paused && pauseMenuCount(world) > 0,
    };
}

function component<T extends Component>(shop: Shop, entity: Entity, ctor: new () => T): T {
    const found = shop.world.entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`${shop.world.entityManager.nameOf(entity)} has no ${ctor.name}`);
    return found;
}

function peopleOf(shop: Pick<Shop, "world">): ShopPeople {
    return shop.world.resources.get(ShopPeople);
}

function mannerOf(people: ShopPeople, name: string): Manner {
    return people.manners[mannerNamed(people, name)];
}

function currentVisit(shop: Shop): Visit {
    const visit = shop.state().customer?.visit;
    if (visit === undefined) throw new Error("no customer is visiting the shop");
    return visit;
}

function setVisit(shop: Shop, wanted: Partial<Visit>): Visit {
    const config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), {kind} = currentVisit(shop);
    const visit = Object.assign(new Visit(), {kind, regular: NO_REGULAR, special: NO_SPECIAL, manner: mannerNamed(people, PLAIN_MANNER), temper: NO_MANNER, need: NO_NEED, startingPatience: wanted.patience}, wanted);
    if (visit.words === "") visit.words = wordsFor(config, visit, mannerOf(people, PLAIN_MANNER).firstWords);
    shop.state().customer!.visit = visit;
    welcomeCustomer(shop.world);
    shop.step(KEY_FRAMES);
    return visit;
}

function setCustomer(shop: Shop, item: number, offerGold: number, highestPriceGold: number, patience: number): Visit {
    return setVisit(shop, {goods: [goodsCountOf(item)], offer: offerGold, limit: highestPriceGold, patience});
}

function triesLeftAfterSteepAsk(shop: Shop, triesLeft: number): number {
    return triesLeft + mannerOf(peopleOf(shop), PLAIN_MANNER).steepHearts;
}

function saysOneOf(shop: Shop, visit: Visit, templates: readonly string[]): boolean {
    const config = shop.world.resources.get(ShopConfig);
    return templates.some(template => visit.reply === wordsFor(config, visit, template)) && shownRequest(shop).endsWith(`"${visit.reply}"`);
}

function shownRequest(shop: Shop): string {
    const {x, y, width, height} = component(shop, shop.shopUi().request, UiRect);
    return shop.screen.text().split(LINE_BREAK).slice(y, y + height).map(row => row.slice(x, x + width).trim()).join(" ").trim();
}

function emptyShelf(shop: Shop, item: number): void {
    shop.state().stock = shop.state().stock.map((count, index) => index === item ? EMPTY_SHELF : count);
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

function volumeSlider(shop: Shop, field: string): Entity {
    let found: Entity | undefined;
    new EntityQuery(shop.world, [SettingValue, Parent]).stream({read: {parent: Parent}}, {includeEntity: true}).forEach(({entity, parent}) => {
        if (component(shop, parent.entity, SettingRow).field === field) found = entity;
    });
    if (found === undefined) throw new Error(`no ${field} slider`);
    return found;
}

function stepArrow(shop: Shop, step: number): Entity {
    const drawn = shop.world.resources.get(UiTreeIndex);
    let found: Entity | undefined;
    new EntityQuery(shop.world, [ShopStepArrow]).stream({read: {arrow: ShopStepArrow}}, {includeEntity: true}).forEach(({entity, arrow}) => {
        if (arrow.step === step && drawn.indexOf(entity) !== NOT_IN_TREE) found = entity;
    });
    if (found === undefined) throw new Error(`no arrow for step ${step}`);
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

function takesOf(soundFile: string): Uint8Array[] {
    const folder = dirname(soundFile);
    return readdirSync(folder).filter(file => file.replace(TAKE_NUMBER, "") === basename(soundFile)).map(file => new Uint8Array(readFileSync(join(folder, file))));
}

function playsOf(player: MemoryHostCommandPlayer, soundFile: string): number {
    const takes = takesOf(soundFile);
    const soundClips = new Set<number>();
    let plays = 0;
    for (const command of audioCommandsOf(player)) {
        if (command.kind === "loadClip" && takes.some(take => sameBytes(new Uint8Array(command.bytes), take))) soundClips.add(command.clip);
        else if (command.kind === "play" && soundClips.has(command.clip)) plays++;
    }
    return plays;
}

function refuseUntil(shop: Shop, phase: ShopPhase): void {
    while (shop.state().phase !== phase && shop.waitFor(ShopPhase.Haggling)) {
        shop.tap(Key.R);
        if (shop.state().phase === ShopPhase.Haggling) shop.tap(Key.S);
    }
    shop.waitFor(phase);
}

function moveTo(shop: Shop, action: ShopMenuAction): void {
    for (let press = 0; press < MENU_ROWS_LIMIT && shop.focusedMenuAction() !== action; press++) shop.tap(Key.Down);
    if (shop.focusedMenuAction() !== action) throw new Error(`Down never reached ${action}`);
}

function openSettingsFromPause(shop: Shop): void {
    shop.tap(Key.Escape);
    moveTo(shop, ShopMenuAction.Settings);
    shop.tap(Key.Enter);
}

function openNextMarket(shop: Shop): void {
    shop.tap(Key.Enter);
    shop.step(framesFor(shop.world.resources.get(ShopConfig).repeatGuardMs));
}

function openNextShop(shop: Shop): void {
    openNextMarket(shop);
    shop.tap(Key.Enter);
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
    const afterDowns = TITLE_BUTTONS_BELOW_NEW_SHOP.map(() => {
        shop.tap(Key.Down);
        return shop.focusedMenuAction();
    });
    shop.tap(Key.Down);
    const afterWrap = shop.focusedMenuAction();
    const keysHint = showsEveryLine(shop, config.hints.title.keys);
    shop.tapPad(GamepadButton.DPadUp);
    expect(afterDowns.join() === TITLE_BUTTONS_BELOW_NEW_SHOP.join() && afterWrap === ShopMenuAction.NewShop && shop.focusedMenuAction() === ShopMenuAction.Quit, "Down and the D-pad move between the title buttons and wrap");
    expect(keysHint && showsEveryLine(shop, config.hints.title.pad), "the title hint names keys after a key press and pad buttons after a pad press");
    shop.tap(Key.Up);
    shop.tap(Key.Escape);
    expect(shop.focusedMenuAction() === ShopMenuAction.Quit && shop.platform.quitCount === 0, "Esc on the title moves to Quit without quitting");
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    expect(showsEveryLine(shop, config.hints.title.touch), "a touch on the title switches its hint to tap wording");
    shop.click(shop.menuButton(ShopMenuAction.NewShop));
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.state().day === FIRST_DAY && shop.state().gold === difficultyNamed(config, NORMAL_NAME).startingGold && shop.state().phase !== ShopPhase.Title,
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
    openSettingsFromPause(shop);
    const slider = component(shop, volumeSlider(shop, MUSIC_VOLUME_FIELD), UiRect);
    shop.clickAt(slider.x + SLIDER_TRACK_START_UNITS, slider.y + slider.height * HALF);
    const clickedVolume = shop.busVolume(MUSIC_BUS_NAME);
    for (let press = 0; press < MUSIC_STEPS_UP; press++) shop.tap(Key.Right);
    shop.tapPad(GamepadButton.DPadDown);
    shop.tapPad(GamepadButton.DPadLeft);
    expect(clickedVolume === SILENT && shop.busVolume(MUSIC_BUS_NAME) === RAISED_MUSIC_VOLUME && shop.busVolume(EFFECTS_BUS) === LOWERED_SOUND_VOLUME,
        `a click on the music slider, Right on the music row and the D-pad on the sound row set the bus volumes (${clickedVolume}, ${shop.busVolume(MUSIC_BUS_NAME)}, ${shop.busVolume(EFFECTS_BUS)})`);
    expect(shop.screen.text().includes("30%") && shop.screen.text().includes("90%"), "the sliders show the volumes");
    await shop.world.resources.get(SaveData).flush();
    expect(store.texts.has(SETTINGS_DOCUMENT.key), "volume changes are saved");
    shop.tap(Key.Escape);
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
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.state().day === FIRST_DAY && shop.state().gold === difficultyNamed(config, NORMAL_NAME).startingGold && shop.state().phase !== ShopPhase.Title && shop.musicTrack() === config.music.shop,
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
    const shopUi = shop.shopUi(), screen = shop.screen.text(), deedBar = component(shop, shopUi.deedBar, UiSize).width, deedFill = component(shop, shopUi.deedFill, UiSize).width;
    return component(shop, shopUi.difficulty, UiText).text === difficultyName && screen.includes(` ${difficultyName} `) && screen.includes(` Day ${day} `)
        && screen.includes(` Gold ${gold}g `) && screen.includes(`Deed ${gold}/${deedGold}g`) && deedFill === deedBar * Math.min(gold / deedGold, 1);
}

function tapOn(shop: Shop, button: Entity): void {
    const rect = component(shop, button, UiRect);
    shop.touchAt(rect.x + rect.width * HALF, rect.y + rect.height * HALF);
}

function storedData(store: MemorySaveDataStore, key: string): unknown {
    const text = store.texts.get(key);
    return text === undefined ? undefined : savedEnvelopeOf(text)?.data;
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
    picker.click(stepArrow(picker, NEXT));
    const afterClick = shownDifficulty(picker);
    tapOn(picker, stepArrow(picker, PREVIOUS));
    expect(afterRight === HARD_NAME && hardTerms && afterPad === EASY_NAME && afterClick === NORMAL_NAME && shownDifficulty(picker) === EASY_NAME,
        `Right, the D-pad, a click on > and a tap on < step the difficulty and wrap (${afterRight}, ${afterPad}, ${afterClick}, ${shownDifficulty(picker)})`);
    picker.click(picker.menuButton(ShopMenuAction.NewShop));
    expect(await picker.enterScene(SHOP_SCENE_FILE) && picker.state().difficulty === difficultyIndex(config, EASY_NAME) && picker.state().gold === easy.startingGold,
        "New shop starts with the chosen difficulty's starting gold");
    picker.step(SETTLE_FRAMES);
    expect(hudShows(picker, EASY_NAME, FIRST_DAY, easy.startingGold, easy.deedGold) && picker.screen.text().includes(`Rent ${easy.rent.firstDayGold}g`),
        "the HUD shows the difficulty, its rent and its deed price and progress at 80x24");
    await picker.world.resources.get(SaveData).flush();
    expect((storedData(store, SHOP_DOCUMENT.key) as {difficulty?: string}).difficulty === EASY_NAME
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

function indexNamed(list: readonly {readonly name: string}[], name: string): number {
    const index = list.findIndex(entry => entry.name === name);
    if (index === NOT_LISTED) throw new Error(`no ${name} in the config`);
    return index;
}

function upgradeOf(config: ShopConfig, name: string): Upgrade {
    return config.upgrades[indexNamed(config.upgrades, name)];
}

function eventOfName(config: ShopConfig, name: string): DailyEvent {
    return config.dailyEvents[indexNamed(config.dailyEvents, name)];
}

function upgradeRow(shop: Shop, name: string): Entity {
    let found: Entity | undefined;
    new EntityQuery(shop.world, [ShopUpgradeButton, UiText]).stream({read: {label: UiText}}, {includeEntity: true}).forEach(({entity, label}) => {
        if (label.text.includes(` ${name}: `)) found = entity;
    });
    if (found === undefined) throw new Error(`no ${name} upgrade row`);
    return found;
}

function focusedLabel(shop: Shop): string {
    const focused = shop.world.resources.get(UiFocus).focused;
    return shop.world.entityManager.exists(focused) ? shop.world.entityManager.getComponent<UiText>(focused, UiText)?.text ?? "" : "";
}

function stockRowCount(shop: Shop): number {
    return component(shop, shop.shopUi().stock, UiList).rowCount;
}

function stateWith(state: ShopState, changes: Partial<ShopState>): ShopState {
    return Object.assign(new ShopState(), state, changes);
}

function rolledVisits(config: ShopConfig, people: ShopPeople, state: ShopState, changes: Partial<ShopState> = {}): Visit[] {
    const random = new Random(SEED), rolling = stateWith(state, {customersServed: 0, orders: [], ...changes});
    return Array.from({length: ROLLED_CUSTOMERS}, () => rollVisit(config, people, rolling, random));
}

function firstDayVisits(config: ShopConfig, people: ShopPeople, state: ShopState): Visit[] {
    return rolledVisits(config, people, state, {day: FIRST_DAY});
}

function wants(visit: Visit, item: number): boolean {
    return visit.goods.some(each => each.item === item);
}

function totalLimitGold(visits: readonly Visit[]): number {
    return visits.reduce((total, {limit}) => total + limit, NO_GOLD);
}

function sameVisitors(left: readonly Visit[], right: readonly Visit[]): boolean {
    return left.every(({kind, goods}, index) => kind === right[index].kind && goods.every(({item, count}, place) => item === right[index].goods[place]?.item && count === right[index].goods[place].count));
}

function percentOf(fraction: number): number {
    return Math.round(fraction * PERCENT);
}

function upgradesSpentOn(config: ShopConfig, names: readonly string[]): number {
    return names.reduce((total, name) => total + upgradeOf(config, name).cost, NO_GOLD);
}

function checkRolledDays(shop: Shop, config: ShopConfig): void {
    const random = new Random(SEED), rainy = indexNamed(config.dailyEvents, RAINY_DAY), lantern = config.items[LANTERN].name;
    const people = peopleOf(shop), state = stateWith(shop.state(), {special: {...shop.state().special, nextDay: LATE_DAY}});
    const firstDay = rolledNewsFor(config, people, state, FIRST_DAY, random), rolledEvents = new Set<number>();
    let rainyDemandsLantern = true, demandUnlocked = true;
    for (let rolledDay = 0; rolledDay < ROLLED_DAYS; rolledDay++) {
        const {event, demandItem} = rolledNewsFor(config, people, state, config.firstEventDay, random);
        rolledEvents.add(event);
        if (event === rainy && demandItem !== LANTERN) rainyDemandsLantern = false;
        if (!isItemUnlocked(config, state, demandItem)) demandUnlocked = false;
    }
    expect(config.firstEventDay > FIRST_DAY && firstDay.event === NO_EVENT && firstDay.demandItem === NO_ITEM, "day 1 has no daily event and no item in demand");
    expect(rolledEvents.size === config.dailyEvents.length && !rolledEvents.has(NO_EVENT), `from day ${config.firstEventDay} every morning rolls one of the weighted daily events (${rolledEvents.size} of ${config.dailyEvents.length} seen)`);
    expect(rainyDemandsLantern && demandUnlocked, `a rainy day puts the ${lantern} in demand, and the item in demand is always one the shop sells`);
}

function checkEventPrices(config: ShopConfig, people: ShopPeople, state: ShopState): void {
    const quiet = stateWith(state, {event: indexNamed(config.dailyEvents, QUIET_DAY), demandItem: NO_ITEM});
    const festival = eventOfName(config, FESTIVAL), rug = upgradeOf(config, DISPLAY_RUG), visitsWith = (changes: Partial<ShopState>) => firstDayVisits(config, people, stateWith(quiet, changes));
    const quietVisits = visitsWith({}), festivalVisits = visitsWith({event: indexNamed(config.dailyEvents, FESTIVAL)});
    expect(sameVisitors(festivalVisits, quietVisits) && festivalVisits.every(({limit}, index) => limit >= quietVisits[index].limit)
        && totalLimitGold(festivalVisits) > totalLimitGold(quietVisits), `a festival raises what the same customers will pay (${totalLimitGold(quietVisits)}g to ${totalLimitGold(festivalVisits)}g in all)`);
    const demandVisits = visitsWith({demandItem: POTION}), wantPotions = (visits: readonly Visit[]) => visits.filter(visit => wants(visit, POTION)).length;
    const inDemand = stateWith(quiet, {demandItem: POTION});
    expect(config.items.every((_, item) => highestPriceFactorOf(config, inDemand, item) > highestPriceFactorOf(config, quiet, item) === (item === POTION)) && wantPotions(demandVisits) > wantPotions(quietVisits),
        `the item in demand fetches more, and only that item, and more customers want it (${wantPotions(quietVisits)} to ${wantPotions(demandVisits)})`);
    const adventurer = indexNamed(config.customerKinds, ADVENTURER_NAME);
    const adventurersIn = (visits: readonly Visit[]) => visits.filter(({kind}) => kind === adventurer).length;
    const crowdVisits = visitsWith({event: indexNamed(config.dailyEvents, ADVENTURERS_IN_TOWN)});
    expect(adventurersIn(crowdVisits) > adventurersIn(quietVisits), `adventurers in town brings more adventurers (${adventurersIn(quietVisits)} to ${adventurersIn(crowdVisits)})`);
    const composed = stateWith(quiet, {upgrades: [...state.upgrades, DISPLAY_RUG], event: indexNamed(config.dailyEvents, FESTIVAL), demandItem: POTION});
    expect(Math.abs(highestPriceFactorOf(config, composed, POTION) - (FULL_PRICE + rug.effect.highestPriceFraction + festival.highestPriceFraction + config.demandPriceFraction)) < PRICE_FACTOR_TOLERANCE,
        "the Display rug, a festival and the item in demand add up");
}

function checkEveryUpgradeOwned(shop: Shop, config: ShopConfig): void {
    openNextShop(shop);
    shop.state().upgrades = config.upgrades.map(upgrade => upgrade.name);
    expect(shop.waitFor(ShopPhase.Haggling), "a customer visits the shop with every upgrade");
    const capacity = shelfCapacityOf(config, shop.state());
    shop.state().stock = config.items.map(() => capacity);
    shop.step(SETTLE_FRAMES);
    expect(config.items.every(item => shop.screen.text().includes(`${item.name}  ${capacity}/${capacity}  buy `)) && component(shop, shop.shopUi().stock, UiScroll).verticalTrackLength === NO_SCROLLBAR,
        `the Stock list shows all ${config.items.length} items at once, with no scrollbar`);
}

function reachableUpgradeSets(config: ShopConfig, state: ShopState, owned: readonly string[] = [], known = new Set<string>()): string[][] {
    const key = [...owned].sort().join();
    if (known.has(key)) return [];
    known.add(key);
    const offered = availableUpgradesOf(config, stateWith(state, {upgrades: [...owned]}));
    return [[...owned], ...offered.flatMap(upgrade => reachableUpgradeSets(config, state, [...owned, config.upgrades[upgrade].name], known))];
}

interface FullestEvening {
    readonly owned: string[];
    readonly offered: readonly number[];
    readonly largestLot: FairLot;
}

function fullestEveningOf(config: ShopConfig, people: ShopPeople, state: ShopState): FullestEvening {
    const offeredWith = (upgrades: string[]) => availableUpgradesOf(config, stateWith(state, {upgrades}));
    const owned = reachableUpgradeSets(config, state).reduce((most, set) => offeredWith(set).length > offeredWith(most).length ? set : most), herbs = indexNamed(config.items, HERBS_NAME);
    const largestLot = Object.assign(new FairLot(), {item: herbs, count: Math.floor(people.fair.mostListGold / config.items[herbs].price), lowestGold: OUTRAGEOUS_ASK_GOLD, limits: [OUTRAGEOUS_ASK_GOLD - 1]});
    return {owned, offered: offeredWith(owned), largestLot};
}

function checkFullestEvening(shop: Shop, config: ShopConfig): void {
    const {owned: fullest, offered, largestLot} = fullestEveningOf(config, peopleOf(shop), shop.state()), ownedBefore = shop.state().upgrades;
    shop.state().upgrades = fullest;
    shop.state().fair = {...shop.state().fair, lot: largestLot};
    shop.step(SETTLE_FRAMES);
    expect(offered.every(upgrade => shop.screen.text().includes(` ${config.upgrades[upgrade].name}: ${config.upgrades[upgrade].description}`)) && showsEveryLine(shop, config.hints.evening.keys),
        `the evening has a row for each of the ${offered.length} upgrades on offer at once at most, and they fit 80x24 with the hint under them`);
    const fairLine = fairResultLineOf(config, peopleOf(shop), largestLot);
    expect(shop.screen.text().includes(fairLine), `the fullest evening still says how the fair went (${fairLine})`);
    shop.state().upgrades = ownedBefore;
    shop.state().fair = {...shop.state().fair, lot: undefined};
    shop.step(SETTLE_FRAMES);
}

async function checkUpgradesAndEvents(): Promise<void> {
    const store = new MemorySaveDataStore(), audio = new MemoryHostCommandPlayer();
    const shop = await openGame(store, audio);
    const config = shop.world.resources.get(ShopConfig), normal = difficultyNamed(config, NORMAL_NAME);
    const herbs = indexNamed(config.items, HERBS_NAME), sword = indexNamed(config.items, SWORD_NAME), spellbook = indexNamed(config.items, SPELLBOOK_NAME);
    const noble = indexNamed(config.customerKinds, NOBLE_NAME);
    const kettle = upgradeOf(config, TEA_KETTLE), sign = upgradeOf(config, SHOP_SIGN), shelves = upgradeOf(config, BIGGER_SHELVES);
    shop.step(SETTLE_FRAMES);
    shop.tap(Key.Enter);
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.waitFor(ShopPhase.Haggling), "New shop opens a fresh shop for the upgrade checks");
    const startingItems = config.items.flatMap((item, index) => item.requires === undefined ? [index] : []);
    expect(startingItems.every(item => shop.state().stock[item] > EMPTY_SHELF) && stockRowCount(shop) === startingItems.length && !shop.screen.text().includes(HERBS_NAME),
        "a new shop has one or more of every starting item and lists only those in Stock");
    const people = peopleOf(shop), everyUpgradeGold = upgradesSpentOn(config, config.upgrades.map(({name}) => name));
    const lockedVisits = firstDayVisits(config, people, shop.state());
    expect(!lockedVisits.some(visit => [herbs, sword, spellbook].some(item => wants(visit, item)) || visit.kind === noble),
        "before any upgrade no customer wants a locked item and no noble visits");

    refuseUntil(shop, ShopPhase.DayOver);
    const summary = new EntityQuery(shop.world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}).summary;
    const evening = shop.screen.text(), feedback = component(shop, summary.feedback, UiText), rentMessage = `Paid ${normal.rent.firstDayGold}g rent.`;
    expect(feedback.text === NO_NOTICE && shop.state().message === rentMessage, "the evening opens with an empty feedback line, and the summary alone names the rent paid");
    const openUpgrades = config.upgrades.filter(upgrade => upgrade.requires === undefined), lockedUpgrades = config.upgrades.filter(upgrade => upgrade.requires !== undefined);
    expect(evening.includes(UPGRADES_TITLE) && openUpgrades.every(upgrade => evening.includes(`${upgrade.cost}g  ${upgrade.name}: ${upgrade.description}`))
        && lockedUpgrades.every(upgrade => !evening.includes(` ${upgrade.name}: `)) && evening.includes(NOTHING_OWNED),
        "the evening lists the upgrades that need no other upgrade with their price and effect, and nothing owned yet, at 80x24");

    checkFullestEvening(shop, config);
    shop.state().gold = SHORT_OF_GOLD;
    shop.step(KEY_FRAMES);
    const kettleRow = upgradeRow(shop, TEA_KETTLE);
    const rowForeground = () => component(shop, kettleRow, UiButton).foreground, rowColors = component(shop, kettleRow, ShopUpgradeButton);
    const dimmed = rowForeground() === rowColors.unaffordableForeground;
    shop.tap(Key.Up);
    const dimmedInFocus = rowForeground() === rowColors.focusedUnaffordableForeground && rowColors.focusedUnaffordableForeground !== rowColors.unaffordableForeground;
    const upFromNextDay = focusedLabel(shop);
    shop.tap(Key.Enter);
    expect(upFromNextDay.includes(` ${TEA_KETTLE}: `), `Up from Open the next day reaches the last upgrade (${upFromNextDay.trim()})`);
    expect(dimmed && dimmedInFocus && shop.state().message === rentMessage && shop.state().gold === SHORT_OF_GOLD && shop.state().upgrades.length === 0 && feedback.text === `Not enough gold for ${TEA_KETTLE} (${kettle.cost}g).` && shop.screen.text().includes(feedback.text),
        "an upgrade the shop cannot afford is dimmed, less so in focus, and Enter on it says there is not enough gold on the feedback line alone and buys nothing");

    shop.state().gold = everyUpgradeGold;
    shop.tap(Key.Enter);
    expect(shop.state().upgrades.join() === TEA_KETTLE && shop.state().gold === everyUpgradeGold - kettle.cost && shop.state().ledger.at(-1) === `Bought ${TEA_KETTLE} for ${kettle.cost}g.`
        && feedback.text === shop.state().ledger.at(-1) && playsOf(audio, RESTOCK_SOUND_FILE) === 1, "Enter buys the focused upgrade: the gold goes down, the ledger and the feedback line record it and the restock sound plays");
    expect(focusedLabel(shop).includes(` ${DISPLAY_RUG}: `), "buying the last upgrade in the list moves the focus to the new last one");
    const beforeSign = shop.screen.text(), waitOutGuard = () => shop.step(framesFor(config.repeatGuardMs));
    shop.tap(Key.Enter);
    expect(shop.state().upgrades.join() === TEA_KETTLE, "a second Enter right after a purchase does not buy the upgrade that moved into its place");
    waitOutGuard();
    shop.tap(Key.Up);
    shop.tap(Key.Enter);
    waitOutGuard();
    expect(shop.state().upgrades.includes(SHOP_SIGN) && [PAINTED_SIGN, ARCANE_SUPPLIER].every(name => !beforeSign.includes(` ${name}: `) && shop.screen.text().includes(` ${name}: `)),
        `Up and Enter buy the Shop sign, and only then are the ${PAINTED_SIGN} and the ${ARCANE_SUPPLIER} that require it offered`);
    shop.tapPad(GamepadButton.DPadUp);
    const afterPadUp = focusedLabel(shop);
    shop.tapPad(GamepadButton.DPadDown);
    shop.tapPad(GamepadButton.South);
    waitOutGuard();
    const afterPad = [TEA_KETTLE, SHOP_SIGN, BIGGER_SHELVES];
    expect(afterPadUp.includes(` ${ARCANE_SUPPLIER}: `) && shop.state().upgrades.join() === afterPad.join() && shop.state().gold === everyUpgradeGold - upgradesSpentOn(config, afterPad), "the D-pad moves between the upgrades and South buys one");
    tapOn(shop, upgradeRow(shop, HERB_SUPPLIER));
    waitOutGuard();
    shop.click(upgradeRow(shop, SMITHY_CONTRACT));
    const bought = [...afterPad, HERB_SUPPLIER, SMITHY_CONTRACT], owned = config.upgrades.filter(upgrade => bought.includes(upgrade.name)).map(upgrade => upgrade.name);
    expect(shop.state().upgrades.join() === bought.join() && shop.state().gold === everyUpgradeGold - upgradesSpentOn(config, bought), "a tap and a click buy upgrades too");
    expect(component(shop, summary.owned, UiText).text === `Owned: ${owned.join(", ")}` && shop.screen.text().includes(`Owned: ${owned[FIRST_OWNED]}`) && playsOf(audio, RESTOCK_SOUND_FILE) === bought.length,
        "the evening shows the upgrades owned and every purchase plays the restock sound");

    const upgraded = shop.state();
    expect(shelfCapacityOf(config, upgraded) === config.shelfCapacity + shelves.effect.shelfSpace && customersPerDayOf(config, people, upgraded) === normal.customersPerDay + sign.effect.customersPerDay + shelves.effect.customersPerDay,
        "Bigger shelves add shelf space, and the Shop sign adds customers");
    const unlockedVisits = firstDayVisits(config, people, upgraded);
    const withoutKettle = firstDayVisits(config, people, stateWith(upgraded, {upgrades: upgraded.upgrades.filter(name => name !== TEA_KETTLE)}));
    expect(sameVisitors(unlockedVisits, withoutKettle) && unlockedVisits.every(({patience}, index) => patience === withoutKettle[index].patience + kettle.effect.patience),
        "the Tea kettle gives every customer more patience");
    expect(unlockedVisits.some(visit => wants(visit, herbs)) && unlockedVisits.some(visit => wants(visit, sword)) && !unlockedVisits.some(visit => wants(visit, spellbook))
        && unlockedVisits.some(({kind}) => kind === noble), "customers now want Herbs and Swords and nobles visit, but nobody wants a Spellbook before the Arcane supplier");

    await shop.world.resources.get(SaveData).flush();
    const savedEvening = storedData(store, SHOP_DOCUMENT.key) as SavedShop;
    expect(savedEvening.hour === "evening" && savedEvening.upgrades.join() === bought.join(), "the save holds the upgrades and the open evening");
    const goldAfterUpgrades = shop.state().gold, customersServed = shop.state().customersServed;
    shop.world.stop();

    const reopenedEvening = await openGame(store);
    reopenedEvening.step(SETTLE_FRAMES);
    reopenedEvening.tap(Key.Enter);
    expect(await reopenedEvening.enterScene(SHOP_SCENE_FILE) && reopenedEvening.state().phase === ShopPhase.DayOver && reopenedEvening.state().upgrades.join() === bought.join()
        && reopenedEvening.state().gold === goldAfterUpgrades && customersServed < customersPerDayOf(config, peopleOf(reopenedEvening), reopenedEvening.state()),
        "Continue reopens a shop saved in the evening on the evening panel with its upgrades, though they bring more customers a day");
    expect(reopenedEvening.screen.text().includes(` ${ARCANE_SUPPLIER}: `) && reopenedEvening.screen.text().includes(`Owned: ${owned[FIRST_OWNED]}`), "the reopened evening offers the next upgrades and shows the owned ones");
    openNextShop(reopenedEvening);
    reopenedEvening.step(SETTLE_FRAMES);
    const rolled = reopenedEvening.state(), rolledEvent = config.dailyEvents[rolled.event], todayEvent = component(reopenedEvening, reopenedEvening.shopUi().todayEvent, UiText).text;
    expect(rolled.day === SECOND_DAY && rolled.event === savedEvening.tomorrow.event && rolled.demandItem === savedEvening.tomorrow.demandItem && rolledEvent !== undefined && rolled.demandItem !== NO_ITEM && todayEvent === rolledEvent.name && reopenedEvening.screen.text().includes(rolledEvent.name)
        && reopenedEvening.screen.text().includes(`Wanted: ${config.items[rolled.demandItem].name} +${percentOf(config.demandPriceFraction)}%`),
        `day 2 brings the event and the item in demand that were saved as tomorrow, and the HUD names both at 80x24 (${rolledEvent?.name})`);
    const capacity = shelfCapacityOf(config, rolled);
    expect(stockRowCount(reopenedEvening) === startingItems.length + [herbs, sword].length && reopenedEvening.screen.text().includes(`${HERBS_NAME}  ${rolled.stock[herbs]}/${capacity}`)
        && reopenedEvening.screen.text().includes(`${SWORD_NAME}  ${rolled.stock[sword]}/${capacity}`), "the Stock list adds the unlocked Herbs and Swords and shows the bigger shelves");
    const rolledDay = {event: rolled.event, demandItem: rolled.demandItem, marketGold: rolled.marketGold.join()};
    await reopenedEvening.world.resources.get(SaveData).flush();
    reopenedEvening.world.stop();

    const day = await openGame(store);
    day.step(SETTLE_FRAMES);
    day.tap(Key.Enter);
    expect(await day.enterScene(SHOP_SCENE_FILE) && day.state().day === SECOND_DAY && day.state().phase !== ShopPhase.DayOver && day.state().event === rolledDay.event
        && day.state().demandItem === rolledDay.demandItem && day.state().marketGold.join() === rolledDay.marketGold && day.state().upgrades.join() === bought.join(),
        "Continue restores the day's event, its item in demand, its market prices and the upgrades");

    Object.assign(day.state(), {event: NO_EVENT, demandItem: NO_ITEM});
    const usualDelivery = deliveryCostOf(config, day.state(), POTION);
    Object.assign(day.state(), {event: indexNamed(config.dailyEvents, MUDDY_ROADS)});
    day.step(KEY_FRAMES);
    const muddyDelivery = deliveryCostOf(config, day.state(), POTION), goldBeforeDelivery = day.state().gold;
    const listsMuddyCost = day.screen.text().includes(`Potion  ${day.state().stock[POTION]}/${capacity}  buy ${muddyDelivery}g`);
    day.tap(Key.Down);
    day.tap(Key.B);
    expect(listsMuddyCost && muddyDelivery > usualDelivery && day.state().gold === goldBeforeDelivery - muddyDelivery && day.state().ledger.at(-1) === `Delivered: Potion for ${muddyDelivery}g.`,
        `muddy roads raise what a delivery costs in the Stock list and at the till (${usualDelivery}g to ${muddyDelivery}g)`);

    const customerText = () => component(day, day.shopUi().customer, UiText).text;
    Object.assign(day.state(), {event: indexNamed(config.dailyEvents, RAINY_DAY)});
    day.step(KEY_FRAMES);
    const upgradedCustomers = normal.customersPerDay + sign.effect.customersPerDay + shelves.effect.customersPerDay;
    const rainyCustomers = upgradedCustomers + eventOfName(config, RAINY_DAY).customersPerDay, rainyHud = customerText();
    const marketCustomers = upgradedCustomers + eventOfName(config, MARKET_DAY).customersPerDay;
    Object.assign(day.state(), {event: indexNamed(config.dailyEvents, MARKET_DAY)});
    day.step(KEY_FRAMES);
    const marketHud = customerText();
    expect(rainyHud.endsWith(`/${rainyCustomers}`) && marketHud.endsWith(`/${marketCustomers}`), `a rainy day and a market day change the customers due today on the HUD (${rainyHud}, ${marketHud})`);
    refuseUntil(day, ShopPhase.DayOver);
    expect(day.state().customersServed === marketCustomers, "a market day brings its extra customers before the shop closes");

    checkEveryUpgradeOwned(day, config);
    checkEventPrices(config, people, day.state());
    checkRolledDays(day, config);
    expect(customersPerDayOf(config, peopleOf(day), stateWith(day.state(), {upgrades: [], event: NO_EVENT})) === normal.customersPerDay, "with no upgrade and no event the day keeps the difficulty's customers");
    day.world.stop();
}

function showsEveryLine(shop: Shop, text: string): boolean {
    const screen = shop.screen.text();
    return text.split(LINE_BREAK).every(line => screen.includes(line));
}

function lineCountOf(text: string): number {
    return text.split(LINE_BREAK).length;
}

function checkHintLines(config: ShopConfig): void {
    const uneven = ([...Object.entries(config.hints), ...Object.entries(config.coaching.lines)] as [string, HintText][])
        .filter(([, hint]) => lineCountOf(hint.pad) !== lineCountOf(hint.keys) || lineCountOf(hint.touch) !== lineCountOf(hint.keys))
        .map(([name]) => name);
    expect(uneven.length === 0, `every hint has as many lines for keys, pad and touch, so a device switch never moves the layout (${uneven.join(", ")})`);
}

function chainOf(config: ShopConfig, upgrade: Upgrade): string[] {
    return upgrade.requires === undefined ? [upgrade.name] : [...chainOf(config, upgradeOf(config, upgrade.requires)), upgrade.name];
}

function customersPhrase(change: number): string {
    return `${Math.abs(change)} ${change > NO_CHANGE ? "more" : "fewer"} customer${Math.abs(change) === 1 ? "" : "s"}`;
}

function upgradePhrases(config: ShopConfig, state: ShopState, upgrade: Upgrade): string[] {
    const effect = upgrade.effect, phrases = config.items.filter(item => item.requires === upgrade.name).map(item => `sell ${item.name}`);
    for (const item of config.items) if (item.requires === upgrade.name) phrases.push(`(buy ${item.cost}g, list price ${item.price}g)`);
    for (const kind of config.customerKinds) if (kind.requires === upgrade.name) phrases.push(`${kind.name.toLowerCase()}s visit`);
    if (effect.shelfSpace !== NO_CHANGE) phrases.push(`hold ${shelfCapacityOf(config, stateWith(state, {upgrades: chainOf(config, upgrade)}))} of each`);
    if (effect.customersPerDay !== NO_CHANGE) phrases.push(`${customersPhrase(effect.customersPerDay)} a day`);
    if (effect.highestPriceFraction !== NO_CHANGE) phrases.push(`${percentOf(effect.highestPriceFraction)}% more`);
    if (effect.patience !== NO_CHANGE) phrases.push(`${effect.patience} more patience`);
    return phrases;
}

function eventPhrases(event: DailyEvent): string[] {
    const phrases = event.customersPerDay === NO_CHANGE ? [] : [customersPhrase(event.customersPerDay)];
    if (event.highestPriceFraction !== NO_CHANGE) phrases.push(`${percentOf(event.highestPriceFraction)}% more`);
    return phrases;
}

function checkQuotedNumbers(config: ShopConfig, state: ShopState): void {
    const wrong = [
        ...config.upgrades.filter(upgrade => {
            const phrases = upgradePhrases(config, state, upgrade);
            return phrases.length === 0 || !phrases.every(phrase => upgrade.description.includes(phrase));
        }),
        ...config.dailyEvents.filter(event => !eventPhrases(event).every(phrase => event.description.includes(phrase))),
    ].map(described => `${described.name}: ${described.description}`);
    expect(wrong.length === 0, `the upgrade and event descriptions quote the configured prices, counts and percentages (${wrong.join("; ")})`);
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
    for (const button of [GamepadButton.South, GamepadButton.East]) {
        shop.tapPad(GamepadButton.Start);
        shop.tapPad(button);
    }
    expect(!shop.state().paused && shop.state().phase === ShopPhase.Haggling && shop.state().gold === goldBefore, "the pad button that closes the pause menu neither sells nor refuses");
}

function coachText(shop: Shop): string | undefined {
    const shopUi = shop.shopUi();
    return shop.world.entityManager.isEnabled(shopUi.coach) ? component(shop, shopUi.coachText, UiText).text : undefined;
}

function coachLineOf(config: ShopConfig, tip: CoachTip, values: HudValues = {}, device: keyof HintText = "keys"): string {
    return formatHudText(config.coaching.lines[tip][device], values);
}

function nextCustomer(shop: Shop, item: number, patience: number): Visit {
    shop.waitFor(ShopPhase.Haggling);
    return setCustomer(shop, item, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, patience);
}

function rightOf(shop: Shop, entity: Entity): number {
    const rect = component(shop, entity, UiRect);
    return rect.x + rect.width;
}

function bottomOf(shop: Shop, entity: Entity): number {
    const rect = component(shop, entity, UiRect);
    return rect.y + rect.height;
}

function daySummaryIn(shop: Shop): ShopDaySummary {
    return new EntityQuery(shop.world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}).summary;
}

function openTipsSetting(shop: Shop): void {
    openSettingsFromPause(shop);
    moveTo(shop, ShopMenuAction.ToggleTips);
}

async function openShop(store: MemorySaveDataStore, action: ShopMenuAction, audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const shop = await openGame(store, audio);
    shop.step(SETTLE_FRAMES);
    shop.click(shop.menuButton(action));
    if (!await shop.enterScene(SHOP_SCENE_FILE)) throw new Error(`${action} did not open the shop`);
    return shop;
}

async function checkCoaching(): Promise<void> {
    const store = new MemorySaveDataStore();
    const shop = await openShop(store, ShopMenuAction.NewShop);
    const config = shop.world.resources.get(ShopConfig), potion = config.items[POTION], normal = difficultyNamed(config, NORMAL_NAME);
    const wide = Object.values(config.coaching.lines).flatMap(line => [line.keys, line.pad, line.touch]).some(text => lineCountOf(text) > COACH_LINES);
    expect(!wide, `every tip fits ${COACH_LINES} lines`);

    nextCustomer(shop, POTION, TWO_TRIES);
    const offer = {offer: LOW_OFFER_GOLD, price: potion.price}, shopUi = shop.shopUi();
    expect(coachText(shop) === coachLineOf(config, CoachTip.Offer, offer) && showsEveryLine(shop, coachText(shop)!), "the first customer brings a tip that sets their offer against the list price, shown whole at 80x24");
    shop.step(framesFor(config.coaching.slideMs));
    expect(bottomOf(shop, shopUi.coach) <= component(shop, shopUi.dialogue, UiRect).y && rightOf(shop, shopUi.coach) <= component(shop, shopUi.stock, UiRect).x && component(shop, shopUi.coach, UiRect).y >= CUSTOMER_KNEE_ROW,
        "the tip leaves the customer free down to the knees, above the dialogue and beside the Stock panel");
    shop.tapPad(GamepadButton.LeftBumper);
    const padText = coachText(shop);
    shop.touchAt(EMPTY_FLOOR_X, EMPTY_FLOOR_Y);
    expect(padText === coachLineOf(config, CoachTip.Offer, offer, "pad") && coachText(shop) === coachLineOf(config, CoachTip.Offer, offer, "touch"), "the tip names pad buttons after a pad press and taps after a touch");
    shop.tap(Key.S);
    expect(shop.state().gold === normal.startingGold + LOW_OFFER_GOLD && coachText(shop) === undefined, "the tip does not block the sale, and selling clears it");

    nextCustomer(shop, POTION, triesLeftAfterSteepAsk(shop, ONE_TRY));
    stockOneOfEach(shop);
    expect(coachText(shop) === coachLineOf(config, CoachTip.Ask), "the second customer brings the tip about asking");
    ask(shop, STEEP_ASK_GOLD);
    expect(coachText(shop) === coachLineOf(config, CoachTip.Reply), "a refused ask replaces it with what the reply means");
    shop.tap(Key.S);

    nextCustomer(shop, BREAD, TWO_TRIES);
    expect(coachText(shop) === undefined, "a tip already shown does not come back with the next customer");
    const lantern = config.items[LANTERN], rushCost = deliveryCostOf(config, shop.state(), LANTERN);
    emptyShelf(shop, LANTERN);
    setCustomer(shop, LANTERN, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    expect(coachText(shop) === coachLineOf(config, CoachTip.Rush, {item: lantern.name, cost: rushCost, usual: lantern.cost}) && showsEveryLine(shop, coachText(shop)!),
        "the first customer to ask for an item the shop has run out of brings the tip about deliveries");
    while (shop.state().customersServed < customersPerDayOf(config, peopleOf(shop), shop.state()) - LAST_CUSTOMERS) {
        shop.waitFor(ShopPhase.Haggling);
        shop.tap(Key.R);
        shop.waitFor(ShopPhase.Arriving);
    }
    expect(coachText(shop) === coachLineOf(config, CoachTip.Rent, {rent: normal.rent.firstDayGold}), "the day's last customers bring the tip about the rent");
    refuseUntil(shop, ShopPhase.DayOver);
    const eveningTip = () => component(shop, daySummaryIn(shop).tip, UiText).text;
    expect(eveningTip() === coachLineOf(config, CoachTip.Evening) && shop.screen.text().includes(eveningTip()), "the first evening weighs upgrades against the deed");
    checkFullestEvening(shop, config);
    await shop.world.resources.get(SaveData).flush();
    expect([...(storedData(store, COACHING_DOCUMENT.key) as {seen: string[]}).seen].sort().join() === [...FIRST_SHOP_TIPS].sort().join(), "every tip shown is saved as seen");
    shop.world.stop();

    const continued = await openShop(store, ShopMenuAction.Continue);
    continued.step(SETTLE_FRAMES);
    const eveningAgain = continued.screen.text().includes(coachLineOf(config, CoachTip.Evening));
    openNextMarket(continued);
    const marketTip = component(continued, daySummaryIn(continued).tip, UiText).text;
    expect(marketTip === coachLineOf(config, CoachTip.Market) && showsEveryLine(continued, marketTip), "the first market brings its tip");
    continued.tap(Key.Enter);
    emptyShelf(continued, POTION);
    nextCustomer(continued, BREAD, TWO_TRIES);
    expect(!eveningAgain && coachText(continued) === undefined, "after a save and Continue no tip is repeated");
    for (const tip of EVERY_COACH_TIP) shopCoachingOf(continued.world).seen.add(tip);
    openTipsSetting(continued);
    const onLabel = continued.screen.text().includes(TIPS_ON_LABEL), chosen = continued.focusedMenuAction();
    continued.tap(Key.Enter);
    const offLabel = continued.screen.text().includes(TIPS_OFF_LABEL);
    continued.tapPad(GamepadButton.South);
    continued.tap(Key.Escape);
    continued.tap(Key.Escape);
    expect(chosen === ShopMenuAction.ToggleTips && onLabel && offLabel && coachText(continued) !== undefined, "with every tip seen, turning the tips off and on again starts them over");
    continued.world.stop();
}

interface NotePlace {
    readonly x: number;
    readonly y: number;
}

class CoachNote {
    private readonly _coach: Entity;
    private readonly _keysPlace: NotePlace;
    private readonly _touchPlace: NotePlace;
    readonly slideFrames: number;
    readonly wrongRows = new Set<string>();
    readonly jumpsBack = new Set<string>();

    constructor(private readonly _shop: Shop) {
        this._coach = _shop.shopUi().coach;
        const offset = component(_shop, this._coach, UiOffset), touch = component(_shop, this._coach, ShopTouchPlace);
        this._keysPlace = {x: offset.x, y: offset.y};
        this._touchPlace = {x: touch.x, y: touch.y};
        this.slideFrames = framesFor(_shop.world.resources.get(ShopConfig).coaching.slideMs) + SETTLE_FRAMES;
    }

    get sliding(): boolean {
        return this.slidMs !== undefined;
    }

    show(shown: boolean): void {
        loadedSettingsOf(this._shop.world).tips = shown;
    }

    press(device: InputDevice): void {
        if (device === InputDevice.Touch) this.enqueueTouch("pointerDown");
        else pressKey(this._shop.world, Key.Down);
    }

    release(device: InputDevice): void {
        if (device === InputDevice.Touch) this.enqueueTouch("pointerUp");
        else releaseKey(this._shop.world, Key.Down);
    }

    use(device: InputDevice, label: string): void {
        this.press(device);
        this.watchFrames(KEY_FRAMES, label);
        this.release(device);
        this.watchFrames(KEY_FRAMES, label);
    }

    watchFrames(frames: number, label: string): void {
        const offset = component(this._shop, this._coach, UiOffset);
        for (let frame = 0; frame < frames; frame++) {
            const slidMs = this.slidMs ?? NOT_SLID_MS, x = offset.x;
            this._shop.step();
            if (Math.abs(offset.y - this.place.y) > SMALLEST_SHOWN_UNITS) this.wrongRows.add(label);
            if (slidMs > NOT_SLID_MS && (this.slidMs ?? slidMs) >= slidMs && offset.x < x - SMALLEST_SHOWN_UNITS) this.jumpsBack.add(label);
        }
    }

    atRest(): boolean {
        const offset = component(this._shop, this._coach, UiOffset), {x, y} = this.place;
        return !this.sliding && offset.x === x && offset.y === y;
    }

    private get slidMs(): number | undefined {
        return this._shop.world.entityManager.getComponent<TweenUiOffset>(this._coach, TweenUiOffset)?.elapsedMs;
    }

    private get place(): NotePlace {
        return component(this._shop, this._coach, ShopTouchPlace).applied ? this._touchPlace : this._keysPlace;
    }

    private enqueueTouch(type: "pointerDown" | "pointerUp"): void {
        this._shop.world.resources.getOrCreate(Input).enqueue({type, button: PointerButton.Left, x: TITLE_WALL_X, y: TITLE_WALL_Y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS});
    }
}

async function checkCoachNotePlace(): Promise<void> {
    const shop = await openShop(new MemorySaveDataStore(), ShopMenuAction.NewShop), note = new CoachNote(shop), wrongEnds: string[] = [];
    nextCustomer(shop, POTION, TWO_TRIES);
    const slideAgain = (from: InputDevice, label: string) => {
        note.show(false);
        note.use(from, label);
        note.show(true);
    };
    const finishSlide = (label: string) => {
        note.watchFrames(note.slideFrames, label);
        if (!note.atRest()) wrongEnds.push(label);
    };
    for (const [from, to] of [[InputDevice.Keyboard, InputDevice.Touch], [InputDevice.Touch, InputDevice.Keyboard]] as const) {
        for (let frame = 0; frame < note.slideFrames; frame++) {
            const during = `${to} at frame ${frame}`, before = `${to} pressed ${frame} frames before`;
            slideAgain(from, during);
            note.watchFrames(frame, during);
            note.use(to, during);
            finishSlide(during);

            slideAgain(from, before);
            note.show(false);
            note.press(to);
            note.watchFrames(ONE_FRAME, before);
            note.release(to);
            note.watchFrames(frame, before);
            note.show(true);
            finishSlide(before);
        }

        const cutShort = `${to} after a slide cut short`;
        slideAgain(from, cutShort);
        note.watchFrames(MID_SLIDE_FRAMES, cutShort);
        note.show(false);
        note.use(to, cutShort);
        const stoppedMidway = note.sliding;
        note.show(true);
        finishSlide(cutShort);

        const paused = `${to} while paused`;
        slideAgain(from, paused);
        note.watchFrames(MID_SLIDE_FRAMES, paused);
        shop.tapPad(GamepadButton.Start);
        note.use(to, paused);
        const heldMidway = note.sliding && shop.paused();
        note.watchFrames(note.slideFrames, paused);
        shop.tapPad(GamepadButton.Start);
        finishSlide(paused);
        expect(stoppedMidway && heldMidway && !shop.paused(), `the tip's slide is stopped midway by hiding the tip and by pausing (${from} to ${to})`);
    }
    const wrong = [...new Set([...note.wrongRows, ...wrongEnds])];
    expect(wrong.length === 0, `a switch between keys and touch at any moment of the tip's slide leaves the tip at the place for that device (${wrong.join(", ")})`);
    expect(note.jumpsBack.size === 0, `the switch never makes the tip jump back (${[...note.jumpsBack].join(", ")})`);
    shop.world.stop();
}

async function checkCoachingOff(): Promise<void> {
    const store = new MemorySaveDataStore();
    const shop = await openShop(store, ShopMenuAction.NewShop);
    nextCustomer(shop, POTION, TWO_TRIES);
    const shownBefore = coachText(shop) !== undefined;
    openTipsSetting(shop);
    shop.click(shop.menuButton(ShopMenuAction.ToggleTips));
    shop.tap(Key.Escape);
    shop.tap(Key.Escape);
    expect(shownBefore && coachText(shop) === undefined, "the settings turn the tips off and the one on screen goes away");
    shop.tap(Key.R);
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();

    const reopened = await openShop(store, ShopMenuAction.Continue);
    nextCustomer(reopened, POTION, TWO_TRIES);
    expect(coachText(reopened) === undefined, "the tips stay off after a restart");
    reopened.world.stop();
}

function shownHelpPage(shop: Shop): string | undefined {
    const {pages, controls} = shop.world.resources.get(ShopConfig).howToPlay;
    return [...pages, controls].map(page => page.title).find(title => shop.screen.text().includes(`${HOW_TO_PLAY}: ${title}`));
}

function menuEntityCount(shop: Shop): number {
    return new EntityQuery(shop.world, [ShopMenuButton]).entityCountIncludingDisabled();
}

async function checkHowToPlay(): Promise<void> {
    const shop = await openGame(new MemorySaveDataStore());
    shop.step(SETTLE_FRAMES);
    const config = shop.world.resources.get(ShopConfig), {pages, controls} = config.howToPlay;
    const titleButtons = menuEntityCount(shop), lastPage = controls.title;
    const closed = () => {
        shop.step(KEY_FRAMES);
        return shownHelpPage(shop) === undefined && menuEntityCount(shop) === titleButtons && shop.focusedMenuAction() === ShopMenuAction.HowToPlay;
    };
    shop.tap(Key.Down);
    shop.tap(Key.Enter);
    const openedOn = shownHelpPage(shop), focused = shop.focusedMenuAction(), unread: string[] = [];
    for (const page of pages) {
        if (shownHelpPage(shop) !== page.title || !showsEveryLine(shop, page.text)) unread.push(page.title);
        shop.tap(Key.Right);
    }
    expect(openedOn === pages[0].title && focused === ShopMenuAction.ClosePage && unread.length === 0, `How to play opens on the goal with Back in focus, and Right shows each page whole at 80x24 (${unread.join(", ")})`);
    const keysTable = showsEveryLine(shop, controls.actions) && showsEveryLine(shop, controls.buttons.keys) && showsEveryLine(shop, config.hints.howToPlay.keys);
    shop.tapPad(GamepadButton.LeftBumper);
    const padTable = showsEveryLine(shop, controls.buttons.pad) && showsEveryLine(shop, controls.note.pad);
    shop.touchAt(EMPTY_FLOOR_X, EMPTY_FLOOR_Y);
    expect(shownHelpPage(shop) === lastPage && keysTable && padTable && showsEveryLine(shop, controls.buttons.touch), "the last page lists the controls of the device in use: keys, pad or touch");
    shop.tap(Key.Right);
    const stopsAtEnd = shownHelpPage(shop) === lastPage;
    shop.tap(Key.Enter);
    expect(stopsAtEnd && closed(), "the pages stop at the last one, and Enter on Back leaves to the title with How to play in focus");

    shop.tap(Key.Enter);
    shop.tap(Key.Escape);
    expect(closed() && shop.platform.quitCount === 0, "Esc leaves it without quitting the game");
    shop.tapPad(GamepadButton.South);
    shop.tapPad(GamepadButton.DPadRight);
    const padPage = shownHelpPage(shop);
    shop.tapPad(GamepadButton.East);
    expect(padPage === pages[1].title && closed(), "the pad opens it, turns the page and leaves with East");
    shop.click(shop.menuButton(ShopMenuAction.HowToPlay));
    shop.click(stepArrow(shop, NEXT));
    const clickedNext = shownHelpPage(shop);
    shop.click(stepArrow(shop, PREVIOUS));
    const clickedPrevious = shownHelpPage(shop);
    shop.click(shop.menuButton(ShopMenuAction.ClosePage));
    expect(clickedNext === pages[1].title && clickedPrevious === pages[0].title && closed(), "the mouse opens it, turns the pages and leaves");
    shop.touch(shop.menuButton(ShopMenuAction.HowToPlay));
    shop.touch(stepArrow(shop, NEXT));
    const tappedNext = shownHelpPage(shop);
    shop.touch(shop.menuButton(ShopMenuAction.ClosePage));
    expect(tappedNext === pages[1].title && closed(), "taps open it, turn the page and leave");

    shop.click(shop.menuButton(ShopMenuAction.NewShop));
    await shop.enterScene(SHOP_SCENE_FILE);
    shop.waitFor(ShopPhase.Haggling);
    const goldBefore = shop.state().gold;
    shop.tap(Key.Escape);
    moveTo(shop, ShopMenuAction.HowToPlay);
    shop.tap(Key.Enter);
    const openedPaused = shownHelpPage(shop) === pages[0].title && shop.paused();
    shop.tap(Key.S);
    shop.tapPad(GamepadButton.Start);
    expect(openedPaused && shownHelpPage(shop) === undefined && shop.paused() && shop.state().gold === goldBefore && shop.focusedMenuAction() === ShopMenuAction.HowToPlay, "the pause menu opens it too, and Start leaves it for the menu while the shop stays paused");
    shop.tap(Key.Escape);
    expect(!shop.state().paused && shop.state().phase === ShopPhase.Haggling, "the next Esc resumes the haggle");
    shop.world.stop();
}

function settingsOpen(shop: Shop): boolean {
    return new EntityQuery(shop.world, [SettingRow]).entityCountIncludingDisabled() > 0;
}

function overlaps(left: UiRect, right: UiRect): boolean {
    return left.x < right.x + right.width && right.x < left.x + left.width && left.y < right.y + right.height && right.y < left.y + left.height;
}

async function checkSettings(): Promise<void> {
    const shop = await openGame(new MemorySaveDataStore());
    shop.step(SETTLE_FRAMES);
    const config = shop.world.resources.get(ShopConfig), titleButtons = menuEntityCount(shop);
    const closed = () => {
        shop.step(KEY_FRAMES);
        return !settingsOpen(shop) && menuEntityCount(shop) === titleButtons && shop.focusedMenuAction() === ShopMenuAction.Settings;
    };
    moveTo(shop, ShopMenuAction.Settings);
    shop.tap(Key.Enter);
    const text = shop.screen.text();
    expect(["Settings", "Music", "Sound", TIPS_ON_LABEL, "Reset records", "Back"].every(row => text.includes(row)) && !text.includes("Fullscreen") && showsEveryLine(shop, config.hints.settings.keys),
        "Settings opens from the title at 80x24 with every row, and no Fullscreen on a host that cannot switch");
    expect(shop.focusedMenuAction() === ShopMenuAction.MusicVolume, "Settings starts on the music volume");
    moveTo(shop, ShopMenuAction.ToggleTips);
    shop.tap(Key.Right);
    const offByRight = shop.screen.text().includes(TIPS_OFF_LABEL);
    shop.tapPad(GamepadButton.DPadLeft);
    expect(offByRight && shop.screen.text().includes(TIPS_ON_LABEL) && showsEveryLine(shop, config.hints.settings.pad), "Left and Right switch the tips too");
    shop.tap(Key.Escape);
    expect(closed() && shop.platform.quitCount === 0, "Esc leaves Settings for the title without quitting");
    shop.tapPad(GamepadButton.South);
    const openedByPad = settingsOpen(shop);
    shop.tapPad(GamepadButton.East);
    expect(openedByPad && closed(), "the pad opens Settings and East leaves");
    shop.click(shop.menuButton(ShopMenuAction.Settings));
    shop.click(shop.menuButton(ShopMenuAction.ClosePage));
    const clickedBack = closed();
    shop.touch(shop.menuButton(ShopMenuAction.Settings));
    const openedByTap = settingsOpen(shop) && showsEveryLine(shop, config.hints.settings.touch);
    shop.touch(shop.menuButton(ShopMenuAction.ClosePage));
    expect(clickedBack && openedByTap && closed(), "the mouse and taps open Settings and leave with Back");
    shop.click(shop.menuButton(ShopMenuAction.NewShop));
    await shop.enterScene(SHOP_SCENE_FILE);
    shop.waitFor(ShopPhase.Haggling);
    openSettingsFromPause(shop);
    const openedPaused = settingsOpen(shop) && shop.paused();
    shop.tap(Key.S);
    shop.tapPad(GamepadButton.Start);
    expect(openedPaused && !settingsOpen(shop) && shop.paused() && shop.state().phase === ShopPhase.Haggling && shop.focusedMenuAction() === ShopMenuAction.Settings,
        "Settings opens from the pause menu, Start leaves it for the menu and the shop stays paused");
    shop.world.stop();
}

function fullscreenRequestsOf(player: MemoryHostCommandPlayer): boolean[] {
    const reader = new HostCommandReader(), requests: boolean[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            const command = reader.channel === HOST_WINDOW_CHANNEL_NAME ? readHostWindowCommand(reader) : undefined;
            if (command?.kind === "setFullscreen") requests.push(command.fullscreen);
        }
    }
    return requests;
}

async function checkFullscreen(): Promise<void> {
    const store = new MemorySaveDataStore(), player = new MemoryHostCommandPlayer(), shop = await openGame(store, player);
    const reportWindow = (fullscreen: boolean) => {
        shop.world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: SWITCHES_FREELY});
        shop.step(KEY_FRAMES);
    };
    shop.step(SETTLE_FRAMES);
    reportWindow(WINDOWED);
    moveTo(shop, ShopMenuAction.Settings);
    shop.tap(Key.Enter);
    shop.step(KEY_FRAMES);
    const offered = shop.screen.text().includes(FULLSCREEN_OFF_LABEL);
    moveTo(shop, ShopMenuAction.ToggleFullscreen);
    shop.tap(Key.Enter);
    expect(offered && fullscreenRequestsOf(player).join() === `${FULLSCREEN}` && shop.screen.text().includes(FULLSCREEN_ON_LABEL), "where the host can switch, Settings offers Fullscreen, asks the host once and shows the choice");
    reportWindow(FULLSCREEN);
    const shownOn = shop.screen.text().includes(FULLSCREEN_ON_LABEL);
    shop.tap(Key.Left);
    expect(shownOn && fullscreenRequestsOf(player).join() === `${FULLSCREEN},${WINDOWED}`, "a host in fullscreen shows it as on, and Left asks to leave it");
    reportWindow(WINDOWED);
    reportWindow(FULLSCREEN);
    await shop.world.resources.get(SaveData).flush();
    expect((storedData(store, SETTINGS_DOCUMENT.key) as {fullscreen?: boolean}).fullscreen === FULLSCREEN, "the host's last fullscreen state is saved");
    shop.world.stop();

    const laterPlayer = new MemoryHostCommandPlayer(), later = await openGame(store, laterPlayer);
    later.step(SETTLE_FRAMES);
    const askedEarly = fullscreenRequestsOf(laterPlayer).length;
    later.world.resources.get(Input).enqueue({type: "windowState", fullscreen: WINDOWED, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: SWITCHES_FREELY});
    later.step(SETTLE_FRAMES);
    expect(askedEarly === 0 && fullscreenRequestsOf(laterPlayer).join() === `${FULLSCREEN}`, "the next start asks for fullscreen again, once, when the host says it can switch");
    later.world.stop();
}

async function checkBrowserFullscreen(): Promise<void> {
    const store = new MemorySaveDataStore([[SETTINGS_DOCUMENT.key, saveDocumentText(SETTINGS_DOCUMENT.version, {fullscreen: FULLSCREEN})]]);
    const player = new MemoryHostCommandPlayer(), shop = await openGame(store, player);
    const reportWindow = (fullscreen: boolean) => {
        shop.world.resources.get(Input).enqueue({type: "windowState", fullscreen, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction: NEEDS_PLAYER_ACTION});
        shop.step(SETTLE_FRAMES);
    };
    shop.step(SETTLE_FRAMES);
    reportWindow(WINDOWED);
    const askedAtLaunch = fullscreenRequestsOf(player).length;
    moveTo(shop, ShopMenuAction.Settings);
    shop.tap(Key.Enter);
    shop.step(KEY_FRAMES);
    expect(askedAtLaunch === 0 && shop.screen.text().includes(FULLSCREEN_OFF_LABEL), "a browser starts windowed with fullscreen saved: nothing is asked at launch and Settings shows it off");
    moveTo(shop, ShopMenuAction.ToggleFullscreen);
    shop.tap(Key.Enter);
    expect(fullscreenRequestsOf(player).join() === `${FULLSCREEN}`, "the player's own key press asks the browser for fullscreen");
    reportWindow(FULLSCREEN);
    const shownOn = shop.screen.text().includes(FULLSCREEN_ON_LABEL);
    reportWindow(WINDOWED);
    expect(shownOn && shop.screen.text().includes(FULLSCREEN_OFF_LABEL) && fullscreenRequestsOf(player).join() === `${FULLSCREEN}`, "leaving fullscreen with the browser's own Escape shows it off and asks for nothing");
    shop.world.stop();
}

function pressQuitKey(shop: Shop): void {
    shop.world.resources.get(Input).enqueue({type: "keyDown", key: Key.C, repeat: FIRST_PRESS, ...CTRL});
    shop.step(KEY_FRAMES);
    shop.world.resources.get(Input).enqueue({type: "keyUp", key: Key.C, ...CTRL});
    shop.step(KEY_FRAMES);
}

function pressEveryWayToQuit(shop: Shop): void {
    shop.tap(Key.Escape);
    shop.tap(Key.Escape);
    shop.tapPad(GamepadButton.East);
    shop.tapPad(GamepadButton.East);
    pressQuitKey(shop);
}

function reportHostWindow(shop: Shop, fullscreenNeedsPlayerAction: boolean): void {
    shop.world.resources.get(Input).enqueue({type: "windowState", fullscreen: WINDOWED, fullscreenSwitchable: SWITCHABLE, fullscreenNeedsPlayerAction});
}

function framesNamingQuitting(shop: Shop, frames: number): number {
    let naming = 0;
    for (let frame = 0; frame < frames; frame++) {
        shop.step();
        if (NAMES_QUITTING.test(shop.screen.text()) || shop.focusedMenuAction() === ShopMenuAction.Quit) naming++;
    }
    return naming;
}

function focusOrderOf(shop: Shop, key: Key, presses: number): string {
    return Array.from({length: presses}, () => {
        shop.tap(key);
        return shop.focusedMenuAction();
    }).join();
}

function gapBelow(shop: Shop, upper: ShopMenuAction, lower: Entity): number {
    return component(shop, lower, UiRect).y - bottomOf(shop, shop.menuButton(upper));
}

function titleHint(shop: Shop, kind: ShopHintKind = ShopHintKind.Title): Entity {
    let found: Entity | undefined;
    new EntityQuery(shop.world, [ShopHintText]).stream({read: {hint: ShopHintText}}, {includeEntity: true}).forEach(({entity, hint}) => {
        if (hint.hint === kind) found = entity;
    });
    if (found === undefined) throw new Error("the title has no hint");
    return found;
}

async function checkBrowserNeverQuits(): Promise<void> {
    const shop = await openGame(new MemorySaveDataStore(), new MemoryHostCommandPlayer()), hints = shop.world.resources.get(ShopConfig).hints.titleWithoutQuit;
    const namedEarly = framesNamingQuitting(shop, FRAMES_BEFORE_REPORT);
    expect(namedEarly === 0 && shop.focusedMenuAction() === ShopMenuAction.NewShop, `no frame before the host says what it is shows or focuses Quit, and New shop has the focus (${namedEarly})`);
    pressEveryWayToQuit(shop);
    expect(shop.platform.quitCount === NO_QUITS && shop.focusedMenuAction() === ShopMenuAction.NewShop, "before the host says what it is, no key or pad button quits");
    reportHostWindow(shop, NEEDS_PLAYER_ACTION);
    expect(framesNamingQuitting(shop, FRAMES_BEFORE_REPORT) === 0, "a browser title never shows Quit once the browser has reported");
    shop.tap(Key.F1);
    const keysHint = showsEveryLine(shop, hints.keys);
    pressEveryWayToQuit(shop);
    shop.tapPad(GamepadButton.East);
    const padHint = showsEveryLine(shop, hints.pad);
    expect(shop.platform.quitCount === NO_QUITS && shop.focusedMenuAction() === ShopMenuAction.NewShop, `Esc, East and Ctrl+C do nothing on a browser title (${shop.platform.quitCount})`);
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    expect(keysHint && padHint && showsEveryLine(shop, hints.touch) && !NAMES_QUITTING.test(shop.screen.text()), "the browser title hint leaves out quitting for keys, pad and touch");

    const down = focusOrderOf(shop, Key.Down, TITLE_BUTTONS_IN_BROWSER.length), up = focusOrderOf(shop, Key.Up, TITLE_BUTTONS_IN_BROWSER.length);
    const [first, ...others] = TITLE_BUTTONS_IN_BROWSER;
    expect(down === [...others, first].join() && up === [...[...others].reverse(), first].join(), `the browser title wraps past Settings both ways (${down}; ${up})`);
    const rowGap = component(shop, titleHint(shop, ShopHintKind.TitleWithoutQuit), UiRect).y - bottomOf(shop, shop.menuButton(ShopMenuAction.Settings));
    const buttonGap = gapBelow(shop, ShopMenuAction.Goals, shop.menuButton(ShopMenuAction.Settings));

    for (const action of [ShopMenuAction.HowToPlay, ShopMenuAction.Goals, ShopMenuAction.Settings]) {
        moveTo(shop, action);
        shop.tap(Key.Enter);
        const shownOnPage = framesNamingQuitting(shop, SETTLE_FRAMES);
        shop.tap(Key.Escape);
        expect(shownOnPage + framesNamingQuitting(shop, SETTLE_FRAMES) === 0 && shop.focusedMenuAction() === action, `opening and closing ${action} brings no Quit into a browser`);
    }

    moveTo(shop, ShopMenuAction.NewShop);
    shop.tap(Key.Enter);
    await shop.enterScene(SHOP_SCENE_FILE);
    for (const phase of [ShopPhase.Arriving, ShopPhase.Haggling]) {
        shop.waitFor(phase);
        pressQuitKey(shop);
    }
    shop.tap(Key.Escape);
    pressQuitKey(shop);
    expect(shop.paused() && shop.platform.quitCount === NO_QUITS && shop.screen.text().includes("Back to title") && !NAMES_QUITTING.test(shop.screen.text()),
        "Ctrl+C does nothing in the shop or its pause menu, which keeps Back to title");
    moveTo(shop, ShopMenuAction.BackToTitle);
    shop.tap(Key.Enter);
    let namedOnReturn = 0;
    for (let frame = 0; frame < MAX_SCENE_FRAMES; frame++) {
        await pendingWorkSettled();
        namedOnReturn += framesNamingQuitting(shop, 1);
    }
    pressEveryWayToQuit(shop);
    expect(namedOnReturn === 0 && shop.focusedMenuAction() === ShopMenuAction.Continue && shop.platform.quitCount === NO_QUITS, `back on the title no frame shows Quit and nothing quits (${namedOnReturn}, ${shop.platform.quitCount})`);
    const newShopLabel = () => component(shop, shop.menuButton(ShopMenuAction.NewShop), UiText).text, usualLabel = newShopLabel();
    moveTo(shop, ShopMenuAction.NewShop);
    shop.tap(Key.Enter);
    const askedLabel = newShopLabel();
    shop.tap(Key.Escape);
    expect(askedLabel === GIVE_UP_LABEL && newShopLabel() === usualLabel && shop.focusedMenuAction() === ShopMenuAction.NewShop, "Esc on a browser title takes back the question about the old shop");
    shop.world.stop();

    const terminal = await openGame(new MemorySaveDataStore());
    terminal.step(SETTLE_FRAMES);
    const quit = terminal.menuButton(ShopMenuAction.Quit), quitGap = component(terminal, titleHint(terminal), UiRect).y - bottomOf(terminal, quit);
    expect(rowGap === quitGap && buttonGap === gapBelow(terminal, ShopMenuAction.Settings, quit), `the browser menu closes up where Quit was (${rowGap}, ${buttonGap})`);
    terminal.world.stop();
}

async function checkDesktopQuits(): Promise<void> {
    const shop = await openGame(new MemorySaveDataStore(), new MemoryHostCommandPlayer()), hints = shop.world.resources.get(ShopConfig).hints.title;
    shop.step(SETTLE_FRAMES);
    reportHostWindow(shop, SWITCHES_FREELY);
    shop.step(KEY_FRAMES);
    expect(shop.focusedMenuAction() === ShopMenuAction.NewShop && showsEveryLine(shop, hints.keys) && shop.world.entityManager.isEnabled(shop.menuButton(ShopMenuAction.Quit)), "a desktop window shows Quit and its hint once it has reported, with the focus still on New shop");
    const order = focusOrderOf(shop, Key.Down, TITLE_BUTTONS_BELOW_NEW_SHOP.length);
    expect(order === TITLE_BUTTONS_BELOW_NEW_SHOP.join(), `Quit is the last button of a desktop title (${order})`);
    moveTo(shop, ShopMenuAction.NewShop);
    shop.tap(Key.Escape);
    const quitsAfterFirst = shop.platform.quitCount, focused = shop.focusedMenuAction();
    shop.tap(Key.Escape);
    expect(quitsAfterFirst === NO_QUITS && focused === ShopMenuAction.Quit && shop.platform.quitCount === ONE_QUIT, "on a desktop title Esc moves to Quit and a second Esc quits");

    const byKey = await openGame(new MemorySaveDataStore(), new MemoryHostCommandPlayer());
    byKey.step(SETTLE_FRAMES);
    reportHostWindow(byKey, SWITCHES_FREELY);
    byKey.step(KEY_FRAMES);
    pressQuitKey(byKey);
    expect(byKey.platform.quitCount === ONE_QUIT, "Ctrl+C still quits a desktop window");

    const terminal = await openGame(new MemorySaveDataStore());
    const framesUntil = (label: string) => {
        let frames = 0;
        for (; frames < FRAMES_BEFORE_REPORT && !terminal.screen.text().includes(label); frames++) terminal.step();
        return frames;
    };
    framesUntil("New shop");
    const framesLater = framesUntil("Quit");
    expect(framesLater <= ONE_FRAME && showsEveryLine(terminal, hints.keys), `a terminal, which never reports a window, shows Quit and its hint within a frame of its title (${framesLater})`);
    pressQuitKey(terminal);
    expect(terminal.platform.quitCount === ONE_QUIT, "Ctrl+C still quits a terminal");
}

async function checkResetRecords(): Promise<void> {
    const wins = {[NORMAL_NAME]: [{days: RECORD_DAYS, goldLeft: SPARE_GOLD}]};
    const store = new MemorySaveDataStore([
        [SHOP_RECORDS_DOCUMENT.key, saveDocumentText(SHOP_RECORDS_DOCUMENT.version, wins)],
    ]);
    const shop = await openGame(store), kept = () => storedData(store, SHOP_RECORDS_DOCUMENT.key) !== undefined;
    shop.step(SETTLE_FRAMES);
    const bestBefore = shop.screen.text().includes(`Best: the deed in ${RECORD_DAYS} days`);
    moveTo(shop, ShopMenuAction.Settings);
    shop.tap(Key.Enter);
    moveTo(shop, ShopMenuAction.ResetRecords);
    const resetButton = {...component(shop, shop.menuButton(ShopMenuAction.ResetRecords), UiRect)} as UiRect;
    shop.tap(Key.Enter);
    const asked = shop.screen.text().includes(RESET_WARNING), focused = shop.focusedMenuAction();
    expect(KEPT_AFTER_RESET.every(line => shop.screen.text().includes(line)), "the question says that goals and decorations stay, whole at 80x24");
    expect(asked && focused === ShopMenuAction.CancelReset && !overlaps(resetButton, component(shop, shop.menuButton(ShopMenuAction.ConfirmReset), UiRect)),
        "Reset records asks first, with keeping them in focus and the clearing button away from where Reset records was");
    shop.tap(Key.Enter);
    await shop.world.resources.get(SaveData).flush();
    expect(settingsOpen(shop) && !shop.screen.text().includes(RESET_WARNING) && kept(), "a second Enter keeps the records");
    moveTo(shop, ShopMenuAction.ResetRecords);
    shop.tapPad(GamepadButton.South);
    shop.tapPad(GamepadButton.East);
    await shop.world.resources.get(SaveData).flush();
    expect(settingsOpen(shop) && !shop.screen.text().includes(RESET_WARNING) && kept(), "East leaves the question without clearing");
    moveTo(shop, ShopMenuAction.ResetRecords);
    shop.tap(Key.Enter);
    shop.tap(Key.Down);
    shop.tap(Key.Enter);
    await shop.world.resources.get(SaveData).flush();
    const said = shop.screen.text().includes(RESET_DONE);
    shop.tap(Key.Escape);
    expect(bestBefore && said && !kept() && shop.screen.text().includes("No deed bought yet") && !shop.screen.text().includes("Best:"), "choosing to clear them does, says so, and the title shows no best at once");
    shop.world.stop();
}

function reachedGoals(shop: Shop): string {
    return shop.world.resources.get(ShopConfig).goals.map(({id}) => id).filter(id => hasEarnedGoal(shop.world, id)).join();
}

function decorOf(shop: Shop, slot: string): string {
    return chosenDecorOf(shop.world, shop.world.resources.get(ShopConfig).decorSlots.find(({name}) => name === slot)!).name;
}

function decorSprite(shop: Shop, slot: string): {readonly opacity: number; readonly picture: string | undefined} {
    let found: {readonly opacity: number; readonly picture: string | undefined} | undefined;
    new EntityQuery(shop.world, [ShopDecorPiece, Sprite]).stream({read: {piece: ShopDecorPiece, sprite: Sprite}}).forEach(({piece, sprite}) => {
        if (piece.slot === slot) found = {opacity: sprite.opacity, picture: sprite.image?.sourcePath};
    });
    if (found === undefined) throw new Error(`no ${slot} decor in the scene`);
    return found;
}

function decorArrow(shop: Shop, slot: number, step: number): Entity {
    let found: Entity | undefined;
    new EntityQuery(shop.world, [ShopDecorButton]).stream({read: {button: ShopDecorButton}}, {includeEntity: true}).forEach(({entity, button}) => {
        if (button.slot === slot && button.step === step && !button.names) found = entity;
    });
    if (found === undefined) throw new Error(`no arrow for decor ${slot}`);
    return found;
}

function goalsStore(earned: readonly string[], decor: Readonly<Record<string, string>> = {}): MemorySaveDataStore {
    return new MemorySaveDataStore([
        [GOALS_DOCUMENT.key, saveDocumentText(GOALS_DOCUMENT.version, {earned})],
        [DECOR_DOCUMENT.key, saveDocumentText(DECOR_DOCUMENT.version, decor)],
    ]);
}

function stockOneOfEach(shop: Shop): void {
    shop.state().stock = shop.state().stock.map(() => 1);
    shop.step(KEY_FRAMES);
}

function sellToEveryone(shop: Shop): void {
    while (shop.state().phase !== ShopPhase.DayOver && shop.waitFor(ShopPhase.Haggling)) {
        setCustomer(shop, BREAD, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
        stockOneOfEach(shop);
        shop.tap(Key.S);
        for (let frame = 0; frame < MAX_WAIT_FRAMES && shop.state().phase === ShopPhase.Leaving; frame++) shop.step();
    }
    shop.step(KEY_FRAMES);
}

async function checkGoals(): Promise<void> {
    const store = goalsStore([UNKNOWN_GOAL]), shop = await openShop(store, ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), state = () => shop.state();
    const {goalToast} = config, normal = difficultyNamed(config, NORMAL_NAME), statusRow = () => shop.screen.text().split(LINE_BREAK)[STATUS_ROW_Y];
    const waitOutToasts = () => {
        while (shopGoalsOf(shop.world).unannounced.length > 0 || shop.screen.text().includes(GOAL_REACHED)) shop.step(SETTLE_FRAMES);
    };
    nextCustomer(shop, BREAD, TWO_TRIES).offer = HIGHEST_PRICE_GOLD;
    shop.tap(Key.S);
    shop.step(framesFor(goalToast.slideMs));
    const toast = shop.screen.text().includes(`${GOAL_REACHED} Great sale   New: Green walls`), hudWhole = statusRow().includes("Gold") && statusRow().includes("Pause");
    expect(reachedGoals(shop) === "greatSale" && toast && hudWhole, "a first great sale reaches its goal, and a toast below the HUD names it and what it unlocks");
    shop.tap(Key.Escape);
    shop.step(framesFor(goalToast.showMs));
    const heldWhilePaused = shop.screen.text().includes(GOAL_REACHED);
    shop.tap(Key.Escape);
    shop.step(framesFor(goalToast.showMs));
    expect(heldWhilePaused && !shop.screen.text().includes(GOAL_REACHED), "the toast waits while the shop is paused and then goes by itself");
    nextCustomer(shop, BREAD, TWO_TRIES).offer = HIGHEST_PRICE_GOLD;
    shop.tap(Key.S);
    expect(shopGoalsOf(shop.world).unannounced.length === 0 && !shop.screen.text().includes(GOAL_REACHED), "a goal is announced only once");

    const itemsSold = config.goals.find(({id}) => id === "itemsSold")!.amount, dayEarnings = config.goals.find(({id}) => id === "dayEarnings")!.amount;
    state().run.itemsSold = itemsSold - TWO_STEPS;
    nextCustomer(shop, BREAD, TWO_TRIES);
    stockOneOfEach(shop);
    shop.tap(Key.S);
    const oneShort = hasEarnedGoal(shop.world, "itemsSold");
    nextCustomer(shop, BREAD, TWO_TRIES);
    stockOneOfEach(shop);
    shop.tap(Key.S);
    expect(!oneShort && hasEarnedGoal(shop.world, "itemsSold"), `selling ${itemsSold} items in one shop reaches its goal, and one fewer does not`);
    waitOutToasts();
    sellToEveryone(shop);
    shop.step(framesFor(goalToast.slideMs));
    expect(reachedGoals(shop) === "rentPaid,greatSale,everyoneBought,itemsSold" && statusRow().includes(`${GOAL_REACHED} First rent   New: Fern`) && statusRow().includes("Gold") && shop.screen.text().includes(`Day ${FIRST_DAY} is over (${NORMAL_NAME})`),
        "a day where everyone bought reaches two goals at closing, and the evening's toast leaves the panel and the gold in sight");
    shop.step(framesFor(goalToast.showMs) + SETTLE_FRAMES);
    expect(statusRow().includes(`${GOAL_REACHED} Full house`), "the second toast follows the first");
    waitOutToasts();

    state().upgrades = config.upgrades.map(({name}) => name).filter(name => name !== TEA_KETTLE);
    state().gold = upgradeOf(config, TEA_KETTLE).cost;
    shop.step(KEY_FRAMES);
    const beforeLast = hasEarnedGoal(shop.world, "everyUpgrade");
    shop.click(upgradeRow(shop, TEA_KETTLE));
    expect(!beforeLast && hasEarnedGoal(shop.world, "everyUpgrade"), "buying the last upgrade reaches the goal for owning them all");
    shop.click(daySummaryIn(shop).button);
    shop.step(framesFor(config.repeatGuardMs));
    shop.click(daySummaryIn(shop).button);
    const spellbook = indexNamed(config.items, SPELLBOOK_NAME), noble = indexNamed(config.customerKinds, NOBLE_NAME), adventurer = indexNamed(config.customerKinds, ADVENTURER_NAME);
    for (const kind of [adventurer, noble]) {
        nextCustomer(shop, spellbook, TWO_TRIES).kind = kind;
        stockOneOfEach(shop);
        shop.tap(Key.S);
        expect(hasEarnedGoal(shop.world, "nobleSpellbook") === (kind === noble), `a Spellbook sold to ${kind === noble ? "a Noble reaches" : "an Adventurer does not reach"} the goal`);
    }
    nextCustomer(shop, BREAD, TWO_TRIES).regular = FIRST_REGULAR;
    stockOneOfEach(shop);
    state().regulars[FIRST_REGULAR].trust = peopleOf(shop).trust.most - 1;
    shop.tap(Key.S);
    shop.waitFor(ShopPhase.Haggling);
    setVisit(shop, {form: VisitForm.Collect, goods: [goodsCountOf(BREAD)], offer: LOW_OFFER_GOLD, limit: LOW_OFFER_GOLD, patience: ONE_TRY, dueDay: state().day});
    stockOneOfEach(shop);
    const beforeOrder = hasEarnedGoal(shop.world, "orderDelivered");
    shop.tap(Key.S);
    shop.waitFor(ShopPhase.Haggling);
    setVisit(shop, {form: VisitForm.Special, special: peopleOf(shop).specials.days.findIndex(({kind}) => kind === SpecialKind.Inspector), patience: ONE_TRY});
    stockOneOfEach(shop);
    shop.tap(Key.S);
    expect(hasEarnedGoal(shop.world, "fullTrust") && !beforeOrder && hasEarnedGoal(shop.world, "orderDelivered") && hasEarnedGoal(shop.world, "inspection"), "a regular's full trust, an order handed over and a passed inspection reach their goals");
    state().earnedToday = dayEarnings;
    const quickDays = config.goals.find(({id}) => id === "quickDeed")!.amount;
    state().day = quickDays + 1;
    winToday(shop, normal, NO_GOLD);
    expect(hasEarnedGoal(shop.world, "dayEarnings") && hasEarnedGoal(shop.world, "deedNormal") && !hasEarnedGoal(shop.world, "quickDeed") && !hasEarnedGoal(shop.world, "plainDeed"),
        "a good day and the deed on Normal reach their goals; a late deed with upgrades is neither quick nor plain");
    shop.tap(Key.Enter);
    state().day = quickDays;
    winToday(shop, normal, NO_GOLD);
    expect(hasEarnedGoal(shop.world, "quickDeed") && hasEarnedGoal(shop.world, "plainDeed") && !hasEarnedGoal(shop.world, "deedEasy") && !hasEarnedGoal(shop.world, "deedHard"),
        "a deed on the last quick day without upgrades is both, and counts for Normal only");
    for (const name of [EASY_NAME, HARD_NAME]) {
        shop.tap(Key.Enter);
        state().difficulty = difficultyIndex(config, name);
        winToday(shop, difficultyNamed(config, name), NO_GOLD);
    }
    expect(reachedGoals(shop) === config.goals.map(({id}) => id).join(), "with the deed on Easy and Hard, every goal can be reached");
    await shop.world.resources.get(SaveData).flush();
    const saved = (storedData(store, GOALS_DOCUMENT.key) as {earned: string[]}).earned;
    expect(saved.length === config.goals.length + 1 && saved.includes(UNKNOWN_GOAL), "goals are saved apart from the run, and a name this version does not know is kept");
    shop.world.stop();
}

async function checkGoalsPage(): Promise<void> {
    const shop = await openGame(goalsStore(["greatSale", UNKNOWN_GOAL])), config = shop.world.resources.get(ShopConfig);
    shop.step(SETTLE_FRAMES);
    const titleButtons = menuEntityCount(shop);
    const closed = () => {
        shop.step(KEY_FRAMES);
        return menuEntityCount(shop) === titleButtons && shop.focusedMenuAction() === ShopMenuAction.Goals;
    };
    moveTo(shop, ShopMenuAction.Goals);
    shop.tap(Key.Enter);
    const rows = shop.screen.text().split(LINE_BREAK), rewards = new Map(config.decorSlots.flatMap(({options}) => options).map(({goal, name}) => [goal, name]));
    const cut = config.goals.filter(goal => !rows.some(row => row.includes(` ${goal.name} `) && row.includes(` ${goalDescription(goal)} `) && row.includes(rewards.get(goal.id) ?? "") && row.includes(goal.id === "greatSale" ? "[x]" : "[  ]")));
    expect(cut.length === 0 && shop.screen.text().includes(`Goals: 1 of ${config.goals.length} reached`) && showsEveryLine(shop, config.hints.goals.keys),
        `the Goals page lists every goal whole at 80x24, reached or not, with what it unlocks (${cut.map(({name}) => name).join(", ")})`);
    shop.tap(Key.Right);
    const onBack = shop.focusedMenuAction() === ShopMenuAction.ClosePage;
    shop.tap(Key.Enter);
    expect(onBack && closed(), "Right and Enter leave with Back, and Goals has the focus again");
    shop.tapPad(GamepadButton.South);
    shop.tapPad(GamepadButton.East);
    const leftByPad = closed();
    shop.touch(shop.menuButton(ShopMenuAction.Goals));
    shop.touch(shop.menuButton(ShopMenuAction.ClosePage));
    expect(leftByPad && closed(), "the pad and taps open and leave it too");
    shop.world.stop();
}

async function checkDecorate(): Promise<void> {
    const store = goalsStore(["greatSale", "everyoneBought", "rentPaid"], {Walls: "Blue walls", Cat: "a cat from later"}), shop = await openGame(store);
    shop.step(SETTLE_FRAMES);
    expect(decorOf(shop, "Walls") === "Brown walls" && decorOf(shop, "Cat") === "No cat" && decorSprite(shop, "Cat").opacity !== SHOWN, "a saved choice that is locked or unknown falls back to the plain one");
    const brown = decorSprite(shop, "Walls").picture;
    moveTo(shop, ShopMenuAction.Goals);
    shop.tap(Key.Enter);
    shop.tap(Key.Enter);
    const names = (...lines: string[]) => lines.every(line => shop.screen.text().includes(line));
    expect(names("Decorate the shop", "Brown walls", "Oak floor", "No plant", "No cat") && names("extras unlocked."), "Decorate opens from the Goals page with a row for each choice");
    shop.tap(Key.Right);
    const green = decorSprite(shop, "Walls").picture;
    expect(names("Green walls") && green !== brown, "Right changes the walls and the shop behind shows it at once");
    shop.tap(Key.Right);
    expect(names("Brown walls") && decorSprite(shop, "Walls").picture === brown, "the walls still locked are skipped, and the choice wraps to the plain ones");
    shop.tapPad(GamepadButton.DPadLeft);
    shop.tap(Key.Down);
    shop.tap(Key.Enter);
    expect(names("Green walls", "Oak floor"), "a choice with nothing unlocked stays as it is");
    const slots = shop.world.resources.get(ShopConfig).decorSlots, plant = slots.findIndex(({name}) => name === "Plant"), cat = slots.findIndex(({name}) => name === "Cat");
    shop.click(decorArrow(shop, plant, 1));
    shop.touch(decorArrow(shop, cat, -1));
    expect(names("Fern", "Ginger cat") && decorSprite(shop, "Plant").opacity === SHOWN && decorSprite(shop, "Cat").opacity === SHOWN, "a click on > and a tap on < bring in the fern and the cat");
    moveTo(shop, ShopMenuAction.ClosePage);
    const rowsAndBack = slots.length + 1, stepped = Array.from({length: rowsAndBack}, () => {
        shop.tap(Key.Down);
        return shop.focusedMenuAction();
    });
    expect(stepped.join() === [...slots.map(() => ShopMenuAction.ChangeDecor), ShopMenuAction.ClosePage].join(), `Down walks the rows and Back and never stops on an arrow (${stepped.join()})`);
    shop.tap(Key.Escape);
    const backOnGoals = names("Goals: 3 of");
    shop.tap(Key.Escape);
    expect(backOnGoals && shop.focusedMenuAction() === ShopMenuAction.Goals && names("New shop"), "Esc goes back to the goals and then to the title");
    shop.click(shop.menuButton(ShopMenuAction.NewShop));
    await shop.enterScene(SHOP_SCENE_FILE);
    expect(decorSprite(shop, "Walls").picture === green && decorSprite(shop, "Plant").opacity === SHOWN && decorSprite(shop, "Cat").opacity === SHOWN, "the shop opens decorated");
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();
    const reopened = await openGame(store);
    reopened.step(SETTLE_FRAMES);
    expect(decorOf(reopened, "Walls") === "Green walls" && decorOf(reopened, "Cat") === "Ginger cat", "the choices are kept after a restart");
    reopened.world.stop();
}

function shownEmote(shop: Shop): string | undefined {
    let shown: string | undefined;
    new EntityQuery(shop.world, [ShopEmote, Sprite, SpriteAnimator]).stream({read: {sprite: Sprite, animator: SpriteAnimator}}).forEach(({sprite, animator}) => {
        if (sprite.opacity === SHOWN) shown = animator.clip;
    });
    return shown;
}

function emoteX(shop: Shop): number {
    let x = NO_CUSTOMER_X;
    new EntityQuery(shop.world, [ShopEmote, LocalPosition]).stream({read: {position: LocalPosition}}).forEach(({position}) => {
        x = position.x;
    });
    return x;
}

function framesUntilGone(shop: Shop): number {
    let frames = 0;
    for (; frames < MAX_WAIT_FRAMES && shop.state().phase === ShopPhase.Leaving; frames++) shop.step();
    return frames;
}

async function checkReactions(): Promise<void> {
    const audio = new MemoryHostCommandPlayer(), shop = await openShop(new MemorySaveDataStore(), ShopMenuAction.NewShop, audio);
    const {reactions, counterXUnits} = shop.world.resources.get(ShopConfig), {shakeMs, shakeUnits} = reactions.stormOut;
    const triesAfterClose = triesLeftAfterSteepAsk(shop, ONE_TRY);
    nextCustomer(shop, BREAD, triesAfterClose + 1);
    const calm = shownEmote(shop);
    ask(shop, HIGHEST_PRICE_GOLD + 1);
    expect(calm === undefined && shownEmote(shop) === CustomerMood.Close && shop.screen.text().includes(`Patience ${"♥".repeat(triesAfterClose)}♡`), "a refused close ask shows the thinking bubble and empties a patience heart");
    shop.step(framesFor(reactions.showMs));
    expect(shownEmote(shop) === undefined, "the bubble goes away after a moment");
    ask(shop, OUTRAGEOUS_ASK_GOLD);
    const steep = shownEmote(shop);
    shop.step(framesFor(reactions.showMs));
    expect(steep === CustomerMood.Steep && shownEmote(shop) === CustomerMood.LastChance && shop.screen.text().includes("Last chance! ♥"), "an ask far too high shows a cross, then the last chance stays in the bubble");

    ask(shop, OUTRAGEOUS_ASK_GOLD);
    const stormed = shownEmote(shop), shaking = shop.customerX(), heldFrames = framesFor(shakeMs) - KEY_FRAMES * 2;
    let widestShakeUnits = 0;
    for (let frame = 0; frame < heldFrames - 1; frame++) {
        widestShakeUnits = Math.max(widestShakeUnits, Math.abs(shop.customerX() - counterXUnits));
        shop.step();
    }
    expect(stormed === CustomerMood.Stormed && shaking !== counterXUnits && widestShakeUnits > shakeUnits * HALF && widestShakeUnits <= shakeUnits, "a customer out of patience shakes with anger at the counter first");
    shop.step(KEY_FRAMES);
    const stormedOutFrames = framesUntilGone(shop);
    const stormSounds = playsOf(audio, STORM_OUT_SOUND_FILE), politeSounds = playsOf(audio, WALK_OUT_SOUND_FILE);

    nextCustomer(shop, BREAD, THREE_TRIES);
    shop.tap(Key.S);
    const happy = shownEmote(shop);
    shop.step(framesFor(shakeMs));
    shop.tap(Key.Escape);
    const pausedX = shop.customerX();
    shop.step(PAUSE_FRAMES);
    expect(happy === CustomerMood.Happy && shop.customerX() === pausedX && shownEmote(shop) === CustomerMood.Happy && Math.abs(emoteX(shop) - pausedX - reactions.above.x) < shakeUnits, "a sale leaves the customer smiling, with the bubble over their head, and pausing holds them and their bubble");
    shop.tap(Key.Escape);
    const happyOutFrames = framesUntilGone(shop);
    shop.step();
    expect(happyOutFrames > stormedOutFrames && shownEmote(shop) === undefined, "an angry customer walks out faster than a happy one, and the bubble leaves with them");
    nextCustomer(shop, BREAD, THREE_TRIES);
    shop.tap(Key.R);
    expect(shownEmote(shop) === CustomerMood.Sad && stormSounds === 1 && politeSounds === 0 && playsOf(audio, WALK_OUT_SOUND_FILE) === 1, "a customer turned away is sad, and only a storm-out plays the angry sound");
    shop.world.stop();
}

function shelfSlotY(shop: Shop, item: number, slot: number): number {
    let y = Number.NaN;
    new EntityQuery(shop.world, [ShelfItem, LocalPosition]).stream({read: {shelfItem: ShelfItem, position: LocalPosition}}).forEach(({shelfItem, position}) => {
        if (shelfItem.item === item && shelfItem.slot === slot) y = position.y;
    });
    return y;
}

function shownDecor(shop: Shop, upgrade: string): {readonly opacity: number; readonly y: number} | undefined {
    let found: {readonly opacity: number; readonly y: number} | undefined;
    new EntityQuery(shop.world, [ShopUpgradeDecor, Sprite, LocalPosition]).stream({read: {decor: ShopUpgradeDecor, sprite: Sprite, position: LocalPosition}}).forEach(({decor, sprite, position}) => {
        if (decor.upgrade === upgrade) found = {opacity: sprite.opacity, y: position.y};
    });
    return found;
}

function effectCount(shop: Shop): number {
    return new EntityQuery(shop.world, [ShopEffect], [SpriteAnimator]).entityCountIncludingDisabled();
}

async function checkMoneyAndStockEffects(): Promise<void> {
    const store = new MemorySaveDataStore(), audio = new MemoryHostCommandPlayer(), shop = await openShop(store, ShopMenuAction.NewShop, audio);
    const config = shop.world.resources.get(ShopConfig), {goldCounter, effects, salePopup} = config, listPrice = config.items[BREAD].price, {startingGold, deedGold} = difficultyNamed(config, NORMAL_NAME);
    const goldText = () => component(shop, shop.shopUi().gold, UiText), restingForeground = goldText().foreground;
    nextCustomer(shop, BREAD, THREE_TRIES).offer = HIGHEST_PRICE_GOLD;
    const shownBefore = goldText().text;
    pressKey(shop.world, Key.S);
    shop.step();
    const goldAfterSale = startingGold + HIGHEST_PRICE_GOLD;
    expect(shop.state().gold === goldAfterSale && goldText().text === shownBefore && goldText().foreground === goldCounter.gainForeground, "a sale adds its gold at once, while the HUD flashes and starts counting from the old amount");
    releaseKey(shop.world, Key.S);
    shop.step(framesFor(goldCounter.countMs * HALF));
    const midway = Number(goldText().text.replace(/\D/g, ""));
    shop.tap(Key.Escape);
    const heldText = goldText().text;
    shop.step(framesFor(goldCounter.countMs));
    expect(midway > startingGold && midway < goldAfterSale && goldText().text === heldText, "the count climbs in between, and stands still while paused");
    shop.tap(Key.Escape);
    shop.step(framesFor(goldCounter.flashMs));
    expect(goldText().text === `Gold ${goldAfterSale}g` && goldText().foreground === restingForeground && hudShows(shop, NORMAL_NAME, FIRST_DAY, goldAfterSale, deedGold), "it ends on the exact amount in the usual colour, with the deed bar to match");

    expect(HIGHEST_PRICE_GOLD >= listPrice * salePopup.greatPriceFactor && playsOf(audio, GREAT_SALE_SOUND_FILE) === 1 && playsOf(audio, SALE_SOUND_FILE) === 0, "a price well over the list price plays the great sale sound");
    nextCustomer(shop, BREAD, THREE_TRIES).offer = HIGHEST_PRICE_GOLD;
    shop.tap(Key.S);
    const flying = effectCount(shop);
    expect(salePopups(shop)[0].text === `Great sale! +${HIGHEST_PRICE_GOLD}g` && flying === effects.coins.count + 1, "it says so over the counter, with coins flying to the purse and the item to the buyer");
    shop.step(framesFor(effects.coins.flyMs + effects.coins.count * effects.coins.gapMs));
    expect(effectCount(shop) === 0, "the coins and the item are gone when they arrive");
    nextCustomer(shop, BREAD, THREE_TRIES);
    shop.tap(Key.S);
    expect(salePopups(shop)[0].text === `+${LOW_OFFER_GOLD}g` && effectCount(shop) === 1 && playsOf(audio, SALE_SOUND_FILE) === 1, "an ordinary sale has its own sound, no coins and the plain popup");

    const slot = shop.state().stock[BREAD], restingY = shelfSlotY(shop, BREAD, slot);
    shop.tap(Key.Down);
    shop.tap(Key.Down);
    shop.tap(Key.B);
    const droppingY = shelfSlotY(shop, BREAD, slot);
    shop.step(framesFor(effects.restockDropMs));
    expect(droppingY < restingY && shelfSlotY(shop, BREAD, slot) === restingY, "a restocked item drops onto its place on the shelf");

    refuseUntil(shop, ShopPhase.DayOver);
    shop.state().gold = upgradeOf(config, TEA_KETTLE).cost;
    shop.step(KEY_FRAMES);
    shop.click(upgradeRow(shop, TEA_KETTLE));
    const inEvening = shownDecor(shop, TEA_KETTLE)!;
    shop.click(daySummaryIn(shop).button);
    shop.step(framesFor(config.repeatGuardMs));
    shop.click(daySummaryIn(shop).button);
    const entering = shownDecor(shop, TEA_KETTLE)!;
    shop.step(framesFor(effects.decorDropMs));
    const settled = shownDecor(shop, TEA_KETTLE)!;
    expect(inEvening.opacity !== SHOWN && entering.opacity === SHOWN && entering.y < inEvening.y && settled.y === inEvening.y, "an upgrade bought in the evening drops into the room when the next day opens");
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();

    const continued = await openShop(store, ShopMenuAction.Continue);
    expect(effectCount(continued) === 0 && shownDecor(continued, TEA_KETTLE)!.opacity === SHOWN && shownDecor(continued, TEA_KETTLE)!.y === settled.y, "a continued shop shows its upgrades and stock in place, without replaying effects");
    continued.state().gold = deedGold * TWO_STEPS;
    while (continued.state().customersServed < customersPerDayOf(config, peopleOf(continued), continued.state()) - 1) {
        continued.waitFor(ShopPhase.Haggling);
        continued.tap(Key.R);
        continued.waitFor(ShopPhase.Arriving);
    }
    continued.waitFor(ShopPhase.Haggling);
    continued.tap(Key.R);
    continued.waitFor(ShopPhase.Won);
    expect(effectCount(continued) === effects.confetti.count && component(continued, continued.shopUi().deed, UiText).text === "Deed owned!", "winning throws confetti over the shop");
    continued.click(daySummaryIn(continued).backButton);
    expect(await continued.enterScene(TITLE_SCENE_FILE) && effectCount(continued) === 0, "going back to the title clears the confetti");
    continued.world.stop();
}

function veteranStore(): MemorySaveDataStore {
    return new MemorySaveDataStore([
        [SHOP_RECORDS_DOCUMENT.key, saveDocumentText(SHOP_RECORDS_DOCUMENT.version, {[NORMAL_NAME]: [{days: RECORD_DAYS, goldLeft: NO_GOLD}]})],
        [COACHING_DOCUMENT.key, saveDocumentText(COACHING_DOCUMENT.version, {on: true, seen: FIRST_SHOP_TIPS})],
    ]);
}

async function checkSummaries(): Promise<void> {
    const store = veteranStore(), shop = await openShop(store, ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), tips = config.eveningTips;
    const normal = difficultyNamed(config, NORMAL_NAME), {startingGold, deedGold} = normal, tomorrowsRent = rentDueOn(normal, SECOND_DAY);
    nextCustomer(shop, BREAD, TWO_TRIES);
    ask(shop, FAIR_ASK_GOLD);
    nextCustomer(shop, BREAD, ONE_TRY);
    ask(shop, OUTRAGEOUS_ASK_GOLD);
    emptyShelf(shop, POTION);
    nextCustomer(shop, POTION, TWO_TRIES);
    refuseUntil(shop, ShopPhase.DayOver);
    const gold = startingGold + FAIR_ASK_GOLD - rentDueOn(normal, FIRST_DAY), today = shop.state().today, evening = shop.screen.text();
    const missed = today.missed.reduce((total, count) => total + count, 0), item = config.items[today.missed.indexOf(Math.max(...today.missed))].name;
    expect(evening.includes(`Best sale: Bread ${FAIR_ASK_GOLD}g`) && evening.includes(`Tomorrow's rent: ${tomorrowsRent}g`) && evening.includes(`Deed: ${gold}/${deedGold}g`),
        "the evening shows the day's best sale, tomorrow's rent and the deed progress");
    expect(today.asks === TWO_STEPS && today.stormedOut === 1 && today.missed[POTION] > 0 && evening.includes(formatHudText(tips.stormedOut, {count: 1, fewer: 1})), "the evening tip warns that a customer who stormed out keeps another away tomorrow");
    const tipAfter = (change: () => void) => {
        change();
        shop.step(KEY_FRAMES);
        return component(shop, daySummaryIn(shop).tip, UiText).text;
    };
    const missedTip = tipAfter(() => today.stormedOut = 0), sentAway = today.sentAway;
    const neverAskedTip = tipAfter(() => Object.assign(today, {missed: [], asks: 0}));
    const sentAwayTip = tipAfter(() => today.asks = 1);
    const wellRunTip = tipAfter(() => today.sentAway = 0);
    const poorTip = tipAfter(() => shop.state().gold = 0);
    expect(missedTip === formatHudText(tips.missedSales, {count: missed, item}) && neverAskedTip === tips.neverAsked && sentAwayTip === formatHudText(tips.sentAway, {count: sentAway}) && wellRunTip === tips.wellRun,
        "otherwise it counts the sales missed to empty shelves and names the item, or speaks of never asking for more, of buyers sent away, or praises the day");
    expect(poorTip === formatHudText(tips.rentAhead, {gold: 0, rent: tomorrowsRent}), "a purse below tomorrow's rent comes first");
    const orderedGoods = everyVisitor(config, peopleOf(shop)).flatMap(({regular, items}) => everyLot(config, regular === NO_REGULAR ? config.items.map((_, index) => index) : items, orderLimitsOf(peopleOf(shop)))).map(goods => goodsTally(config, goods));
    const longestGoods = orderedGoods.reduce((longer, goods) => goods.length > longer.length ? goods : longer), tipUnits = component(shop, daySummaryIn(shop).tip, UiRect).width;
    const longest = Object.entries(tips).map(([name, tip]) => formatHudText(tip, name === "orderDue" ? {goods: longestGoods, gold: OUTRAGEOUS_ASK_GOLD, ready: 0, count: peopleOf(shop).order.units.most} : {count: OUTRAGEOUS_ASK_GOLD, item: SPELLBOOK_NAME, day: OUTRAGEOUS_ASK_GOLD, rise: OUTRAGEOUS_ASK_GOLD, gold: OUTRAGEOUS_ASK_GOLD, rent: OUTRAGEOUS_ASK_GOLD})).filter(tip => tip.length > tipUnits);
    expect(longest.length === 0, `every evening tip fits its line (${longest.join("; ")})`);
    checkFullestEvening(shop, config);
    shop.state().gold = gold;
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();

    const continued = await openShop(store, ShopMenuAction.Continue), saved = storedData(store, SHOP_DOCUMENT.key) as SavedShop;
    expect(continued.state().phase === ShopPhase.DayOver && saved.today.bestGold === FAIR_ASK_GOLD && continued.state().today.stormedOut === 1 && continued.screen.text().includes(`Best sale: Bread ${FAIR_ASK_GOLD}g`) && continued.screen.text().includes(formatHudText(tips.stormedOut, {count: 1, fewer: 1})),
        "a continued evening shows the same best sale and tip");
    openNextShop(continued);
    expect(continued.state().today.asks === 0 && continued.state().today.bestGold === NO_GOLD && continued.state().run.itemsSold === 1, "the next day starts its notes afresh and keeps the run's totals");
    nextCustomer(continued, BREAD, TWO_TRIES);
    continued.tap(Key.S);
    continued.state().gold = NO_GOLD;
    refuseUntil(continued, ShopPhase.Bankrupt);
    const bankrupt = continued.screen.text();
    expect(bankrupt.includes("You kept the shop open for 2 days.") && bankrupt.includes(`Items sold: 2   Best sale: Bread ${FAIR_ASK_GOLD}g`), "a bankruptcy adds up the days, the items sold and the best sale of the run");
    continued.tap(Key.Enter);
    expect(continued.state().run.itemsSold === 0 && continued.state().run.bestGold === NO_GOLD, "a new shop starts its totals at zero");
    continued.state().gold = deedGold * TWO_STEPS;
    nextCustomer(continued, BREAD, TWO_TRIES);
    continued.tap(Key.S);
    refuseUntil(continued, ShopPhase.Won);
    expect(continued.screen.text().includes(`Items sold: 1   Best sale: Bread ${LOW_OFFER_GOLD}g`), "the win summary adds them up too");
    continued.world.stop();
}

async function shopInTheMorning(store = veteranStore(), prepare: (state: ShopState) => void = () => undefined, audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const shop = await openShop(store, ShopMenuAction.NewShop, audio);
    refuseUntil(shop, ShopPhase.DayOver);
    prepare(shop.state());
    openNextMarket(shop);
    if (shop.state().phase !== ShopPhase.Morning) throw new Error("the next day did not start with the market");
    return shop;
}

function rolledMarkets(config: ShopConfig): number[][] {
    const random = new Random(SEED);
    return Array.from({length: ROLLED_DAYS}, () => rolledMarketOf(config, random));
}

async function checkMarket(): Promise<void> {
    const shop = await shopInTheMorning(veteranStore(), state => state.gold = PLENTY_OF_GOLD), config = shop.world.resources.get(ShopConfig), state = shop.state(), markets = rolledMarkets(config);
    const varied = config.items.every((item, index) => [markets.some(gold => gold[index] < item.cost), markets.some(gold => gold[index] > item.cost), markets.some(gold => gold[index] === item.cost)].every(Boolean));
    expect(varied, "over many mornings every item is sometimes cheaper, sometimes dearer and sometimes at its usual price");
    const events = config.dailyEvents.map((_, event) => event), alwaysDearer = markets.every(marketGold => [NO_EVENT, ...events].every(event => config.items.every((_, item) => deliveryCostOf(config, stateWith(state, {marketGold, event}), item) > marketGold[item])));
    expect(alwaysDearer, "a delivery during the day always costs more than the same morning's market, whatever the day");

    const cheap = Math.max(1, config.items[POTION].cost - 1), dear = config.items[BREAD].cost + 1;
    state.marketGold = state.marketGold.map((gold, item) => item === POTION ? cheap : item === BREAD ? dear : gold);
    emptyShelf(shop, POTION);
    shop.step(KEY_FRAMES);
    const morning = shop.screen.text(), rowOf = (name: string) => morning.split(LINE_BREAK).find(line => line.includes(`g  ${name}  `)) ?? "", goldBefore = state.gold;
    expect(rowOf("Potion").includes("cheap!") && rowOf("Potion").includes(`${cheap}g`) && rowOf("Bread").includes("dear") && rowOf("Bread").includes(`${dear}g`) && morning.includes(`Rent tonight: ${rentDueOn(difficultyNamed(config, NORMAL_NAME), SECOND_DAY)}g`),
        "the market lists each item's price of the day, says which are cheap or dear, and names tonight's rent");
    while (!focusedLabel(shop).includes(" Potion ")) shop.tap(Key.Up);
    shop.tap(Key.Enter);
    expect(state.stock[POTION] === 1 && state.gold === goldBefore - cheap && state.phase === ShopPhase.Morning && state.ledger.at(-1) === `Bought: Potion for ${cheap}g.`, "Enter on an item buys one at the market price and the market stays open");
    state.stock = config.items.map(() => shelfCapacityOf(config, state));
    shop.step(framesFor(config.repeatGuardMs));
    const goldWhenFull = state.gold;
    shop.tap(Key.Enter);
    expect(state.gold === goldWhenFull && state.notice.includes("shelf is full"), "a full shelf takes no more");
    shop.click(daySummaryIn(shop).button);
    expect(state.phase !== ShopPhase.Morning && shop.waitFor(ShopPhase.Haggling) && state.message.startsWith(`Day ${SECOND_DAY}`), "Open the shop lets the customers in");
    shop.world.stop();
}

async function checkDeliveries(): Promise<void> {
    const store = veteranStore(), shop = await openShop(store, ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), {startingGold} = difficultyNamed(config, NORMAL_NAME);
    emptyShelf(shop, POTION);
    shop.tap(Key.Down);
    nextCustomer(shop, POTION, TWO_TRIES);
    const cost = deliveryCostOf(config, shop.state(), POTION), extra = cost - marketCostOf(config, shop.state(), POTION), waiting = shop.screen.text();
    expect(waiting.includes(`Potion  0/${config.shelfCapacity}  buy ${cost}g`) && waiting.includes("No Potion on the shelf!"), "with an empty shelf the Stock list names the delivery price, and the dialogue says what is missing");
    shop.state().gold = cost - 1;
    shop.tap(Key.B);
    expect(shop.state().stock[POTION] === EMPTY_SHELF && shop.state().message === `Not enough gold for Potion (${cost}g).`, "a purse below the delivery price buys nothing");
    shop.state().gold = startingGold;
    shop.tap(Key.B);
    expect(shop.state().gold === startingGold - cost && shop.state().stock[POTION] === 1 && shop.state().today.deliveryGold === extra, "a delivery pays its price and the day counts what it cost over the market");
    shop.tap(Key.S);
    shop.state().stock = config.items.map(() => config.shelfCapacity);
    refuseUntil(shop, ShopPhase.DayOver);
    shop.state().gold = startingGold;
    shop.step(KEY_FRAMES);
    expect(shop.screen.text().includes(formatHudText(config.eveningTips.rushed, {gold: extra})), "the evening tip adds up what deliveries cost extra");
    const lotsOfBreadWith = (stockedItem: number) => rolledVisits(config, peopleOf(shop), shop.state(), {day: LATE_DAY, demandItem: UNKNOWN_INDEX, stock: config.items.map((_, item) => item === stockedItem ? config.shelfCapacity : EMPTY_SHELF)})
        .filter(visit => visit.form === VisitForm.Lot && wants(visit, BREAD)).length;
    expect(lotsOfBreadWith(BREAD) > lotsOfBreadWith(POTION), "people who buy a lot at once rather buy what the shop has plenty of");
    shop.world.stop();
}

async function checkRumours(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), random = new Random(SEED);
    const evening = stateWith(shop.state(), {day: config.rumours.fromDay, tomorrow: rolledNewsFor(config, people, shop.state(), config.rumours.fromDay + 1, random)});
    const told = Array.from({length: ROLLED_DAYS}, () => {
        const state = stateWith(evening, {rumourRegular: NO_REGULAR});
        spreadRumour(config, people, state, random);
        return state;
    });
    const trueShare = told.filter(({rumour, tomorrow}) => rumour.event === tomorrow.event && rumour.demandItem === tomorrow.demandItem).length / ROLLED_DAYS;
    expect(trueShare > HALF && trueShare < 1 && told.every(state => rumourLineOf(config, people, state) !== ""), `the evening rumour is right most of the time, and not always (${percentOf(trueShare)}%)`);
    refuseUntil(shop, ShopPhase.DayOver);
    const state = shop.state(), friend = people.regulars[FIRST_REGULAR].name, {event, demandItem} = state.tomorrow;
    Object.assign(state, {rumour: {event, demandItem}, rumourRegular: FIRST_REGULAR});
    shop.step(KEY_FRAMES);
    const eveningNames = shop.screen.text().includes(`${friend}: `);
    openNextMarket(shop);
    const marketNames = shop.screen.text().includes(`${friend}: `);
    shop.tap(Key.Enter);
    expect(eveningNames && marketNames && state.event === event && state.message.includes(config.rumours.cameTrue), "news from a friend shows in the evening and at the market, and the open shop says that it was true");
    shop.world.stop();
}

async function checkGossip(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), {mostCustomers} = config.gossip;
    nextCustomer(shop, BREAD, ONE_TRY);
    ask(shop, OUTRAGEOUS_ASK_GOLD);
    refuseUntil(shop, ShopPhase.DayOver);
    openNextMarket(shop);
    const state = shop.state(), without = customersPerDayOf(config, peopleOf(shop), stateWith(state, {gossipCustomers: 0}));
    expect(state.gossipCustomers === 1 && customersPerDayOf(config, peopleOf(shop), state) === without - 1, "someone who storms out keeps a customer away the next day");
    expect(customersLostToGossip(config, stateWith(state, {today: {...state.today, stormedOut: UNKNOWN_INDEX}})) === mostCustomers, `however many storm out, no more than ${mostCustomers} stay away`);
    shop.world.stop();
}

async function checkLateRent(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), {rent, deedGold} = difficultyNamed(config, NORMAL_NAME);
    const {lateFromDay, lateWarningDays, lateRisePerDayGold, risePerDayGold} = rent, rise = lateRisePerDayGold + risePerDayGold;
    const early = config.difficulties.every(difficulty => rentDueOn(difficulty, difficulty.rent.lateFromDay - 1) === rentOn(difficulty, difficulty.rent.lateFromDay - 1));
    const late = config.difficulties.every(difficulty => [1, 2, 3].every(days => {
        const day = difficulty.rent.lateFromDay - 1 + days;
        return rentDueOn(difficulty, day) === rentOn(difficulty, day) + days * difficulty.rent.lateRisePerDayGold;
    }));
    expect(early && late && lateRisePerDayGold > risePerDayGold, "up to the late day the rent rises as before, and from it by the late rise as well, every day");
    const eveningTipOn = (day: number) => {
        shop.state().day = day;
        shop.state().gold = deedGold - 1;
        shop.step(KEY_FRAMES);
        return shop.screen.text();
    };
    refuseUntil(shop, ShopPhase.DayOver);
    const warning = formatHudText(config.eveningTips.rentWillClimb, {day: lateFromDay, rise}), climbing = formatHudText(config.eveningTips.rentClimbs, {rise});
    expect(!eveningTipOn(lateFromDay - lateWarningDays - 1).includes(warning) && eveningTipOn(lateFromDay - lateWarningDays).includes(warning), `the evening of day ${lateFromDay - lateWarningDays} is the first to warn of the steeper rent`);
    const lastEvening = eveningTipOn(lateFromDay - 1);
    expect(lastEvening.includes(warning) && lastEvening.includes(`Tomorrow's rent: ${rentDueOn(difficultyNamed(config, NORMAL_NAME), lateFromDay)}g`), "the last warning comes with the first steep rent as tomorrow's");
    expect(eveningTipOn(lateFromDay).includes(climbing), "from then on the evening says how fast the rent goes up");
    checkFullestEvening(shop, config);
    shop.world.stop();
}

interface PhoneEvening {
    readonly world: DebugWorld;
    readonly screen: ScreenUnits;
    step(frames?: number): Promise<void>;
}

interface TouchTarget {
    readonly label: string;
    readonly rect: UiRect;
}

function touchTargets(shop: Shop): TouchTarget[] {
    const targets: TouchTarget[] = [];
    new EntityQuery(shop.world, [ShopTouchButton, UiRect, UiText]).stream({read: {rect: UiRect, text: UiText}}).forEach(({rect, text}) => {
        targets.push({label: text.text.trim(), rect: {...rect} as UiRect});
    });
    return targets;
}

function overCoveredEdges(shop: Shop, {x, y, width, height}: UiRect): boolean {
    const {left, top, right, bottom} = coveredScreenEdgesOf(shop.world);
    return x < SIZE.columns * left - ROUNDING_ROWS || y < SCREEN_ROWS * top - ROUNDING_ROWS
        || x + width > SIZE.columns * (WHOLE_SCREEN - right) + ROUNDING_ROWS || y + height > SCREEN_ROWS * (WHOLE_SCREEN - bottom) + ROUNDING_ROWS;
}

function panelsOverCoveredEdges(shop: Shop): string[] {
    const tree = shop.world.resources.get(UiTreeIndex), panels = tree.roots.map(root => tree.entities[root]);
    return panels.filter(panel => shop.world.entityManager.isEnabled(panel) && overCoveredEdges(shop, component(shop, panel, UiRect))).map(panel => String(shop.world.entityManager.nameOf(panel)));
}

function expectTouchable(shop: Shop, place: string): void {
    const targets = touchTargets(shop), overEdges = panelsOverCoveredEdges(shop);
    const small = targets.filter(({rect}) => rect.height < SMALLEST_TOUCH_ROWS);
    const outside = targets.filter(({rect}) => overCoveredEdges(shop, rect));
    const covered = targets.filter((target, index) => targets.some((other, otherIndex) => index !== otherIndex && overlaps(target.rect, other.rect)));
    const wrong = [...new Set([...small, ...outside, ...covered])].map(({label}) => label);
    expect(targets.length > 0 && wrong.length === 0, `by touch every button of ${place} is at least ${SMALLEST_TOUCH_ROWS} rows high, on the 80x24 screen and clear of the others (${wrong.join(", ")})`);
    expect(overEdges.length === 0, `by touch every panel of ${place} is inside the part of the screen that nothing covers (${overEdges.join(", ")})`);
}

async function checkTouchLayout(): Promise<void> {
    for (const covered of [NO_COVERED_SCREEN_EDGES, PHONE_COVERED_EDGES]) await checkTouchLayoutBeside(covered);
}

async function checkTouchLayoutBeside(covered: CoveredScreenEdges): Promise<void> {
    const shop = await openGame(veteranStore());
    shop.coverEdges(covered);
    const quit = shop.menuButton(ShopMenuAction.Quit), restingRows = component(shop, quit, UiRect).height;
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    shop.step(SETTLE_FRAMES);
    expectTouchable(shop, "the title");
    for (const [action, place] of [[ShopMenuAction.HowToPlay, "How to play"], [ShopMenuAction.Goals, "Goals"], [ShopMenuAction.Settings, "Settings"]] as const) {
        shop.touch(shop.menuButton(action));
        shop.step(SETTLE_FRAMES);
        expectTouchable(shop, place);
        shop.touch(shop.menuButton(ShopMenuAction.ClosePage));
        shop.step(SETTLE_FRAMES);
    }
    shop.tap(Key.Down);
    shop.step(SETTLE_FRAMES);
    expect(component(shop, quit, UiRect).height === restingRows, "a key press gives the title its usual button size back");

    shop.touch(shop.menuButton(ShopMenuAction.NewShop));
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.waitFor(ShopPhase.Haggling), "a touch that brings the bigger buttons still presses the button under it");
    const config = shop.world.resources.get(ShopConfig), ui = shop.shopUi();
    shop.step(SETTLE_FRAMES);
    expectTouchable(shop, "the shop");
    expect(component(shop, ui.today, ShopTouchPlace).applied && component(shop, ui.today, UiOffset).anchorY === 0, "on a short screen the day's news moves clear of the tall Stock list");
    shop.touch(ui.pauseButton);
    shop.step(SETTLE_FRAMES);
    expect(shop.paused(), "a touch on Pause pauses the shop");
    shop.touch(shop.menuButton(ShopMenuAction.Resume));
    shop.touch(ui.refuseButton);
    refuseUntil(shop, ShopPhase.DayOver);
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    shop.state().upgrades = [SHOP_SIGN];
    shop.step(SETTLE_FRAMES);
    expect(availableUpgradesOf(config, shop.state()).length === MOST_UPGRADES_OFFERED, `the Shop sign brings the evening to ${MOST_UPGRADES_OFFERED} upgrades`);
    expectTouchable(shop, "the fullest evening");
    expect(shop.screen.text().includes(config.hints.upgrades.touch) && !shop.world.entityManager.isEnabled(ui.statusBar), "by touch the evening says to tap an upgrade and covers the HUD");
    shop.world.stop();
}

async function openEveningOn(phone: PhoneScreen, covered: CoveredScreenEdges): Promise<PhoneEvening> {
    const {files, inflate} = nodePlatform(), world = new App({platform: new MemoryPlatform({fileSource: files, inflate})}).createDebugWorld(), presenter = new PhonePixelPresenter(phone, covered);
    world.resources.insert(await SaveData.open(new MemorySaveDataStore()));
    world.resources.insert(new Random(SEED));
    await startPixelsDemo(world, presenter, SHOPKEEPER_PROJECT);
    const step = async (frames: number = ONE_FRAME) => {
        for (let frame = 0; frame < frames; frame++) {
            await pendingWorkSettled();
            world.step(FRAME_MS);
            presenter.frames.length = 0;
        }
    };
    await step(SETTLE_FRAMES);
    pressKey(world, Key.Enter);
    await step(KEY_FRAMES);
    releaseKey(world, Key.Enter);
    for (let frame = 0; frame < MAX_SCENE_FRAMES && world.resources.tryGet(ShopState) === undefined; frame++) await step();
    world.resources.get(ShopState).phase = ShopPhase.DayOver;
    await step(PAUSE_FRAMES);
    const pixelsPerColumn = pixelsPerScreenUnitXOf(world.resources.get(PixelRenderSettings), phone);
    return {world, step, screen: {columns: phone.widthPx / pixelsPerColumn, rows: phone.heightPx / (pixelsPerColumn * SCREEN_UNIT_HEIGHT_PER_WIDTH)}};
}

async function useInput(evening: PhoneEvening, byTouch: boolean): Promise<void> {
    const {world, step} = evening;
    if (byTouch) pressPointer(world, SCREEN_CORNER, PointerKind.Touch);
    else pressKey(world, Key.Down);
    await step(KEY_FRAMES);
    if (byTouch) releasePointer(world, SCREEN_CORNER, PointerKind.Touch);
    else releaseKey(world, Key.Down);
    await step(KEY_FRAMES + FRAMES_TO_FIT);
}

function summaryPanelOf({world}: PhoneEvening): {readonly layout: UiLayout; readonly modal: UiModal; readonly heights: readonly number[]} {
    const {entity, summary} = new EntityQuery(world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}, {includeEntity: true}), entities = world.entityManager;
    return {layout: entities.getComponent<UiLayout>(summary.panel, UiLayout)!, modal: entities.getComponent<UiModal>(entity, UiModal)!, heights: buttonsIn(world, SUMMARY_PANEL).map(({area}) => area.height)};
}

function boardsOutsidePanel({world}: PhoneEvening): readonly string[] {
    const frame = panelArea(world, SUMMARY_PANEL), outside: string[] = [];
    new EntityQuery(world, [ShopBoard, UiRect, Parent]).stream({read: {board: ShopBoard, rect: UiRect, parent: Parent}}).forEach(({board, rect, parent}) => {
        if (world.entityManager.nameOf(parent.entity) !== SUMMARY_PANEL) return;
        const above = frame.y - rect.y, below = rect.y + rect.height - frame.y - frame.height;
        if (Math.max(above, below) > SHOWN_ROUNDING_ROWS || (board.side === BoardSide.Top && above < -SHOWN_ROUNDING_ROWS) || (board.side === BoardSide.Bottom && below < -SHOWN_ROUNDING_ROWS)) outside.push(board.side);
    });
    return outside;
}

async function expectEveningUncovered(evening: PhoneEvening, label: string): Promise<void> {
    const {world, step, screen} = evening, free = uncoveredArea(world, screen), area = panelArea(world, SUMMARY_PANEL), problems = problemsBesideCoveredEdges(world, SUMMARY_PANEL, screen), boards = boardsOutsidePanel(evening);
    expect(problems === "" && boards.length === 0, `${label}: the evening and its frame stay clear of the covered edges (${area.height.toFixed(2)} of ${free.height.toFixed(2)} free rows; ${[problems, ...boards].join(" ")})`);
    const {gap} = summaryPanelOf(evening).layout;
    await step(PAUSE_FRAMES);
    expect(summaryPanelOf(evening).layout.gap === gap && panelArea(world, SUMMARY_PANEL).height === area.height, `${label}: it holds still (gap ${gap.toFixed(2)})`);
}

async function checkEveningOnPhones(): Promise<void> {
    for (const phone of PHONE_SCREENS) {
        const beside = await openEveningOn(phone, phone.covered), uncovered = await openEveningOn(phone, NO_COVERED_SCREEN_EDGES), {screen} = beside;
        for (const byTouch of [true, false]) {
            const label = `${phone.label}, ${byTouch ? "by touch" : "with keys"}`;
            for (const evening of [beside, uncovered]) await useInput(evening, byTouch);
            const {layout, modal} = summaryPanelOf(beside), fits = panelArea(uncovered.world, SUMMARY_PANEL).height <= uncoveredArea(beside.world, screen).height;
            expect(fits && layout.gap === modal.gap && layout.paddingTop === modal.paddingY, `${label}: an ordinary evening keeps its gap (${layout.gap})`);
            await expectEveningUncovered(beside, `${label}, an ordinary evening`);
            const before = [beside, uncovered].map(({world}) => ({world, upgrades: world.resources.get(ShopState).upgrades, fair: world.resources.get(ShopState).fair}));
            for (const {world, fair} of before) {
                const state = world.resources.get(ShopState), {owned, largestLot} = fullestEveningOf(world.resources.get(ShopConfig), peopleOf({world}), state);
                Object.assign(state, {upgrades: owned, fair: {...fair, lot: largestLot}});
            }
            for (const {step} of [beside, uncovered]) await step(KEY_FRAMES + FRAMES_TO_FIT);
            await expectEveningUncovered(beside, `${label}, the fullest evening`);
            const heights = summaryPanelOf(beside).heights, roomyHeights = summaryPanelOf(uncovered).heights, {layout: roomyLayout, modal: roomyModal} = summaryPanelOf(uncovered);
            expect(heights.length > MOST_UPGRADES_OFFERED && heights.length === roomyHeights.length && heights.every((height, index) => Math.abs(height - roomyHeights[index]) < SHOWN_ROUNDING_ROWS), `${label}: the ${heights.length} buttons keep their height`);
            expect(roomyLayout.gap === roomyModal.gap && roomyLayout.paddingTop === roomyModal.paddingY, `${label}: with nothing covered the fullest evening keeps its gap (${roomyLayout.gap})`);
            if (byTouch) {
                const wrong = await wrongButtonsUnderFinger(beside.world, SUMMARY_PANEL, () => beside.step());
                expect(wrong.length === 0, `${label}: a finger presses the button it is on (${wrong.join("; ")})`);
            }
            for (const {world, upgrades, fair} of before) Object.assign(world.resources.get(ShopState), {upgrades, fair});
        }
        for (const {world} of [beside, uncovered]) world.stop();
    }
}

async function checkStockPanelBesideCoveredEdges(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), panel = shop.world.entityManager.getComponent<Parent>(shop.shopUi().inventory, Parent)?.entity ?? NULL_ENTITY;
    shop.waitFor(ShopPhase.Haggling);
    const panelRows = () => component(shop, panel, UiRect).height, keysRows = panelRows();
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    shop.step(SETTLE_FRAMES);
    const touchRows = panelRows(), rowHeight = stockRows(shop).rowHeight;
    shop.coverEdges(PHONE_COVERED_EDGES);
    expect(touchRows > keysRows && Math.abs(touchRows - 1 - panelRows()) < ROUNDING_ROWS && stockRows(shop).rowHeight <= rowHeight, "a covered bottom row makes the tall Stock panel one row shorter");
    shop.coverEdges(SHORT_SCREEN_COVERED_EDGES);
    expect(panelRows() < keysRows && panelsOverCoveredEdges(shop).length === 0 && !touchTargets(shop).some(({rect}) => overCoveredEdges(shop, rect)), "on a much shorter screen it still ends above the covered rows, with its Buy button");
    shop.tap(Key.Down);
    shop.step(SETTLE_FRAMES);
    expect(panelRows() === keysRows, "a key press gives it its usual height back");
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    shop.coverEdges(NO_COVERED_SCREEN_EDGES);
    expect(panelRows() === touchRows && stockRows(shop).rowHeight === rowHeight, "nothing covered gives the touch layout its whole height back");
    shop.world.stop();
}

function stockRows(shop: Shop): {readonly rowHeight: number; readonly drawnHeights: readonly number[]} {
    let stock: Entity = NULL_ENTITY, rowHeight = 0;
    new EntityQuery(shop.world, [ShopList, UiList]).stream({read: {shopList: ShopList, list: UiList}}, {includeEntity: true}).forEach(({entity, shopList, list}) => {
        if (shopList.kind === ShopListKind.Stock) [stock, rowHeight] = [entity, list.rowHeight];
    });
    const drawnHeights: number[] = [];
    new EntityQuery(shop.world, [UiListRow, UiRect]).stream({read: {row: UiListRow, rect: UiRect}}).forEach(({row, rect}) => {
        if (row.list === stock) drawnHeights.push(rect.height);
    });
    return {rowHeight, drawnHeights};
}

async function checkKeyReleasedAsShopOpens(): Promise<void> {
    const shop = await openGame(veteranStore()), {world} = shop, scenes = world.resources.get(SceneLoader);
    shop.step(SETTLE_FRAMES);
    shop.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
    pressKey(world, Key.Down);
    shop.step();
    scenes.loadPrepared(await scenes.prepare(SHOP_SCENE_FILE));
    world.renderFrame(FRAME_MS);
    shop.step();
    const tallRow = stockRows(shop).rowHeight;
    releaseKey(world, Key.Down);
    shop.step(SETTLE_FRAMES);
    const {rowHeight, drawnHeights} = stockRows(shop);
    expect(tallRow > rowHeight && drawnHeights.length > 0 && drawnHeights.every(height => height === rowHeight),
        `a key let go as the shop opens after a touch gives every Stock row its usual height back (tall ${tallRow}, usual ${rowHeight}, drawn ${drawnHeights.join(", ")})`);
    world.stop();
}

async function checkEveningStrip(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), ui = shop.shopUi(), shown = (entity: Entity) => shop.world.entityManager.isEnabled(entity);
    const openShown = shown(ui.messageBar) && shown(ui.pauseButton);
    refuseUntil(shop, ShopPhase.DayOver);
    shop.step(SETTLE_FRAMES);
    const summary = new EntityQuery(shop.world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}).summary;
    expect(openShown && !shown(ui.messageBar) && !shown(ui.pauseButton) && shown(ui.statusBar) && !shop.screen.text().includes(shop.state().message),
        "the evening hides the message strip and the Pause button behind it, and keeps the HUD");
    shop.tap(Key.Escape);
    expect(shop.world.resources.get(UiFocus).focused === summary.backButton && shop.state().phase === ShopPhase.DayOver, "Esc in the evening moves to Back to title");
    shop.tap(Key.Enter);
    expect(await shop.enterScene(TITLE_SCENE_FILE), "Enter then goes back to the title");
    shop.world.stop();
}

async function checkGivingUpShop(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), day = GIVEN_UP_DAY;
    refuseUntil(shop, ShopPhase.DayOver);
    shop.state().day = day - 1;
    openNextShop(shop);
    shop.waitFor(ShopPhase.Haggling);
    shop.tap(Key.Escape);
    moveTo(shop, ShopMenuAction.BackToTitle);
    shop.tap(Key.Enter);
    await shop.enterScene(TITLE_SCENE_FILE);
    const label = () => component(shop, shop.menuButton(ShopMenuAction.NewShop), UiText).text, usualLabel = label();
    moveTo(shop, ShopMenuAction.NewShop);
    shop.tap(Key.Enter);
    const askedLabel = label();
    shop.tap(Key.Enter);
    expect(askedLabel === GIVE_UP_LABEL && !await shop.enterScene(SHOP_SCENE_FILE), "New shop asks before it replaces a saved shop, and a double press does not answer");
    shop.tap(Key.Up);
    expect(label() === usualLabel && shop.focusedMenuAction() === ShopMenuAction.Continue, "moving away takes the question back");
    shop.tap(Key.Down);
    shop.tap(Key.Enter);
    shop.step(framesFor(config.repeatGuardMs));
    shop.tap(Key.Enter);
    expect(await shop.enterScene(SHOP_SCENE_FILE) && shop.state().day === FIRST_DAY, "a second press then opens a new shop");
    shop.world.stop();
}

async function leaveAndContinue(shop: Shop): Promise<boolean> {
    const inSummary = shop.state().phase === ShopPhase.DayOver || shop.state().phase === ShopPhase.Morning;
    if (!inSummary) shop.tap(Key.Escape);
    if (!inSummary && !shop.paused()) return false;
    if (shop.paused()) moveTo(shop, ShopMenuAction.BackToTitle);
    else shop.tap(Key.Escape);
    shop.tap(Key.Enter);
    if (!await shop.enterScene(TITLE_SCENE_FILE) || shop.focusedMenuAction() !== ShopMenuAction.Continue) return false;
    shop.tap(Key.Enter);
    return shop.enterScene(SHOP_SCENE_FILE);
}

function customerText(shop: Shop): string {
    return shop.customer() === undefined ? "" : JSON.stringify(shop.state().customer);
}

function bringVillager(shop: Shop, item: number, patience: number): void {
    if (!shop.waitFor(ShopPhase.Haggling)) throw new Error("no customer came to the counter");
    setVisit(shop, {kind: indexNamed(shop.world.resources.get(ShopConfig).customerKinds, VILLAGER_NAME), goods: [goodsCountOf(item)], offer: LOW_OFFER_GOLD, limit: HIGHEST_PRICE_GOLD, patience});
}

async function storeAtThisMoment(shop: Shop, store: MemorySaveDataStore): Promise<MemorySaveDataStore> {
    await shop.world.resources.get(SaveData).flush();
    return new MemorySaveDataStore([...store.texts]);
}

interface ReturnWay {
    readonly name: string;
    comeBack(shop: Shop, store: MemorySaveDataStore, audio?: MemoryHostCommandPlayer): Promise<Shop>;
}

const BACK_TO_TITLE: ReturnWay = {
    name: "back to the title and Continue",
    comeBack: async shop => {
        if (!await leaveAndContinue(shop)) throw new Error("the shop did not continue from the title");
        return shop;
    },
};

const PAGE_RELOAD: ReturnWay = {
    name: "a page reload and Continue",
    comeBack: async (shop, store, audio) => {
        const kept = await storeAtThisMoment(shop, store);
        shop.world.stop();
        return openShop(kept, ShopMenuAction.Continue, audio);
    },
};

interface CustomerMoment {
    readonly name: string;
    readonly phase: ShopPhase;
    readonly emote: CustomerMood | undefined;
    reach(shop: Shop): void;
}

const CUSTOMER_MOMENTS: readonly CustomerMoment[] = [
    {name: "still walking in", phase: ShopPhase.Arriving, emote: undefined, reach: shop => {
        shop.waitFor(ShopPhase.Arriving);
        shop.step(PAUSE_FRAMES);
    }},
    {name: "at the counter before any ask", phase: ShopPhase.Haggling, emote: undefined, reach: shop => bringVillager(shop, POTION, THREE_TRIES)},
    {name: "after a raised offer", phase: ShopPhase.Haggling, emote: undefined, reach: shop => {
        bringVillager(shop, POTION, triesLeftAfterSteepAsk(shop, TWO_TRIES));
        ask(shop, STEEP_ASK_GOLD);
    }},
    {name: "on the last heart", phase: ShopPhase.Haggling, emote: CustomerMood.LastChance, reach: shop => {
        bringVillager(shop, POTION, triesLeftAfterSteepAsk(shop, ONE_TRY));
        ask(shop, STEEP_ASK_GOLD);
    }},
];

function dayText(shop: Shop): string {
    const {day, gold, stock, customersServed, salesToday, earnedToday, spentToday, rentPaid, today, run, ledger, bestDays, recordRank, regulars, orders, tomorrow} = shop.state();
    return JSON.stringify({day, gold, stock, customersServed, salesToday, earnedToday, spentToday, rentPaid, today, run, ledger, bestDays, recordRank, regulars, orders, tomorrow, goals: reachedGoals(shop)});
}

async function checkCustomerComesBack(way: ReturnWay): Promise<void> {
    for (const moment of CUSTOMER_MOMENTS) {
        const store = veteranStore(), shop = await openShop(store, ShopMenuAction.NewShop);
        moment.reach(shop);
        const phase = shop.state().phase, customer = customerText(shop), day = dayText(shop), audio = new MemoryHostCommandPlayer();
        const back = await way.comeBack(shop, store, audio), config = back.world.resources.get(ShopConfig), standing = back.customerX() === config.counterXUnits;
        expect(phase === moment.phase && back.state().phase === phase && customer !== "" && customerText(back) === customer && dayText(back) === day && standing === (phase === ShopPhase.Haggling),
            `${way.name}: a customer ${moment.name} is the same one, in the same place, and nothing of the day changed (${customer}; ${customerText(back)})`);
        expect(shownEmote(back) === moment.emote, `${way.name}: no reaction repeats for a customer ${moment.name} (${shownEmote(back)})`);
        if (way === PAGE_RELOAD) expect(playsOf(audio, DOOR_BELL_SOUND_FILE) === (phase === ShopPhase.Arriving ? 1 : 0), `the door bell rings only for a customer who walks in: ${moment.name} (${playsOf(audio, DOOR_BELL_SOUND_FILE)})`);
        const again = await way.comeBack(back, store);
        if (way === BACK_TO_TITLE) expect(customerText(again) === customer && dayText(again) === day, `${way.name} a second time changes nothing either: ${moment.name}`);
        if (phase === ShopPhase.Haggling) {
            const served = again.state().customersServed, gold = again.state().gold;
            ask(again, FAIR_ASK_GOLD);
            expect(again.state().gold === gold + FAIR_ASK_GOLD && again.waitFor(ShopPhase.Arriving) && again.state().customersServed === served + 1, `the customer ${moment.name} still buys, and counts once`);
        }
        again.world.stop();
    }
}

async function checkCustomerAfterTitle(): Promise<void> {
    await checkCustomerComesBack(BACK_TO_TITLE);
}

async function checkCustomerAfterReload(): Promise<void> {
    await checkCustomerComesBack(PAGE_RELOAD);
}

interface CustomerAnswer {
    readonly name: string;
    give(shop: Shop): void;
}

const CUSTOMER_ANSWERS: readonly CustomerAnswer[] = [
    {name: "a sale", give: shop => ask(shop, FAIR_ASK_GOLD)},
    {name: "a refusal", give: shop => shop.tap(Key.R)},
    {name: "a storm-out", give: shop => ask(shop, OUTRAGEOUS_ASK_GOLD)},
];

interface ClosingTime {
    readonly name: string;
    readonly last: boolean;
    readonly goldAtClosing?: (difficulty: Difficulty) => number;
    readonly nextPhase: ShopPhase;
}

const CLOSING_TIMES: readonly ClosingTime[] = [
    {name: "with customers left", last: false, nextPhase: ShopPhase.Arriving},
    {name: "as the day's last customer", last: true, nextPhase: ShopPhase.DayOver},
    {name: "as the last customer before the deed", last: true, goldAtClosing: ({deedGold}) => deedGold * TWO_STEPS, nextPhase: ShopPhase.Won},
];

async function shopWithAnswer(store: MemorySaveDataStore, answer: CustomerAnswer, {last, goldAtClosing}: ClosingTime): Promise<Shop> {
    const shop = await openShop(store, ShopMenuAction.NewShop), state = shop.state();
    if (goldAtClosing !== undefined) state.gold = goldAtClosing(difficultyNamed(shop.world.resources.get(ShopConfig), NORMAL_NAME));
    if (last) state.customersServed = customersPerDayOf(shop.world.resources.get(ShopConfig), peopleOf(shop), state) - 1;
    bringVillager(shop, POTION, ONE_TRY);
    answer.give(shop);
    if (state.phase !== ShopPhase.Leaving) throw new Error(`${answer.name} did not send the customer away`);
    return shop;
}

function summaryCount(shop: Shop): number {
    return new EntityQuery(shop.world, [ShopDaySummary]).entityCountIncludingDisabled();
}

async function checkAnsweredCustomer(way: ReturnWay): Promise<void> {
    for (const closing of CLOSING_TIMES) {
        for (const answer of CUSTOMER_ANSWERS) {
            const stayed = await shopWithAnswer(veteranStore(), answer, closing), stayedOn = stayed.waitFor(closing.nextPhase), expected = dayText(stayed);
            stayed.world.stop();
            const store = veteranStore(), back = await way.comeBack(await shopWithAnswer(store, answer, closing), store), reached = back.waitFor(closing.nextPhase), day = dayText(back);
            expect(stayedOn && reached && day === expected, `${way.name} after ${answer.name} ${closing.name} ends up exactly where staying does (${day === expected ? closing.nextPhase : `${day}; ${expected}`})`);
            if (closing.last) expect(summaryCount(back) === 1, `${answer.name} ${closing.name} shows one closing panel`);
            if (closing.nextPhase === ShopPhase.DayOver) {
                const again = await leaveAndContinue(back);
                expect(again && back.waitFor(ShopPhase.DayOver) && dayText(back) === expected, `the rent after ${answer.name} is paid once however often the player leaves`);
            }
            back.world.stop();
        }
    }
    const store = veteranStore(), broke = await way.comeBack(await shopWithAnswer(store, CUSTOMER_ANSWERS[1], {name: "", last: true, goldAtClosing: () => NO_GOLD, nextPhase: ShopPhase.Bankrupt}), store);
    const bankrupt = broke.waitFor(ShopPhase.Bankrupt), forgotten = broke.world.resources.get(SaveData).load(SHOP_DOCUMENT) === undefined;
    expect(bankrupt && broke.screen.text().includes("bankrupt") && summaryCount(broke) === 1 && forgotten, `${way.name} after the last refusal cannot dodge a rent the shop cannot pay, and the save is forgotten`);
    broke.world.stop();
}

async function checkAnsweredAfterTitle(): Promise<void> {
    await checkAnsweredCustomer(BACK_TO_TITLE);
}

async function checkAnsweredAfterReload(): Promise<void> {
    await checkAnsweredCustomer(PAGE_RELOAD);
}

async function checkMorningComesBack(): Promise<void> {
    for (const way of [BACK_TO_TITLE, PAGE_RELOAD]) {
        const store = veteranStore(), shop = await shopInTheMorning(store), {marketGold, stock, gold, day, special} = shop.state(), market = JSON.stringify({marketGold, stock, gold, day, special});
        const back = await way.comeBack(shop, store), state = back.state();
        const same = JSON.stringify({marketGold: state.marketGold, stock: state.stock, gold: state.gold, day: state.day, special: state.special}) === market;
        expect(state.phase === ShopPhase.Morning && same && back.screen.text().includes(shop.world.resources.get(ShopConfig).market.openLabel.trim()), `${way.name} in the morning reopens the same market with the same prices`);
        back.world.stop();
    }
}

async function savedShopWithCustomer(): Promise<SavedShop> {
    const store = veteranStore(), shop = await openShop(store, ShopMenuAction.NewShop);
    bringVillager(shop, POTION, TWO_TRIES);
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();
    return storedData(store, SHOP_DOCUMENT.key) as SavedShop;
}

async function checkSavedCustomerReading(): Promise<void> {
    const saved = await savedShopWithCustomer(), {day, gold} = saved, customer = saved.customer!, {visit} = customer;
    expect(customer.atCounter && visit.offer === LOW_OFFER_GOLD && visit.limit === HIGHEST_PRICE_GOLD && visit.goods[0].item === POTION, "the save keeps the whole visit and says the customer is at the counter");
    const continueFrom = (shop: SavedShop) => openShop(new MemorySaveDataStore([[SHOP_DOCUMENT.key, saveDocumentText(SHOP_DOCUMENT.version, shop)]]), ShopMenuAction.Continue);
    const unusable: readonly (readonly [string, Partial<Visit>])[] = [
        ["an unknown kind", {kind: UNKNOWN_INDEX}], ["an unknown manner", {manner: UNKNOWN_INDEX}], ["an impossible regular", {regular: IMPOSSIBLE_INDEX}], ["an unknown item", {goods: [goodsCountOf(UNKNOWN_INDEX)]}], ["nothing they want", {goods: []}],
        ["an offer above their limit", {offer: visit.limit + 1}], ["no patience left", {patience: 0}], ["more patience than they started with", {patience: visit.startingPatience + 1}],
    ];
    for (const [name, broken] of unusable) {
        const opened = await continueFrom({...saved, customer: {...customer, visit: {...visit, ...broken}}}), state = opened.state();
        expect(state.phase === ShopPhase.Arriving && state.day === day && state.gold === gold && opened.waitFor(ShopPhase.Haggling), `a saved customer with ${name} is replaced by a new one, and the shop is kept`);
        opened.world.stop();
    }
    const answered = await continueFrom({...saved, customer: undefined, customerAnswered: true});
    expect(answered.state().customersServed === saved.customersServed + 1, "an answered customer counts without their details");
    answered.world.stop();
}

async function checkUnreadableSaves(): Promise<void> {
    const saved = await savedShopWithCustomer(), records = {[HARD_NAME]: [{days: RECORD_DAYS, goldLeft: SPARE_GOLD}]};
    const unusable: readonly (readonly [string, number, unknown])[] = [
        ["an older", SHOP_DOCUMENT.version - 1, {day: saved.day, gold: saved.gold, stock: saved.stock}], ["a damaged", SHOP_DOCUMENT.version, {...saved, gold: "a lot"}],
        ["an unlisted difficulty's", SHOP_DOCUMENT.version, {...saved, difficulty: UNLISTED_DIFFICULTY}],
    ];
    for (const [name, version, data] of unusable) {
        const store = new MemorySaveDataStore([
            [SHOP_DOCUMENT.key, saveDocumentText(version, data)],
            [SHOP_RECORDS_DOCUMENT.key, saveDocumentText(SHOP_RECORDS_DOCUMENT.version, records)],
            [RUN_OPTIONS_DOCUMENT.key, saveDocumentText(RUN_OPTIONS_DOCUMENT.version, {difficulty: HARD_NAME})],
            [GOALS_DOCUMENT.key, saveDocumentText(GOALS_DOCUMENT.version, {earned: ["greatSale"]})],
            [DECOR_DOCUMENT.key, saveDocumentText(DECOR_DOCUMENT.version, {Walls: "Green walls"})],
            [SETTINGS_DOCUMENT.key, saveDocumentText(SETTINGS_DOCUMENT.version, {[MUSIC_VOLUME_FIELD]: RAISED_MUSIC_VOLUME * PERCENT})],
        ]);
        const logged = recordConsole({output: ConsoleOutput.Hidden}), shop = await openGame(store, new MemoryHostCommandPlayer()), hard = difficultyNamed(shop.world.resources.get(ShopConfig), HARD_NAME);
        shop.step(SETTLE_FRAMES);
        const title = shop.screen.text(), kept = shownDifficulty(shop) === HARD_NAME && title.includes(`Best: the deed in ${RECORD_DAYS} days`) && reachedGoals(shop) === "greatSale" && decorOf(shop, "Walls") === "Green walls" && shop.busVolume(MUSIC_BUS_NAME) === RAISED_MUSIC_VOLUME;
        shop.tap(Key.Enter);
        const opened = await shop.enterScene(SHOP_SCENE_FILE), {day, gold} = shop.state();
        stopRecordingConsole();
        expect(!title.includes("Continue") && kept && opened && day === FIRST_DAY && gold === hard.startingGold, `${name} shop save starts a fresh shop, and the difficulty, records, goals, decorations and volumes stay`);
        expect(logged.errors.length === 0, `${name} shop save logs no error (${logged.errors.join("; ")})`);
        shop.world.stop();
    }
}

async function checkTipsAfterContinue(): Promise<void> {
    const store = new MemorySaveDataStore(), shop = await openShop(store, ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), replyTip = coachLineOf(config, CoachTip.Reply);
    bringVillager(shop, POTION, triesLeftAfterSteepAsk(shop, ONE_TRY));
    ask(shop, STEEP_ASK_GOLD);
    shop.step(SETTLE_FRAMES);
    const shownBefore = coachText(shop), back = await PAGE_RELOAD.comeBack(shop, store);
    expect(shownBefore === replyTip && customerText(back) !== "" && coachText(back) !== replyTip, `a tip already shown for a customer does not come back with them (${coachText(back)})`);
    back.world.stop();
}

async function checkLeavingInEveryPhase(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop);
    for (const phase of [ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving]) {
        if (phase === ShopPhase.Leaving && shop.waitFor(ShopPhase.Haggling)) shop.tap(Key.R);
        const reached = shop.waitFor(phase), {day, gold, stock, customersServed} = shop.state(), left = customerText(shop);
        const continued = await leaveAndContinue(shop), after = shop.state(), answered = phase === ShopPhase.Leaving;
        const servedAsExpected = after.customersServed === customersServed + (answered ? 1 : 0), sameCustomer = answered || customerText(shop) === left;
        expect(reached && continued && after.day === day && after.gold === gold && after.stock.join() === stock.join() && servedAsExpected && sameCustomer && shop.waitFor(ShopPhase.Haggling),
            `a shop left while a customer is ${phase} continues with the same day, gold and stock, and ${answered ? "the next customer comes" : "the same customer"}`);
    }
    refuseUntil(shop, ShopPhase.DayOver);
    const gold = shop.state().gold;
    expect(await leaveAndContinue(shop) && shop.waitFor(ShopPhase.DayOver) && shop.state().gold === gold, "a shop left in the evening continues in the evening and pays no second rent");
    for (const [phase, goldAtClosing] of [[ShopPhase.Won, difficultyNamed(shop.world.resources.get(ShopConfig), NORMAL_NAME).deedGold * TWO_STEPS], [ShopPhase.Bankrupt, NO_GOLD]] as const) {
        shop.step(SETTLE_FRAMES);
        if (shop.state().phase === ShopPhase.DayOver) openNextShop(shop);
        else shop.tap(Key.Enter);
        shop.waitFor(ShopPhase.Haggling);
        shop.state().gold = goldAtClosing;
        refuseUntil(shop, phase);
        shop.step(SETTLE_FRAMES);
        const summary = new EntityQuery(shop.world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}).summary;
        expect(shop.state().phase === phase && !shop.world.entityManager.isEnabled(shop.shopUi().messageBar) && component(shop, summary.button, UiText).text.includes("Start a new shop"), `${phase} shows its panel alone, with Start a new shop first`);
    }
    shop.tap(Key.Escape);
    shop.tap(Key.Enter);
    expect(await shop.enterScene(TITLE_SCENE_FILE) && shop.focusedMenuAction() === ShopMenuAction.NewShop && !shop.screen.text().includes("Continue"), "after a loss the title offers no shop to continue");
    shop.world.stop();
}

async function checkMashing(): Promise<void> {
    const shop = await openGame(veteranStore()), random = new Random(SEED), roll = (sides: number) => Math.floor(random.next() * sides), problems: string[] = [], phases = new Set<ShopPhase>();
    const summaries = new EntityQuery(shop.world, [ShopDaySummary]);
    const pads = [GamepadButton.South, GamepadButton.East, GamepadButton.West, GamepadButton.North, GamepadButton.Start, GamepadButton.LeftBumper, GamepadButton.RightBumper, GamepadButton.DPadUp, GamepadButton.DPadDown];
    shop.step(SETTLE_FRAMES);
    for (let press = 0; press < MASHED_PRESSES; press++) {
        const choice = roll(MASHED_KEYS.length + pads.length + 2);
        if (choice < MASHED_KEYS.length) shop.tap(MASHED_KEYS[choice]);
        else if (choice < MASHED_KEYS.length + pads.length) shop.tapPad(pads[choice - MASHED_KEYS.length]);
        else if (choice === MASHED_KEYS.length + pads.length) shop.clickAt(roll(SIZE.columns), roll(SIZE.rows));
        else shop.touchAt(roll(SIZE.columns), roll(SIZE.rows));
        await pendingWorkSettled();
        const {gold, stock, phase, paused} = shop.state();
        phases.add(phase);
        if (!Number.isInteger(gold) || gold < NO_GOLD || stock.some(count => count < EMPTY_SHELF)) problems.push(`press ${press}: gold ${gold}, stock ${stock.join()}`);
        if (customerCount(shop) > 1 || summaries.entityCountIncludingDisabled() > 1 || pauseMenuCount(shop.world) > 1) problems.push(`press ${press}: doubled customer or panel`);
        if (paused && phase === ShopPhase.DayOver) problems.push(`press ${press}: paused evening`);
    }
    expect(problems.length === 0 && [ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving].every(phase => phases.has(phase)),
        `${MASHED_PRESSES} random keys, buttons, clicks and taps never break the shop (${problems.slice(0, 3).join("; ")})`);
    shop.world.stop();
}

async function checkFirstRuns(): Promise<void> {
    const store = new MemorySaveDataStore();
    const shop = await openGame(store);
    const config = shop.world.resources.get(ShopConfig), normal = difficultyNamed(config, NORMAL_NAME);
    const startingGold = normal.startingGold, firstRent = normal.rent.firstDayGold, plain = mannerOf(peopleOf(shop), PLAIN_MANNER);
    checkHintLines(config);
    checkQuotedNumbers(config, shop.state());
    await checkTitleAndNewShop(shop, store, config);
    checkPause(shop, config);
    await checkVolumes(shop, store);
    await checkBackToTitleFromPause(shop, config);

    expect(shop.waitFor(ShopPhase.Haggling), "the first customer walks to the counter");
    checkPausedShopIgnoresInput(shop);
    expect(hudShows(shop, NORMAL_NAME, FIRST_DAY, startingGold, normal.deedGold) && shop.screen.text().includes(`Rent ${firstRent}g`) && shop.screen.text().includes("Patience"), "the HUD shows the difficulty, the rent and the deed progress and the dialogue opens at 80x24");
    expect(shop.screen.text().includes(`${config.customerKinds[currentVisit(shop).kind].name}: "`), "the dialogue names the customer's kind");
    checkHaggleHints(shop, config);
    expect(shop.screen.text().includes(config.hints.answers.keys) && ASK_STEPPER_ROW.test(shop.screen.text()) && shop.screen.text().includes(" No ") && shop.screen.text().includes("Pause"), "the dialogue shows the step buttons and the key hints, and the HUD a Pause button, at 80x24");

    const askField = component(shop, shop.shopUi().ask, UiNumberField);
    const stepGold = config.haggle.askStepGold;
    expect(askField.value === openingAskOf(config, shop.state(), peopleOf(shop), currentVisit(shop)) && askField.value > currentVisit(shop).offer, "the ask opens above the customer's offer");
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

    const potion = config.items[POTION], potionsBefore = shop.state().stock[POTION];
    const haggled = setCustomer(shop, POTION, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, triesLeftAfterSteepAsk(shop, ONE_TRY));
    ask(shop, STEEP_ASK_GOLD);
    expect(shop.state().phase === ShopPhase.Haggling && haggled.patience === ONE_TRY && haggled.offer > LOW_OFFER_GOLD && haggled.offer <= HIGHEST_PRICE_GOLD, "a steep ask costs the hearts of a plain customer, who raises the offer towards their limit");
    expect(saysOneOf(shop, haggled, plain.steepReplies), "an ask far over the limit gets the steep reply with the raised offer");
    expect(shop.screen.text().includes("Last chance!"), "the dialogue warns when one try is left");
    askField.value = FAIR_ASK_GOLD;
    shop.tapPad(GamepadButton.West);
    expect(shop.state().gold === startingGold + FAIR_ASK_GOLD && shop.state().stock[POTION] === potionsBefore - 1, "an ask within the limit, asked with the pad, sells at the asked price");
    expect(shop.state().ledger.at(-1) === `Sold Potion: ${FAIR_ASK_GOLD}g (+${FAIR_ASK_GOLD - potion.cost}).`, "the sale line shows the margin over the item's cost");

    expect(shop.waitFor(ShopPhase.Haggling), "a haggler arrives");
    const askBelowList = potion.price - 1, hagglerLimit = askBelowList - 1;
    const haggler = setVisit(shop, {kind: indexNamed(config.customerKinds, HAGGLER_NAME), goods: [goodsCountOf(POTION)], offer: HAGGLER_OFFER_GOLD, limit: hagglerLimit, patience: THREE_TRIES});
    expect(shownRequest(shop) === `${HAGGLER_NAME}: "${wordsFor(config, haggler, plain.firstWords)}"` && haggler.words.startsWith(capitalized(goodsPhrase(config, haggler.goods))) && haggler.words.includes(`${HAGGLER_OFFER_GOLD}g`), "the opening line names the kind, the item and the offer");
    ask(shop, askBelowList);
    expect(shop.state().phase === ShopPhase.Haggling && shop.state().stock[POTION] === potionsBefore - 1, "a low-limit customer refuses an ask below the list price");
    expect(saysOneOf(shop, haggler, plain.closeReplies) && shop.screen.text().includes("Patience ♥♥♡"), "an ask just over the limit gets the close reply and costs one heart");
    ask(shop, hagglerLimit);
    expect(shop.state().stock[POTION] === potionsBefore - PAIR && shop.state().ledger.at(-1)!.startsWith(`Sold Potion: ${hagglerLimit}g`), "the haggler buys at their limit");

    expect(shop.waitFor(ShopPhase.Haggling), "the next customer arrives");
    expect(shop.state().stock[LANTERN] > EMPTY_SHELF, "the shop opens with a Lantern on the shelf");
    emptyShelf(shop, LANTERN);
    setCustomer(shop, LANTERN, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    expect(component(shop, shop.shopUi().sellButton, UiInteractable).disabled && component(shop, shop.shopUi().askMoreButton, UiInteractable).disabled, "selling and stepping the ask are disabled when the shelf is empty");
    shop.tap(Key.S);
    shop.tapPad(GamepadButton.South);
    expect(shop.state().phase === ShopPhase.Haggling, "the sell key and pad button do nothing for an item that is not in stock");
    shop.tapPad(GamepadButton.East);
    expect(shop.state().ledger.at(-1) === "Missed a sale: Lantern.", "refusing with the pad sends the customer away and logs the missed sale");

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
    shop.state().gold += deliveryCostOf(config, shop.state(), LANTERN) * (config.shelfCapacity + 1);
    const potionsBeforeKeyBuy = shop.state().stock[POTION], goldBeforeKeyBuy = shop.state().gold;
    shop.tap(Key.B);
    expect(unpickedBeforeKeys && pickedByFirstDown === POTION && stockSelection.selected[0] === POTION, "with nothing picked, Down picks the first stock item, and Down then Up comes back to it");
    expect(shop.state().stock[POTION] === potionsBeforeKeyBuy + 1 && shop.state().gold === goldBeforeKeyBuy - deliveryCostOf(config, shop.state(), POTION), "B buys the item picked with the keyboard");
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
    expect(generous.offer > listPrice && openingAskOf(config, shop.state(), peopleOf(shop), generous) === ABOVE_LIST_OFFER_GOLD + stepGold && askField.min === ABOVE_LIST_OFFER_GOLD, "for an offer above the list price the ask opens one step over the offer and cannot step under it");
    const goldBeforeLowAsk = shop.state().gold;
    ask(shop, listPrice);
    expect(shop.state().gold === goldBeforeLowAsk + ABOVE_LIST_OFFER_GOLD, "asking less than the customer offers sells at the offer");

    refuseUntil(shop, ShopPhase.DayOver);
    const goldAfterRent = shop.state().gold;
    expect(shop.state().rentPaid === firstRent && shop.screen.text().includes("Day 1 is over"), "closing pays the rent and shows the day summary");
    expect(shop.screen.text().includes("Profit: ") && shop.screen.text().includes(`Deed: ${goldAfterRent}/${normal.deedGold}g`) && shop.screen.text().includes("Back to title"), "the day summary shows the profit, the deed progress and Back to title");
    const daySummary = new EntityQuery(shop.world, [ShopDaySummary]).getSingleton({summary: ShopDaySummary}).summary;
    const summaryFocus = shop.world.resources.get(UiFocus);
    expect(summaryFocus.focused === daySummary.button && summaryFocus.focusVisible, "the day summary opens with its first button highlighted, like the pause menu");
    const summaryKeysHint = showsEveryLine(shop, config.hints.evening.keys);
    shop.tapPad(GamepadButton.LeftBumper);
    expect(summaryKeysHint && showsEveryLine(shop, config.hints.evening.pad), "the evening hint follows the last device");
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
    reopened.tap(Key.Enter);
    reopened.step(framesFor(config.repeatGuardMs));
    const marketOpen = reopened.state().day === SECOND_DAY && reopened.state().phase === ShopPhase.Morning;
    reopened.tap(Key.Enter);
    expect(marketOpen && reopened.state().phase !== ShopPhase.Morning, "Enter on the summary opens the next day's market, which a double press does not skip, and Enter there the shop");

    reopened.state().gold = NO_GOLD;
    refuseUntil(reopened, ShopPhase.Bankrupt);
    await reopened.world.resources.get(SaveData).flush();
    expect(reopened.screen.text().includes("bankrupt") && !store.texts.has(SHOP_DOCUMENT.key), "missing the rent bankrupts the shop and forgets the save");
    reopened.tapPad(GamepadButton.Start);
    expect(reopened.state().phase === ShopPhase.Bankrupt && !reopened.state().paused, "pad Start neither confirms a summary nor pauses over it");
    reopened.tapPad(GamepadButton.South);
    expect(reopened.state().day === 1 && reopened.state().gold === startingGold && new EntityQuery(reopened.world, [ShopDaySummary]).entityCountIncludingDisabled() === 0, "the pad's South confirms the summary, and starting over reloads the starting state");

    reopened.state().gold = normal.deedGold + firstRent;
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
    expect(musicBus !== undefined && audio.indexOf(musicBus) < audio.findIndex(command => command.kind === "play"), "the saved music volume is sent before the first sound plays");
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
}

interface Visitor {
    readonly kind: number;
    readonly regular: number;
    readonly manners: readonly number[];
    readonly items: readonly number[];
}

interface Talk {
    readonly visit: Partial<Visit>;
    readonly templates: readonly string[];
    readonly rivalGold?: number;
}

function everyVisitor(config: ShopConfig, people: ShopPeople): Visitor[] {
    const itemsNamed = (names: readonly string[]) => names.map(name => requireItemNamed(config, name, "a customer"));
    const strangers = config.customerKinds.map(({name, wants: wanted}, kind) => ({
        kind, regular: NO_REGULAR, items: itemsNamed(wanted), manners: people.manners.flatMap((manner, index) => leaningOf(people, name, manner.name) > 0 ? [index] : []),
    }));
    return [...strangers, ...people.regulars.map(({kind, likes, manners}, regular) => ({
        kind: indexNamed(config.customerKinds, kind), regular, items: itemsNamed(likes), manners: manners.map(({manner}) => mannerNamed(people, manner)),
    }))];
}

interface LotLimits {
    readonly most: number;
    readonly mostListGold: number;
}

function everyLot(config: ShopConfig, items: readonly number[], {most, mostListGold}: LotLimits): GoodsCount[][] {
    const counts = Array.from({length: most}, (_, index) => index + 1);
    const ofOne = items.flatMap(item => counts.map(count => [goodsCountOf(item, count)]));
    const ofTwo = items.flatMap(first => items.filter(item => item !== first).flatMap(second => counts.flatMap(count => counts.slice(0, most - count).map(others => [goodsCountOf(first, count), goodsCountOf(second, others)]))));
    return [...ofOne, ...ofTwo].filter(goods => unitsIn(goods) <= Math.max(1, goods.length) || listPriceOf(config, goods) <= mostListGold);
}

function orderLimitsOf({order: {units: {most}, mostListGold}}: ShopPeople): LotLimits {
    return {most, mostListGold};
}

function mostGoldFor(config: ShopConfig, people: ShopPeople, state: ShopState, goods: readonly GoodsCount[], factor: number): number {
    const worthWith = (wanted: ShopState) => goods.reduce((total, {item, count}) => total + count * config.items[item].price * config.items[item].leeway * highestPriceFactorOf(config, wanted, item), 0);
    const mostWorth = Math.max(...goods.map(({item}) => worthWith(stateWith(state, {demandItem: item}))));
    return Math.round(mostWorth * factor * (unitsIn(goods) > 1 ? people.lot.limitFactor : FULL_PRICE));
}

function buyerTalks(config: ShopConfig, people: ShopPeople, state: ShopState, {kind, regular, manners, items}: Visitor): Talk[] {
    const {name, limitFraction} = config.customerKinds[kind], trustFactor = regular === NO_REGULAR ? FULL_PRICE : Math.max(...people.trust.priceFactors);
    const goodsWanted = [...items.flatMap(item => [[goodsCountOf(item)], [goodsCountOf(item, PAIR)]]), ...everyLot(config, items, {most: shelfCapacityOf(config, state), mostListGold: people.lot.mostListGold})];
    return manners.flatMap(manner => {
        const {firstWords, openings, disguises, closeReplies, steepReplies, winceReplies, limitFraction: mannerFraction, name: mannerName} = people.manners[manner];
        const pairs = regular !== NO_REGULAR ? [] : people.pairs.filter(({price, temper}) => price === mannerName && leaningOf(people, name, temper) > 0);
        return goodsWanted.map(goods => {
            const gold = mostGoldFor(config, people, state, goods, limitFraction.highest * mannerFraction.highest * trustFactor);
            return {visit: {kind, regular, manner, goods, offer: gold}, templates: [firstWords, ...openings, ...disguises, ...closeReplies, ...steepReplies, ...winceReplies, ...pairs.flatMap(pair => pair.openings)]};
        });
    });
}

function adviceTalks(config: ShopConfig, people: ShopPeople, state: ShopState, {kind, regular}: Visitor): Talk[] {
    if (regular !== NO_REGULAR) return [];
    const {needs, wrongReplies, goodReplies, fairReplies, goodFactor} = people.advice, {closeReplies, steepReplies, winceReplies, limitFraction} = mannerOf(people, PLAIN_MANNER);
    const asked = [{visit: {kind, form: VisitForm.Advice}, templates: needs.map(({words}) => words)}];
    return [...asked, ...config.items.map((_, item) => {
        const goods = [goodsCountOf(item)], offer = mostGoldFor(config, people, state, goods, config.customerKinds[kind].limitFraction.highest * limitFraction.highest * goodFactor);
        return {visit: {kind, form: VisitForm.Advice, goods, offer}, templates: [...wrongReplies, ...goodReplies, ...fairReplies, ...closeReplies, ...steepReplies, ...winceReplies]};
    })];
}

function sellerTalks(config: ShopConfig, {seller}: ShopPeople, {kind, regular}: Visitor): Talk[] {
    if (regular !== NO_REGULAR || !seller.kinds.includes(config.customerKinds[kind].name)) return [];
    const templates = [...seller.openings, ...seller.shiftyOpenings, ...seller.closeReplies, ...seller.steepReplies, ...seller.caughtReplies, ...seller.soundReplies];
    return config.items.map(({cost}, item) => ({visit: {kind, form: VisitForm.Seller, goods: [goodsCountOf(item)], offer: Math.round(cost * seller.askFraction.highest)}, templates}));
}

function orderTalks(config: ShopConfig, people: ShopPeople, {kind, regular, items}: Visitor): Talk[] {
    const {order} = people, {closeReplies, steepReplies, winceReplies} = mannerOf(people, PLAIN_MANNER), ordered = regular === NO_REGULAR ? config.items.map((_, item) => item) : items;
    return everyLot(config, ordered, orderLimitsOf(people)).map(goods => ({
        visit: {kind, regular, form: VisitForm.Order, goods, dueDay: LATE_DAY, offer: Math.round(listPriceOf(config, goods) * order.limitFraction.highest)},
        templates: [...order.openings, ...order.collectWords, ...closeReplies, ...steepReplies, ...winceReplies],
    }));
}

function specialTalks(config: ShopConfig, people: ShopPeople, state: ShopState): Talk[] {
    const {days, inspector, rival, feast, merchant, temple} = people.specials, specialOf = (kind: SpecialKind) => days.findIndex(day => day.kind === kind);
    const everyItem = config.items.map((_, item) => item), {closeReplies, steepReplies} = mannerOf(people, PLAIN_MANNER), {seller} = people;
    const feasts = everyLot(config, everyItem, {most: feast.units.most, mostListGold: feast.mostListGold}).map(goods => ({
        visit: {special: specialOf(SpecialKind.Feast), form: VisitForm.Order, goods, dueDay: LATE_DAY, offer: Math.round(listPriceOf(config, goods) * feast.limitFraction.highest)}, templates: [feast.words, feast.collectWords, ...closeReplies, ...steepReplies],
    }));
    const crates = everyItem.map(item => ({
        visit: {special: specialOf(SpecialKind.Merchant), form: VisitForm.Seller, goods: [goodsCountOf(item, merchant.units.most)], offer: config.items[item].cost * merchant.units.most},
        templates: [merchant.words, merchant.shiftyWords, ...seller.closeReplies, ...seller.steepReplies, ...seller.caughtReplies, ...seller.soundReplies],
    }));
    const gifts = everyItem.map(item => ({visit: {special: specialOf(SpecialKind.Temple), form: VisitForm.Special, goods: [goodsCountOf(item, temple.units)]}, templates: [temple.words]}));
    const compared = config.customerKinds.flatMap((_, kind) => everyLot(config, everyItem, {most: shelfCapacityOf(config, state), mostListGold: people.lot.mostListGold}).map(goods => {
        const rivalGold = Math.round(listPriceOf(config, goods) * rival.peaceFraction);
        return {visit: {kind, goods, offer: rivalGold}, templates: rival.openings, rivalGold};
    }));
    const missed = everyItem.flatMap(first => everyItem.filter(item => item > first).map(second => ({
        visit: {special: specialOf(SpecialKind.Rival), form: VisitForm.Special, goods: [goodsCountOf(first, inspector.unitsLater), goodsCountOf(second, inspector.unitsLater)], offer: inspector.laterFineGold, dueDay: LATE_DAY},
        templates: [inspector.pleased, inspector.missing, inspector.stillMissing, rival.words],
    })));
    return [...feasts, ...crates, ...gifts, ...compared, ...missed];
}

async function checkEveryLineFits(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop);
    shop.waitFor(ShopPhase.Haggling);
    const {width, height} = component(shop, shop.shopUi().request, UiRect), cut = new Map<string, string>();
    let lineCount = 0, longestLine = "", longestVisit: Partial<Visit> = {};
    const richest = stateWith(shop.state(), {event: indexNamed(config.dailyEvents, FESTIVAL), upgrades: config.upgrades.map(({name}) => name)});
    const usualTalks = everyVisitor(config, people).flatMap(visitor => [...buyerTalks(config, people, richest, visitor), ...adviceTalks(config, people, richest, visitor), ...sellerTalks(config, people, visitor), ...orderTalks(config, people, visitor)]);
    for (const {visit, templates, rivalGold} of [...usualTalks, ...specialTalks(config, people, richest)]) {
        const speaking = Object.assign(new Visit(), {regular: NO_REGULAR, special: NO_SPECIAL}, visit);
        for (const template of templates) {
            speaking.words = wordsFor(config, speaking, template, {day: speaking.dueDay, rival: rivalGold ?? NO_GOLD});
            const line = requestOf(config, people, shop.state(), speaking), rows = wrapTextLines(line, width, COLUMN_METRICS).length;
            lineCount++;
            if (rows > height) cut.set(`${template} ${goodsPhrase(config, speaking.goods)}`, line);
            else if (line.length > longestLine.length && speaking.form !== VisitForm.Special) [longestLine, longestVisit] = [line, {...speaking}];
        }
    }
    const longestCut = [...cut.values()].sort((left, right) => right.length - left.length).slice(0, SHOWN_CUT_LINES);
    expect(cut.size === 0, `each of the ${lineCount} lines a customer can say fits the ${height} rows of the dialogue (${cut.size} do not: ${longestCut.join(" | ")})`);
    setVisit(shop, {...longestVisit, patience: TWO_TRIES, startingPatience: TWO_TRIES});
    expect(shownRequest(shop) === longestLine, `the longest line that fits is shown whole at 80x24 (${longestLine})`);
    shop.world.stop();
}

function pickItem(shop: Shop, item: number): void {
    const row = soldItemsOf(shop.world.resources.get(ShopConfig), shop.state()).indexOf(item), selection = component(shop, shop.shopUi().stock, UiListSelection);
    for (let press = 0; press <= row && selection.selected[0] !== row; press++) shop.tap(Key.Down);
    for (let press = 0; press < SIZE.rows && selection.selected[0] !== row; press++) shop.tap(Key.Up);
}

async function checkWince(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop);
    shop.waitFor(ShopPhase.Haggling);
    stockOneOfEach(shop);
    const visit = setVisit(shop, {goods: [goodsCountOf(LANTERN)], offer: LOW_OFFER_GOLD, limit: HIGHEST_PRICE_GOLD, patience: TWO_TRIES, wince: Wince.Coming}), goldBefore = shop.state().gold;
    ask(shop, HIGHEST_PRICE_GOLD);
    const winced = shop.state().phase === ShopPhase.Haggling && visit.patience === ONE_TRY && visit.offer > LOW_OFFER_GOLD && visit.offer < HIGHEST_PRICE_GOLD;
    expect(winced && saysOneOf(shop, visit, mannerOf(peopleOf(shop), PLAIN_MANNER).winceReplies), "a customer can wince at a price they could pay: it costs a heart and raises the offer");
    ask(shop, HIGHEST_PRICE_GOLD);
    expect(shop.state().gold === goldBefore + HIGHEST_PRICE_GOLD, "the same price is accepted when asked again");
    shop.world.stop();
}

async function checkTrust(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), {start, awayDays} = people.trust;
    const [fair, gouged, sentAway, missed] = people.regulars.map((_, regular) => regular), notesOf = (regular: number) => shop.state().regulars[regular];
    const meet = (regular: number, priceFraction: number) => {
        shop.waitFor(ShopPhase.Haggling);
        stockOneOfEach(shop);
        const gold = Math.ceil(config.items[LANTERN].price * priceFraction);
        setVisit(shop, {regular, kind: indexNamed(config.customerKinds, people.regulars[regular].kind), goods: [goodsCountOf(LANTERN)], offer: gold, limit: gold, patience: TWO_TRIES});
    };
    meet(fair, people.regulars[fair].fairFraction);
    shop.tap(Key.S);
    expect(notesOf(fair).trust === start + 1 && notesOf(fair).met, "a fair price raises a regular's trust");
    meet(gouged, people.regulars[gouged].dearFraction + 1);
    shop.tap(Key.S);
    meet(sentAway, FULL_PRICE);
    shop.tap(Key.R);
    const backOn = shop.state().day + awayDays, angry = [gouged, sentAway], daysAway = Array.from({length: awayDays}, (_, index) => LATE_DAY + index);
    expect(angry.every(regular => notesOf(regular).trust === start - 1 && notesOf(regular).awayUntilDay === backOn), "a price far over the list price and a No with the goods on the shelf both lower it");
    const angryState = (day: number) => stateWith(shop.state(), {day, regulars: shop.state().regulars.map(notes => ({...notes, awayUntilDay: notes.awayUntilDay === backOn ? LATE_DAY + awayDays : notes.awayUntilDay}))});
    const visitorsOn = (day: number) => new Set(rolledVisits(config, people, angryState(day)).map(({regular}) => regular));
    expect(daysAway.every(day => angry.every(regular => !visitorsOn(day).has(regular))) && angry.some(regular => visitorsOn(LATE_DAY + awayDays).has(regular)), `they stay away for ${awayDays} days and then come again`);
    meet(missed, FULL_PRICE);
    emptyShelf(shop, LANTERN);
    shop.tap(Key.R);
    expect(notesOf(missed).trust === start && notesOf(missed).met, "a No because the shelf is empty costs no trust");
    shop.tap(Key.T);
    expect([fair, gouged].every(regular => shop.screen.text().includes(`${people.regulars[regular].name} ★`)), "the People tab lists the regulars met with their trust");
    shop.world.stop();
}

async function checkOrders(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = () => shop.state();
    const goods = [goodsCountOf(BREAD, PAIR), goodsCountOf(LANTERN)], dueDay = state().day + people.order.days.most;
    const agreeOnOrder = () => {
        shop.waitFor(ShopPhase.Haggling);
        const goldBefore = state().gold, stockBefore = state().stock.join();
        setVisit(shop, {form: VisitForm.Order, goods, offer: ORDER_GOLD, limit: ORDER_GOLD, patience: TWO_TRIES, dueDay});
        shop.tap(Key.S);
        return state().gold === goldBefore && state().stock.join() === stockBefore;
    };
    const waitForCollecting = (day: number) => {
        state().day = day;
        state().customersServed = customersPerDayOf(config, people, state()) - LAST_CUSTOMERS;
        for (let frame = 0; frame < MAX_WAIT_FRAMES && state().phase === ShopPhase.Leaving; frame++) shop.step();
        shop.waitFor(ShopPhase.Haggling);
        return currentVisit(shop).form === VisitForm.Collect;
    };
    const paidNothing = agreeOnOrder(), early = waitForCollecting(dueDay - 1);
    expect(paidNothing && state().orders.length === 1 && !early, "agreeing on an order moves neither gold nor goods, and nobody comes for it before its day");
    state().customersServed = 0;
    shop.tap(Key.R);
    const collects = waitForCollecting(dueDay);
    state().stock = config.items.map(() => 0);
    shop.step(KEY_FRAMES);
    shop.tap(Key.S);
    const waitsForAll = state().phase === ShopPhase.Haggling && component(shop, shop.shopUi().sellButton, UiInteractable).disabled;
    state().stock = config.items.map(() => config.shelfCapacity);
    shop.step(KEY_FRAMES);
    const goldBefore = state().gold;
    shop.tap(Key.S);
    expect(collects && waitsForAll && state().gold === goldBefore + ORDER_GOLD && state().orders.length === 0 && goods.every(({item, count}) => stockOf(state(), item) === config.shelfCapacity - count),
        "the day's last customer comes for it, waits for all of it, and handing it over pays the agreed price");

    state().day = FIRST_DAY;
    state().customersServed = 0;
    agreeOnOrder();
    const collectsAgain = waitForCollecting(dueDay), goldBeforeNo = state().gold, fine = orderFineOf(people, state(), ORDER_GOLD);
    shop.tap(Key.R);
    expect(collectsAgain && fine > 0 && state().gold === goldBeforeNo - fine && state().spentToday >= fine && state().orders.length === 0, `a No to someone who collects costs the fine (${fine}g)`);
    shop.world.stop();
}

async function checkSellers(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = () => shop.state();
    const bring = (flawed: boolean) => {
        shop.waitFor(ShopPhase.Haggling);
        stockOneOfEach(shop);
        state().gold = PLENTY_OF_GOLD;
        return setVisit(shop, {form: VisitForm.Seller, goods: [goodsCountOf(LANTERN)], offer: SELLER_OFFER_GOLD, limit: SELLER_LIMIT_GOLD, patience: THREE_TRIES, flawed});
    };
    const sound = bring(SOUND);
    ask(shop, SELLER_LIMIT_GOLD - 1);
    expect(state().phase === ShopPhase.Haggling && sound.offer < SELLER_OFFER_GOLD && sound.offer >= SELLER_LIMIT_GOLD && sound.patience === TWO_TRIES, "a bid below a seller's limit costs a heart and brings the price down");
    ask(shop, SELLER_LIMIT_GOLD);
    expect(state().gold === PLENTY_OF_GOLD - SELLER_LIMIT_GOLD && state().stock[LANTERN] === PAIR, "a bid at the limit buys the item");
    const cracked = bring(FLAWED), repairGold = repairGoldOf(config, people, cracked);
    shop.tap(Key.L);
    const caught = cracked.looked && cracked.offer < SELLER_OFFER_GOLD && cracked.patience === THREE_TRIES && saysOneOf(shop, cracked, people.seller.caughtReplies), offer = cracked.offer;
    expect(caught && repairGold > 0 && state().message.includes(`${repairGold}g`) && !shop.world.entityManager.isEnabled(shop.shopUi().lookButton), "looking finds the crack, names what mending costs and lowers the price, once");
    shop.tap(Key.S);
    expect(state().gold === PLENTY_OF_GOLD - offer - repairGold && state().stock[LANTERN] === PAIR, "buying it pays the price and the mending");
    shop.world.stop();
}

async function checkAdvice(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), config = shop.world.resources.get(ShopConfig), {needs, wrongReplies, goodReplies} = peopleOf(shop).advice;
    const lantern = config.items[LANTERN].name, need = needs.findIndex(({good}) => good.includes(lantern)), {good, fair} = needs[need];
    const useless = config.items.findIndex(({name, requires}) => requires === undefined && !good.includes(name) && !fair.includes(name));
    const bring = () => {
        shop.waitFor(ShopPhase.Haggling);
        stockOneOfEach(shop);
        return setVisit(shop, {form: VisitForm.Advice, need, words: needs[need].words, patience: TWO_TRIES});
    };
    const helped = bring(), goldBefore = shop.state().gold;
    pickItem(shop, useless);
    shop.tap(Key.S);
    const refused = shop.state().phase === ShopPhase.Haggling && helped.patience === ONE_TRY && helped.goods.length === 0 && shop.state().gold === goldBefore;
    const suggested = Object.assign(new Visit(), {goods: [goodsCountOf(useless)]}), saidNo = wrongReplies.some(template => helped.reply === wordsFor(config, suggested, template));
    expect(refused && saidNo, `suggesting ${config.items[useless].name} for "${needs[need].words}" costs a heart and sells nothing`);
    pickItem(shop, LANTERN);
    shop.tap(Key.S);
    const {offer, limit} = helped, answered = helped.goods[0]?.item === LANTERN && offer > 0 && offer <= limit && goodReplies.some(template => helped.words === wordsFor(config, helped, template));
    shop.tap(Key.S);
    expect(answered && shop.state().gold === goldBefore + offer && shop.state().stock[LANTERN] === EMPTY_SHELF, `a ${lantern} is what they need: they name a price and pay it (${offer}g)`);
    bring();
    const goldBeforeBad = shop.state().gold;
    pickItem(shop, useless);
    shop.tap(Key.S);
    shop.tap(Key.S);
    expect(shop.state().phase === ShopPhase.Leaving && shop.state().gold === goldBeforeBad && shop.state().today.stormedOut === 1, "a second useless suggestion sends them away without buying");
    shop.world.stop();
}

async function shopWithSpecial(kind: SpecialKind, prepare: (state: ShopState) => void = () => undefined, audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop, audio), {days} = peopleOf(shop).specials, today = days.findIndex(day => day.kind === kind), state = shop.state();
    shop.waitFor(ShopPhase.Haggling);
    shop.tap(Key.R);
    Object.assign(state, {gold: PLENTY_OF_GOLD, special: {...state.special, today}, customersServed: days[today].comesAfter - 1});
    prepare(state);
    if (!shop.waitFor(ShopPhase.Haggling) || currentVisit(shop).special !== today) throw new Error(`nobody came for the ${kind}`);
    return shop;
}

async function checkSpecialPlan(): Promise<void> {
    const shop = await openShop(veteranStore(), ShopMenuAction.NewShop), people = peopleOf(shop), config = shop.world.resources.get(ShopConfig), {firstDay, gapDays, days} = people.specials;
    const random = new Random(SEED), state = stateWith(shop.state(), {day: FIRST_DAY, special: {...shop.state().special, seen: []}}), found: {day: number; special: number}[] = [], withEvent: number[] = [];
    expect(state.special.today === NO_SPECIAL && state.special.nextDay === firstDay, "a new shop starts without a special day and has planned the first");
    planSpecialDay(people, state, firstDay, random);
    for (state.day = FIRST_DAY; state.day <= ROLLED_DAYS; state.day++) {
        startSpecialDay(people, state, random);
        if (state.special.today === NO_SPECIAL) continue;
        found.push({day: state.day, special: state.special.today});
        if (rolledNewsFor(config, people, state, state.special.nextDay, random).event !== NO_EVENT) withEvent.push(state.day);
    }
    const gaps = found.slice(1).map(({day}, index) => day - found[index].day), firstRound = new Set(found.slice(0, days.length).map(({special}) => special));
    expect(found[0].day === firstDay && gaps.every(gap => gap >= gapDays.fewest && gap <= gapDays.most) && firstRound.size === days.length && withEvent.length === 0,
        `special days come every ${gapDays.fewest} to ${gapDays.most} days, each once before any repeats, and never on top of a daily event`);
    refuseUntil(shop, ShopPhase.DayOver);
    shop.state().special = {...shop.state().special, nextDay: SECOND_DAY};
    shop.step(KEY_FRAMES);
    const {letter, title} = days[shop.state().special.next], tells = shop.screen.text().includes(letter);
    openNextShop(shop);
    expect(tells && component(shop, shop.shopUi().todayEvent, UiText).text === title, "the evening before tells of a special day, and the day bears its name");
    shop.world.stop();
}

async function checkInspection(): Promise<void> {
    const ready = await shopWithSpecial(SpecialKind.Inspector, state => state.stock = state.stock.map(() => 1)), {prizeGold, fineGold, laterFineGold, backInDays} = peopleOf(ready).specials.inspector;
    ready.tap(Key.R);
    const cannotRefuse = ready.state().phase === ShopPhase.Haggling;
    ready.tap(Key.S);
    expect(cannotRefuse && ready.state().gold === PLENTY_OF_GOLD + prizeGold && reachedGoals(ready).includes("inspection"), `with something on every shelf the inspector pays a prize of ${prizeGold}g`);
    ready.world.stop();

    const short = await shopWithSpecial(SpecialKind.Inspector, state => state.stock = state.stock.map((_, item) => item === BREAD ? EMPTY_SHELF : PAIR)), day = short.state().day;
    short.tap(Key.Down);
    short.tap(Key.Down);
    short.tap(Key.B);
    const noDelivery = short.state().stock[BREAD] === EMPTY_SHELF && short.state().gold === PLENTY_OF_GOLD;
    short.tap(Key.R);
    expect(noDelivery && short.state().gold === PLENTY_OF_GOLD && short.state().special.inspectorBackDay === day + backInDays, "nothing is delivered while the inspector looks around, and a No puts the inspection off");
    short.state().day = day + backInDays;
    Object.assign(short.state(), {special: {...short.state().special, nextDay: LATE_DAY}, stock: short.state().stock.map(() => 1), customersServed: peopleOf(short).specials.days[short.state().special.today].comesAfter - 1});
    short.waitFor(ShopPhase.Haggling);
    short.tap(Key.R);
    const mustPay = short.state().phase === ShopPhase.Haggling;
    short.tap(Key.S);
    expect(mustPay && laterFineGold > fineGold && short.state().gold === PLENTY_OF_GOLD - laterFineGold, `back again, one of each is not enough any more and the fine is ${laterFineGold}g`);
    short.world.stop();
}

async function checkRival(): Promise<void> {
    for (const [name, key] of [["Agree", Key.S], ["No", Key.R]] as const) {
        const shop = await shopWithSpecial(SpecialKind.Rival), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), {peaceFraction, warFraction, limitFraction} = people.specials.rival;
        const before = customersPerDayOf(config, peopleOf(shop), shop.state()), fraction = key === Key.S ? peaceFraction : warFraction;
        shop.tap(key);
        const change = customersPerDayOf(config, peopleOf(shop), shop.state()) - before, strangers = rolledVisits(config, people, shop.state(), {customersServed: 1}).filter(({form, regular}) => regular === NO_REGULAR && (form === VisitForm.Single || form === VisitForm.Lot));
        const nearRival = strangers.every(({goods, limit}) => Math.abs(limit - listPriceOf(config, goods) * fraction) <= listPriceOf(config, goods) * fraction * (limitFraction.highest - 1) + PAIR);
        expect(shop.state().phase === ShopPhase.Leaving && (key === Key.S ? change < 0 : change > 0) && strangers.length > 0 && nearRival, `${name} to the rival: ${Math.abs(change)} ${change < 0 ? "fewer" : "more"} customers, who pay about ${percentOf(fraction)}% of the list price`);
        shop.world.stop();
    }
}

async function checkFeastAndMerchant(): Promise<void> {
    const feast = await shopWithSpecial(SpecialKind.Feast), order = currentVisit(feast), {days, collectWords} = peopleOf(feast).specials.feast, dueDay = feast.state().day + days, goods = order.goods, gold = order.offer;
    feast.tap(Key.S);
    const agreed = feast.state().orders.some(each => each.dueDay === dueDay && each.priceGold === gold);
    Object.assign(feast.state(), {day: dueDay, stock: feast.state().stock.map(() => UNKNOWN_INDEX), special: {...feast.state().special, today: NO_SPECIAL}});
    feast.state().customersServed = customersPerDayOf(feast.world.resources.get(ShopConfig), peopleOf(feast), feast.state()) - LAST_CUSTOMERS;
    feast.waitFor(ShopPhase.Haggling);
    const collecting = currentVisit(feast), goldBefore = feast.state().gold;
    feast.tap(Key.S);
    expect(agreed && collecting.form === VisitForm.Collect && collecting.words === wordsFor(feast.world.resources.get(ShopConfig), collecting, collectWords) && feast.state().gold === goldBefore + gold && goods.every(({item, count}) => feast.state().stock[item] === UNKNOWN_INDEX - count),
        `the mayor orders for a feast, comes back for it ${days} days later and pays the agreed ${gold}g`);
    feast.world.stop();

    const market = await shopWithSpecial(SpecialKind.Merchant, state => state.stock = state.stock.map(() => EMPTY_SHELF)), crate = currentVisit(market), [{item, count}] = crate.goods, {offer} = crate, repair = crate.flawed ? repairGoldOf(market.world.resources.get(ShopConfig), peopleOf(market), crate) : NO_GOLD;
    market.tap(Key.S);
    expect(count > 1 && market.state().stock[item] === count && market.state().gold === PLENTY_OF_GOLD - offer - repair, `the merchant's crate puts ${count} of one item on the shelf at once`);
    market.world.stop();
}

async function checkTemple(): Promise<void> {
    const shop = await shopWithSpecial(SpecialKind.Temple, state => {
        state.stock = state.stock.map(() => EMPTY_SHELF);
        state.regulars = state.regulars.map((notes, regular) => ({...notes, met: regular === FIRST_REGULAR}));
    });
    const {start} = peopleOf(shop).trust, {goods: [{item, count}]} = currentVisit(shop);
    shop.tap(Key.S);
    const needsGoods = shop.state().phase === ShopPhase.Haggling;
    shop.state().stock = shop.state().stock.map(() => count);
    shop.step(KEY_FRAMES);
    shop.tap(Key.S);
    const {regulars, stock, gold} = shop.state();
    expect(needsGoods && stock[item] === EMPTY_SHELF && gold === PLENTY_OF_GOLD && regulars.every(({trust}, regular) => trust === (regular === FIRST_REGULAR ? start + 1 : start)), "a gift to the temple costs the goods, not gold, and every regular met trusts the shop more");
    shop.world.stop();
}

async function shopOnFairEve(store = veteranStore(), audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const shop = await shopInTheMorning(store, state => Object.assign(state, {gold: PLENTY_OF_GOLD, day: DAYS_TO_FAIR_EVE}), audio);
    for (const tip of EVERY_COACH_TIP) shopCoachingOf(shop.world).seen.add(tip);
    shop.tap(Key.Enter);
    refuseUntil(shop, ShopPhase.DayOver);
    shop.step(SETTLE_FRAMES);
    return shop;
}

function waitForSummary(shop: Shop): void {
    shop.step(framesFor(shop.world.resources.get(ShopConfig).repeatGuardMs) + SETTLE_FRAMES);
}

function isOpen(shop: Shop, page: new () => Component): boolean {
    return new EntityQuery(shop.world, [page]).hasEntity();
}

async function shopAtFair(store = veteranStore(), audio?: MemoryHostCommandPlayer): Promise<Shop> {
    const shop = await shopOnFairEve(store, audio);
    shop.tap(Key.Enter);
    waitForSummary(shop);
    openNextMarket(shop);
    const {day, phase} = shop.state();
    if (day !== peopleOf(shop).fair.firstDay || phase !== ShopPhase.Morning) throw new Error(`the fair does not start on the morning of day ${day}`);
    shop.state().stock = shop.state().stock.map(() => LOT_UNITS);
    return shop;
}

function sendLanterns(shop: Shop, lowestGold: number): void {
    if (setFairLot(shop.world, LANTERN, LOT_UNITS, lowestGold) !== LotOutcome.Set) throw new Error("the lanterns cannot be sent to the fair");
}

function lotIn(shop: Shop): FairLot {
    const {lot} = shop.state().fair;
    if (lot === undefined) throw new Error("no lot is at the fair");
    return lot;
}

async function checkFairLot(): Promise<void> {
    const shop = await shopAtFair(), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = shop.state(), {day} = state;
    expect(people.fair.crowds.every((_, index) => fairCrowdOn(people, state, day + index) !== undefined), "on the first morning of the fair the crowd of every day is known");
    expect(largestLotsOf(config, people, state).some(({item, count}) => item === LANTERN && count === LOT_UNITS), "a lot may be all there is of one kind on the shelf");
    const refused = [[LANTERN, LOT_UNITS + 1, 1], [LANTERN, 0, 1], [LANTERN, 1, 0], [UNKNOWN_INDEX, 1, 1]].every(([item, count, lowestGold]) => setFairLot(shop.world, item, count, lowestGold) === LotOutcome.Impossible);
    sendLanterns(shop, 1);
    const staysOnShelf = state.stock[LANTERN] === LOT_UNITS;
    sendNothing(shop.world);
    const nothing = state.fair.lot === undefined;
    sendLanterns(shop, OUTRAGEOUS_ASK_GOLD);
    shop.tap(Key.Enter);
    expect(refused && staysOnShelf && nothing && state.stock[LANTERN] === EMPTY_SHELF && setFairLot(shop.world, BREAD, 1, 1) === LotOutcome.Impossible, "a lot can be changed all morning, leaves the shelf as the shop opens, and none can be sent after that");
    state.stock = state.stock.map(() => shelfCapacityOf(config, state));
    refuseUntil(shop, ShopPhase.DayOver);
    const line = fairResultLineOf(config, people, lotIn(shop));
    expect(!auctionResultOf(lotIn(shop)).sold && state.earnedToday === NO_GOLD && state.stock[LANTERN] === shelfCapacityOf(config, state) + LOT_UNITS && shop.screen.text().includes(line) && state.ledger.includes(line),
        `an unsold lot comes back, even onto a full shelf, and the evening and the ledger say so (${line})`);
    openNextMarket(shop);
    expect(state.fair.lot === undefined && !shop.screen.text().includes(line), "the next morning starts without a lot");
    shop.world.stop();
}

async function checkFairMoney(): Promise<void> {
    const normalGold = (config: ShopConfig, day: number) => ({rent: rentDueOn(difficultyNamed(config, NORMAL_NAME), day), deedGold: difficultyNamed(config, NORMAL_NAME).deedGold});
    for (const [name, goldAtClosing, phase] of [["the rent", ({rent}) => rent - 1, ShopPhase.DayOver], ["the deed", ({rent, deedGold}) => deedGold + rent - 1, ShopPhase.Won]] as readonly (readonly [string, (due: {rent: number; deedGold: number}) => number, ShopPhase])[]) {
        const shop = await shopAtFair(), state = shop.state(), due = normalGold(shop.world.resources.get(ShopConfig), state.day), goldBefore = goldAtClosing(due);
        sendLanterns(shop, 1);
        shop.tap(Key.Enter);
        state.gold = goldBefore;
        refuseUntil(shop, phase);
        const {sold, gold} = auctionResultOf(lotIn(shop)), paid = phase === ShopPhase.Won ? due.rent + due.deedGold : due.rent;
        expect(state.phase === phase && sold && state.gold === goldBefore + gold - paid && state.earnedToday === gold, `what a lot brings counts for ${name} of the same evening (${gold}g)`);
        shop.world.stop();
    }
}

async function checkFairComesBack(): Promise<void> {
    const moments: readonly {readonly name: string; readonly phase: ShopPhase; reach(shop: Shop): void}[] = [
        {name: "the morning", phase: ShopPhase.Morning, reach: () => undefined},
        {name: "the day", phase: ShopPhase.Haggling, reach: shop => {
            shop.tap(Key.Enter);
            shop.waitFor(ShopPhase.Haggling);
        }},
    ];
    const textOf = (shop: Shop) => JSON.stringify({fair: shop.state().fair, stock: shop.state().stock, gold: shop.state().gold});
    for (const {name, phase, reach} of moments) {
        const store = veteranStore(), shop = await shopAtFair(store);
        sendLanterns(shop, LOWEST_LOT_GOLD);
        reach(shop);
        const before = textOf(shop), {bids, lowestGold} = lotIn(shop), back = await PAGE_RELOAD.comeBack(shop, store);
        expect(back.state().phase === phase && textOf(back) === before && lowestGold === LOWEST_LOT_GOLD && (bids.length > 0) === (phase !== ShopPhase.Morning), `a shop left in ${name} of the fair comes back with its lot, lowest price and bids (${before}; ${textOf(back)})`);
        back.world.stop();
    }
    const store = veteranStore(), shop = await shopAtFair(store), state = shop.state();
    sendLanterns(shop, 1);
    shop.tap(Key.Enter);
    shop.waitFor(ShopPhase.Haggling);
    state.customersServed = customersPerDayOf(shop.world.resources.get(ShopConfig), peopleOf(shop), state) - 1;
    finishVisit(shop.world);
    const lot = JSON.stringify(lotIn(shop)), {gold} = auctionResultOf(lotIn(shop)), goldBefore = state.gold, rent = rentDueOn(difficultyNamed(shop.world.resources.get(ShopConfig), NORMAL_NAME), state.day), inAuction = state.phase === ShopPhase.Auction;
    const back = await PAGE_RELOAD.comeBack(shop, store), ended = back.waitFor(ShopPhase.DayOver);
    waitForSummary(back);
    expect(inAuction && ended && JSON.stringify(lotIn(back)) === lot && back.state().gold === goldBefore + gold - rent && await leaveAndContinue(back) && back.state().gold === goldBefore + gold - rent,
        `a shop left during the auction ends it with the same bids, and is paid once (${lot})`);
    back.world.stop();
}

async function checkFairLetter(): Promise<void> {
    const shop = await shopOnFairEve(), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), {fair, day} = shop.state();
    const lines = fair.order.map((crowd, index) => [formatHudText(people.fair.letter.day, {day: day + index + 1}), crowdLineOf(config, people, people.fair.crowds[crowd])]);
    const letter = shop.screen.text().split(LINE_BREAK), toldInFull = lines.every(([when, what]) => letter.some(row => row.includes(when) && row.includes(what)));
    expect(isOpen(shop, ShopFairLetter) && toldInFull && letter.join().includes(people.fair.letter.title) && showsEveryLine(shop, formatHudText(people.fair.letter.text, {days: fair.order.length})), "the evening before the fair brings a letter with each day's crowd and what it looks for");
    shop.tap(Key.Enter);
    shop.tap(Key.Enter);
    waitForSummary(shop);
    expect(!isOpen(shop, ShopFairLetter) && shop.state().phase === ShopPhase.DayOver && shop.world.resources.get(UiFocus).focused === daySummaryIn(shop).button && shop.screen.text().includes(formatHudText(people.fair.tomorrow, {line: lines[0][1]})),
        "Enter puts the letter away once, a second Enter right after it does not open the next day, and the evening's tip names tomorrow's crowd");
    expect(await leaveAndContinue(shop) && shop.waitFor(ShopPhase.DayOver), "the evening before the fair can be left and continued");
    shop.step(SETTLE_FRAMES);
    const again = isOpen(shop, ShopFairLetter);
    shop.tapPad(GamepadButton.East);
    waitForSummary(shop);
    expect(again && !isOpen(shop, ShopFairLetter) && shop.state().phase === ShopPhase.DayOver, "a continued evening shows the letter again, and Back puts it away");
    shop.world.stop();
}

function lotPageIn(shop: Shop): ShopFairLotPage {
    return new EntityQuery(shop.world, [ShopFairLotPage]).getSingleton({page: ShopFairLotPage}).page;
}

function lotArrow(shop: Shop, row: LotRow, step: number): Entity {
    let found: Entity | undefined;
    new EntityQuery(shop.world, [ShopLotRow, ShopStepArrow]).stream({read: {lotRow: ShopLotRow, arrow: ShopStepArrow}}, {includeEntity: true}).forEach(({entity, lotRow, arrow}) => {
        if (lotRow.row === row && arrow.step === step) found = entity;
    });
    if (found === undefined) throw new Error(`no arrow for ${row} ${step}`);
    return found;
}

interface FairWay {
    readonly name: string;
    openPage(shop: Shop): void;
    step(shop: Shop, row: LotRow, step: number): void;
    send(shop: Shop): void;
}

function pressedWay(name: string, press: (shop: Shop, direction: "up" | "down" | "left" | "right" | "confirm") => void): FairWay {
    const rows: readonly LotRow[] = [LotRow.Goods, LotRow.Count, LotRow.Price];
    const goTo = (shop: Shop, reached: () => boolean) => {
        for (let presses = 0; presses < MENU_ROWS_LIMIT && !reached(); presses++) press(shop, "down");
    };
    const rowInFocus = (shop: Shop) => shop.world.entityManager.getComponent<ShopLotRow>(shop.world.resources.get(UiFocus).focused, ShopLotRow)?.row;
    return {
        name,
        openPage: shop => {
            press(shop, "right");
            press(shop, "confirm");
        },
        step: (shop, row, step) => {
            goTo(shop, () => rows.includes(row) && rowInFocus(shop) === row);
            press(shop, step < 0 ? "left" : "right");
        },
        send: shop => {
            goTo(shop, () => shop.focusedMenuAction() === ShopMenuAction.SendLot);
            press(shop, "confirm");
        },
    };
}

function pointedWay(name: string, point: (shop: Shop, button: Entity) => void): FairWay {
    return {
        name,
        openPage: shop => point(shop, daySummaryIn(shop).fairButton),
        step: (shop, row, step) => point(shop, lotArrow(shop, row, step)),
        send: shop => point(shop, shop.menuButton(ShopMenuAction.SendLot)),
    };
}

const DIRECTION_KEYS = {up: Key.Up, down: Key.Down, left: Key.Left, right: Key.Right, confirm: Key.Enter};
const DIRECTION_PADS = {up: GamepadButton.DPadUp, down: GamepadButton.DPadDown, left: GamepadButton.DPadLeft, right: GamepadButton.DPadRight, confirm: GamepadButton.South};
const FAIR_WAYS: readonly FairWay[] = [
    pressedWay("keys", (shop, direction) => shop.tap(DIRECTION_KEYS[direction])), pressedWay("a pad", (shop, direction) => shop.tapPad(DIRECTION_PADS[direction])),
    pointedWay("the mouse", (shop, button) => shop.click(button)), pointedWay("touch", (shop, button) => shop.touch(button)),
];

async function checkLotPage(): Promise<void> {
    const shop = await shopAtFair(), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = shop.state(), goldBefore = state.gold;
    for (const {name, openPage, step, send} of FAIR_WAYS) {
        sendNothing(shop.world);
        shop.step(SETTLE_FRAMES);
        openPage(shop);
        shop.step(SETTLE_FRAMES);
        for (let presses = 0; presses < LANTERN; presses++) step(shop, LotRow.Goods, NEXT);
        step(shop, LotRow.Count, PREVIOUS);
        shop.step(SETTLE_FRAMES);
        const page = lotPageIn(shop), priceShown = () => Number.parseInt(component(shop, page.price, UiText).text), middle = priceShown(), lastYear = lastYearGoldOf(config, people, state, state.day, goodsCountOf(LANTERN))!;
        step(shop, LotRow.Price, PREVIOUS);
        shop.step(SETTLE_FRAMES);
        const chosen = priceShown(), goodsShown = component(shop, page.goods, UiText).text;
        send(shop);
        waitForSummary(shop);
        const lot = lotIn(shop), {fairButton, button} = daySummaryIn(shop);
        expect(middle > lastYear.lowest && middle < lastYear.highest && chosen < middle && goodsShown === config.items[LANTERN].name && lot.item === LANTERN && lot.count === 1 && lot.lowestGold === chosen && state.phase === ShopPhase.Morning && state.gold === goldBefore,
            `a lot chosen with ${name} is the lot that is set, at first for the middle of last year's prices, and nothing of the market reacts underneath (${JSON.stringify(lot)})`);
        expect(component(shop, fairButton, UiText).text === fairLabelOf(config, people, state) && shop.screen.text().includes(fairLabelOf(config, people, state)) && shop.world.resources.get(UiFocus).focused === button, `the market names the lot set with ${name}, and Open the shop has the focus`);
    }
    const before = JSON.stringify(state.fair.lot);
    shop.tap(Key.Right);
    shop.tap(Key.Enter);
    shop.step(SETTLE_FRAMES);
    shop.tap(Key.Right);
    shop.tap(Key.Escape);
    waitForSummary(shop);
    expect(!isOpen(shop, ShopFairLotPage) && JSON.stringify(state.fair.lot) === before && state.phase === ShopPhase.Morning, "Back leaves the lot as it was and stays at the market");
    shop.tap(Key.Enter);
    expect(state.phase !== ShopPhase.Morning && lotIn(shop).limits.length > 0 && lotIn(shop).item === LANTERN && state.stock[LANTERN] === LOT_UNITS - 1, "the lot that was set leaves with Open the shop");
    shop.world.stop();

    const untouched = await shopAtFair(), empty = untouched.state();
    empty.stock = empty.stock.map(() => EMPTY_SHELF);
    untouched.tap(Key.Right);
    untouched.tap(Key.Enter);
    untouched.step(SETTLE_FRAMES);
    const saysEmpty = showsEveryLine(untouched, people.fair.lotPage.emptyShelf), onlyBack = untouched.focusedMenuAction() === ShopMenuAction.ClosePage && !untouched.screen.text().includes("Send it");
    untouched.tap(Key.Enter);
    waitForSummary(untouched);
    empty.stock = empty.stock.map(() => LOT_UNITS);
    untouched.tap(Key.Enter);
    expect(saysEmpty && onlyBack && empty.phase !== ShopPhase.Morning && empty.fair.lot === undefined && empty.stock[LANTERN] === LOT_UNITS, "with empty shelves the page offers only the way back, and opening the shop without a lot sends nothing");
    untouched.world.stop();
}

function shownBids(shop: Shop): string[] {
    const bids: string[] = [];
    new EntityQuery(shop.world, [ShopAuctionBid]).stream({read: {bid: ShopAuctionBid}}).forEach(({bid}) => bids[bid.slot] = `${component(shop, bid.bidder, UiText).text} ${component(shop, bid.gold, UiText).text}`);
    return bids;
}

function goToAuction(shop: Shop): void {
    const state = shop.state();
    shop.tap(Key.Enter);
    shop.waitFor(ShopPhase.Haggling);
    state.customersServed = customersPerDayOf(shop.world.resources.get(ShopConfig), peopleOf(shop), state) - 1;
    shop.tap(Key.R);
    if (state.phase === ShopPhase.Haggling) shop.tap(Key.S);
    if (!shop.waitFor(ShopPhase.Auction)) throw new Error(`the day ends with ${state.phase} instead of the auction`);
}

async function checkAuction(): Promise<void> {
    for (const lowestGold of [1, OUTRAGEOUS_ASK_GOLD]) {
        const audio = new MemoryHostCommandPlayer(), store = veteranStore(), shop = await shopAtFair(store, audio), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = shop.state(), {auction} = people.fair, crowd = fairCrowdOn(people, state, state.day)!;
        sendLanterns(shop, lowestGold);
        goToAuction(shop);
        const lot = lotIn(shop), {sold, gold} = auctionResultOf(lot), stockBefore = state.stock.join(), result = formatHudText(sold ? auction.sold : auction.cameBack, {gold}), every = lot.bids.map((bid, index) => `${bidderOf(people, crowd, lot, index)} ${bid}g`);
        shop.tap(Key.R);
        const quietFirst = shownBids(shop).length === 0 && isOpen(shop, ShopAuctionPage), one = hears(audio, "haggle", () => shop.step(framesFor(auction.bidsMs / (lot.bids.length + 1))));
        expect(quietFirst && one && shownBids(shop).join() === every[0] && !shop.screen.text().includes(result), `a press still meant for the last customer skips nothing, and the bids come one after another, each with a sound (${every.join(", ")})`);
        const heard = hears(audio, sold ? isGreatSale(config, [lot], gold) ? "greatSale" : "sale" : "badNews", () => shop.tap(Key.B));
        expect(heard && shownBids(shop).join() === every.join() && shop.screen.text().includes(result) && state.phase === ShopPhase.Auction && state.stock.join() === stockBefore, `any key goes straight to the result and does nothing else (${result})`);
        const auctionLines = people.fair.crowds.map(({name}) => formatHudText(auction.lowestPrice, {crowd: name, gold: OUTRAGEOUS_ASK_GOLD})), cut = cutLines(shop, new EntityQuery(shop.world, [ShopAuctionPage]).getSingleton({page: ShopAuctionPage}).page.title, [...auctionLines, formatHudText(auction.cameBack, {gold: OUTRAGEOUS_ASK_GOLD})]);
        expect(cut.length === 0, `every line of the auction fits its page (${cut.join(" | ")})`);
        const back = await storeAtThisMoment(shop, store);
        shop.tap(Key.R);
        const staysShown = state.phase === ShopPhase.Auction;
        shop.step(framesFor(auction.pressGuardMs));
        for (let presses = 0; presses < SKIPPING_PRESSES; presses++) shop.tap(Key.Enter);
        waitForSummary(shop);
        expect(staysShown && state.phase === ShopPhase.DayOver && !isOpen(shop, ShopAuctionPage) && shop.screen.text().includes(fairResultLineOf(config, people, lot)), "a hasty key leaves the result where it is, the next one goes on to the evening, and more of them press nothing there");
        shop.world.stop();

        const continued = await openShop(back, ShopMenuAction.Continue);
        continued.step(SETTLE_FRAMES);
        const startsAgain = continued.state().phase === ShopPhase.Auction && isOpen(continued, ShopAuctionPage) && shownBids(continued).length === 0;
        continued.step(framesFor(auction.pressGuardMs));
        continued.touchAt(TITLE_WALL_X, TITLE_WALL_Y);
        expect(startsAgain && shownBids(continued).join() === every.join() && continued.screen.text().includes(auction.title), "a shop left at the result plays the same bids again, and a tap goes to the result");
        expect(continued.waitFor(ShopPhase.DayOver), "without a press the auction goes on to the evening by itself");
        continued.world.stop();
    }
}

function cutLines(shop: Shop, line: Entity, texts: readonly string[]): string[] {
    const units = component(shop, line, UiRect).width;
    return texts.flatMap(text => text.split(LINE_BREAK)).filter(text => text.length > units);
}

async function checkFairFits(): Promise<void> {
    const shop = await shopAtFair(), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = shop.state(), {crowds, lotPage, today, tomorrow} = people.fair, gold = OUTRAGEOUS_ASK_GOLD;
    const capacity = shelfCapacityOf(config, stateWith(state, {upgrades: config.upgrades.map(({name}) => name)}));
    state.stock = config.items.map(() => capacity);
    const labelOf = (lot: FairLot) => fairLabelOf(config, people, stateWith(state, {fair: {...state.fair, lot}}));
    const dearestLots = largestLotsOf(config, people, state).map(largest => Object.assign(new FairLot(), changedChoice(config, people, state, {...largest, lowestGold: gold}, LotRow.Price, NEXT)));
    const longest = dearestLots.reduce((longer, lot) => labelOf(lot).length > labelOf(longer).length ? lot : longer), summary = daySummaryIn(shop);
    state.fair = {...state.fair, lot: longest};
    shop.step(SETTLE_FRAMES);
    expect(shop.screen.text().includes(labelOf(longest)) && component(shop, summary.buttons, UiRect).width <= component(shop, summary.upgrades, UiRect).width, `the longest name of a lot fits between the market's buttons (${labelOf(longest)})`);
    const crowdLines = crowds.map(crowd => crowdLineOf(config, people, crowd)), cutTips = cutLines(shop, summary.upgrades, crowdLines.flatMap(line => [formatHudText(today, {line}), formatHudText(tomorrow, {line})]));
    shop.touchAt(0, 0);
    shop.step(SETTLE_FRAMES);
    expectTouchable(shop, "the market of the fair");
    shop.touch(summary.fairButton);
    shop.step(SETTLE_FRAMES);
    expectTouchable(shop, "the fair's lot page");
    const cut = cutLines(shop, lotPageIn(shop).title, [
        ...crowdLines, ...crowds.map(({name}) => formatHudText(lotPage.title, {crowd: name})), lotPage.risk, lotPage.emptyShelf,
        formatHudText(lotPage.lastYear, {lowest: gold, highest: gold}), formatHudText(lotPage.listPrice, {gold, most: gold}),
    ]);
    expect(cutTips.length === 0 && cut.length === 0, `every line about the fair fits its place (${[...cutTips, ...cut].join(" | ")})`);
    shop.world.stop();
}

function hears(audio: MemoryHostCommandPlayer, sound: string, act: () => void): boolean {
    const file = `demo/shopkeeper/sounds/${sound}.wav`, before = playsOf(audio, file);
    act();
    return playsOf(audio, file) === before + 1;
}

async function checkDealSounds(): Promise<void> {
    const audio = new MemoryHostCommandPlayer(), shop = await openShop(veteranStore(), ShopMenuAction.NewShop, audio), config = shop.world.resources.get(ShopConfig), people = peopleOf(shop), state = shop.state();
    const listGold = config.items[LANTERN].price, regular = FIRST_REGULAR, {fairFraction, dearFraction, kind} = people.regulars[regular], lantern = [goodsCountOf(LANTERN)];
    const meet = (visit: Partial<Visit>) => {
        state.customersServed = 0;
        shop.waitFor(ShopPhase.Haggling);
        stockOneOfEach(shop);
        setVisit(shop, {goods: lantern, offer: LOW_OFFER_GOLD, limit: HIGHEST_PRICE_GOLD, patience: THREE_TRIES, ...visit});
    };
    const meetRegularAt = (priceFraction: number) => meet({regular, kind: indexNamed(config.customerKinds, kind), offer: Math.ceil(listGold * priceFraction), limit: Math.ceil(listGold * priceFraction)});
    const setTrust = (trust: number) => state.regulars = state.regulars.map((notes, index) => index === regular ? {...notes, trust, gifted: false} : notes);

    meet({wince: Wince.Coming});
    expect(hears(audio, "ouch", () => ask(shop, HIGHEST_PRICE_GOLD)), "a customer who winces is heard");
    shop.tap(Key.S);
    meetRegularAt(fairFraction);
    expect(hears(audio, "trustGained", () => shop.tap(Key.S)), "trust gained is heard");
    meetRegularAt(dearFraction + 1);
    expect(hears(audio, "trustLost", () => shop.tap(Key.S)), "trust lost by a price is heard");
    meetRegularAt(FULL_PRICE);
    expect(hears(audio, "trustLost", () => shop.tap(Key.R)), "trust lost by a No is heard");
    setTrust(people.trust.most - 1);
    meetRegularAt(fairFraction);
    expect(hears(audio, "gift", () => shop.tap(Key.S)), "a regular's gift is heard");

    meet({form: VisitForm.Seller, offer: SELLER_OFFER_GOLD, limit: SELLER_LIMIT_GOLD, flawed: FLAWED});
    expect(hears(audio, "crackFound", () => shop.tap(Key.L)), "a crack that is found is heard");
    shop.tap(Key.R);
    const need = people.advice.needs.findIndex(({good}) => good.includes(config.items[LANTERN].name));
    meet({form: VisitForm.Advice, need, words: people.advice.needs[need].words, goods: []});
    pickItem(shop, LANTERN);
    expect(hears(audio, "goodNews", () => shop.tap(Key.S)), "good advice is heard");
    shop.tap(Key.R);
    meet({form: VisitForm.Order, offer: ORDER_GOLD, limit: ORDER_GOLD, dueDay: state.day + 1});
    expect(hears(audio, "dealSealed", () => shop.tap(Key.S)), "an order agreed on is heard");
    meet({form: VisitForm.Collect, offer: ORDER_GOLD, limit: ORDER_GOLD, dueDay: state.day});
    expect(hears(audio, "orderHandedOver", () => shop.tap(Key.S)), "an order handed over is heard");
    meet({form: VisitForm.Collect, offer: ORDER_GOLD, limit: ORDER_GOLD, dueDay: state.day});
    expect(hears(audio, "badNews", () => shop.tap(Key.R)), "an order that is not ready is heard");
    shop.world.stop();
}

async function checkSpecialDaySounds(): Promise<void> {
    const oneOfEach = (state: ShopState) => state.stock = state.stock.map(() => 1), nothing = (state: ShopState) => state.stock = state.stock.map(() => EMPTY_SHELF), plenty = (state: ShopState) => state.stock = state.stock.map(() => PAIR * PAIR * PAIR);
    const days = [
        {kind: SpecialKind.Inspector, prepare: oneOfEach, sound: "dealSealed", event: "a passed inspection"},
        {kind: SpecialKind.Inspector, prepare: nothing, sound: "fined", event: "a fine"},
        {kind: SpecialKind.Rival, prepare: oneOfEach, sound: "dealSealed", event: "a deal with the rival"},
        {kind: SpecialKind.Merchant, prepare: nothing, sound: "crateBought", event: "a crate from the merchant"},
        {kind: SpecialKind.Temple, prepare: plenty, sound: "templeGift", event: "a gift to the temple"},
    ];
    for (const {kind, prepare, sound, event} of days) {
        const audio = new MemoryHostCommandPlayer(), shop = await shopWithSpecial(kind, prepare, audio);
        expect(hears(audio, sound, () => shop.tap(Key.S)), `${event} is heard`);
        shop.world.stop();
    }
}

async function checkMorningSounds(): Promise<void> {
    for (const [comesTrue, sound] of [[true, "goodNews"], [false, "badNews"]] as const) {
        const audio = new MemoryHostCommandPlayer(), shop = await openShop(veteranStore(), ShopMenuAction.NewShop, audio), config = shop.world.resources.get(ShopConfig), state = shop.state();
        refuseUntil(shop, ShopPhase.DayOver);
        const {event, demandItem} = state.tomorrow, otherItem = demandItem === BREAD ? LANTERN : BREAD;
        Object.assign(state, {rumour: comesTrue ? {event, demandItem} : {event: NO_EVENT, demandItem: otherItem}, rumourRegular: FIRST_REGULAR});
        shop.step(KEY_FRAMES);
        expect(hears(audio, "marketOpens", () => openNextMarket(shop)), "the market that opens is heard");
        if (comesTrue && event === NO_EVENT && demandItem === UNKNOWN_INDEX) Object.assign(state, {demandItem: BREAD, rumour: {event: NO_EVENT, demandItem: BREAD}});
        expect(hears(audio, sound, () => shop.click(daySummaryIn(shop).button)) && state.message.includes(comesTrue ? config.rumours.cameTrue : config.rumours.wasWrong), `a rumour that ${comesTrue ? "came true" : "was wrong"} is heard as the shop opens`);
        shop.world.stop();
    }
}

const CHECKS: readonly (() => Promise<void>)[] = [
    checkFirstRuns, checkDifficultyChoice, checkUnreadableSaves, checkUpgradesAndEvents, checkCoaching, checkCoachNotePlace, checkCoachingOff,
    checkHowToPlay, checkSettings, checkFullscreen, checkBrowserFullscreen, checkBrowserNeverQuits, checkDesktopQuits, checkResetRecords, checkGoals, checkGoalsPage,
    checkDecorate, checkReactions, checkMoneyAndStockEffects, checkSummaries, checkMarket, checkDeliveries, checkRumours, checkGossip,
    checkLateRent, checkTouchLayout, checkEveningOnPhones, checkStockPanelBesideCoveredEdges, checkKeyReleasedAsShopOpens, checkEveningStrip, checkGivingUpShop, checkLeavingInEveryPhase, checkMashing,
    checkCustomerAfterTitle, checkCustomerAfterReload, checkAnsweredAfterTitle, checkAnsweredAfterReload, checkMorningComesBack, checkSavedCustomerReading, checkTipsAfterContinue,
    checkEveryLineFits, checkWince, checkTrust, checkOrders, checkSellers, checkAdvice, checkSpecialPlan, checkInspection, checkRival, checkFeastAndMerchant, checkTemple, checkFairLetter, checkFairLot, checkLotPage, checkAuction, checkFairFits, checkFairMoney, checkFairComesBack, checkDealSounds, checkSpecialDaySounds, checkMorningSounds,
];

async function main(): Promise<void> {
    const chosen = process.argv.slice(FIRST_ARGUMENT), unknown = chosen.filter(name => !CHECKS.some(check => check.name === name));
    if (unknown.length > 0) throw new Error(`no check named ${unknown.join(", ")}: use ${CHECKS.map(({name}) => name).join(", ")}`);
    for (const check of CHECKS) {
        if (chosen.length === 0 || chosen.includes(check.name)) await check();
    }
    finishTest("shopkeeper", TestEnd.WhenIdle);
}

main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
});
