import {App, EntityQuery} from "../../src/engine/core";
import type {Component, DebugWorld, Entity} from "../../src/engine/core";
import {readFileSync} from "fs";
import {AUDIO_CHANNEL_NAME, readAudioCommand} from "../../src/engine/audio";
import {HostCommandReader, HostCommands} from "../../src/engine/hostCommands";
import {GamepadButton, Input, Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {Sprite} from "../../src/engine/rendering/2d";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {MemoryHostCommandPlayer} from "../../src/engine/testing/memoryHostCommandPlayer";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {UiInteractable, UiListSelection, UiNumberField, UiOffset, UiRect, UiText} from "../../src/engine/ui";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalScreen} from "../support/terminalScreen";
import {SHOPKEEPER_PROJECT, startCellsDemo} from "../support/demoProjects";
import {Customer, ShelfItem, ShopDaySummary, ShopSalePopup, ShopUi} from "../../demo/shopkeeper/scripts/components";
import {SHOP_DOCUMENT, SHOP_RECORD_DOCUMENT} from "../../demo/shopkeeper/scripts/shopSave";
import {ShopConfig, ShopPhase, ShopState} from "../../demo/shopkeeper/generated/config";

const SEED = 20261209;
const FRAME_MS = 1000 / 60;
const SIZE = {columns: 80, rows: 24};
const MAX_WAIT_FRAMES = 1200;
const KEY_FRAMES = 2;
const POTION = 0;
const BREAD = 1;
const LANTERN = 3;
const LOW_OFFER_GOLD = 5;
const HIGHEST_PRICE_GOLD = 14;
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

interface Shop {
    readonly world: DebugWorld;
    readonly screen: TerminalScreen;
    step(frames?: number): void;
    state(): ShopState;
    shopUi(): ShopUi;
    tap(key: Key): void;
    tapPad(button: GamepadButton): void;
    click(button: Entity): void;
    waitFor(phase: ShopPhase): boolean;
    customer(): Customer | undefined;
}

async function openShop(store: MemorySaveDataStore): Promise<Shop> {
    const platform = new MemoryPlatform({fileSource: nodePlatform().files});
    const terminal = new MemoryTerminal(SIZE);
    const screen = new TerminalScreen(SIZE.columns, SIZE.rows);
    const world = new App({platform}).createDebugWorld();
    world.resources.insert(await SaveData.open(store));
    world.resources.insert(new Random(SEED));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SHOPKEEPER_PROJECT);
    const input = world.resources.getOrCreate(Input);
    input.enqueue({type: "gamepadConnected", pad: PAD, id: PAD_ID, standardMapping: STANDARD_MAPPING});
    const customers = new EntityQuery(world, [Customer]);
    const shopUis = new EntityQuery(world, [ShopUi]);
    const step = (frames = 1) => {
        for (let frame = 0; frame < frames; frame++) {
            const before = terminal.length;
            world.step(FRAME_MS);
            screen.write(terminal.text().slice(before));
        }
    };
    const state = () => world.resources.get(ShopState);
    return {
        world, screen, step, state,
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
            const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
            input.enqueue({type: "pointerMove", x, y, ...NO_MODIFIERS});
            input.enqueue({type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            step(KEY_FRAMES);
            input.enqueue({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
            step(KEY_FRAMES);
        },
        waitFor: phase => {
            for (let frame = 0; frame < MAX_WAIT_FRAMES && state().phase !== phase; frame++) step();
            step(KEY_FRAMES);
            return state().phase === phase;
        },
        customer: () => {
            let found: Customer | undefined;
            customers.stream({read: {customer: Customer}}).forEach(({customer}) => {
                if (!customer.leaving) found = customer as Customer;
            });
            return found;
        },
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

function playsOf(player: MemoryHostCommandPlayer, soundFile: string): number {
    const sound = new Uint8Array(readFileSync(soundFile));
    const reader = new HostCommandReader(), soundClips = new Set<number>();
    let plays = 0;
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) {
            if (reader.channel !== AUDIO_CHANNEL_NAME) continue;
            const command = readAudioCommand(reader);
            if (command.kind === "loadClip" && sameBytes(new Uint8Array(command.bytes), sound)) soundClips.add(command.clip);
            else if (command.kind === "play" && soundClips.has(command.clip)) plays++;
        }
    }
    return plays;
}

function refuseUntil(shop: Shop, phase: ShopPhase): void {
    while (shop.state().phase !== phase && shop.waitFor(ShopPhase.Haggling)) shop.tap(Key.R);
    shop.waitFor(phase);
}

async function main(): Promise<void> {
    const store = new MemorySaveDataStore();
    const shop = await openShop(store);
    const config = shop.world.resources.get(ShopConfig);

    expect(shop.waitFor(ShopPhase.Haggling), "the first customer walks to the counter");
    expect(shop.screen.text().includes(`Rent tonight ${FIRST_RENT_GOLD}g`) && shop.screen.text().includes(`Deed ${STARTING_GOLD}/${config.deedGold}g`) && shop.screen.text().includes("Patience"), "the HUD shows the rent and the deed progress and the dialogue opens at 80x24");
    expect(shop.screen.text().includes(`${config.customerKinds[shop.customer()!.kind].name}: "`), "the dialogue names the customer's kind");
    expect(shop.screen.text().includes("S sell  A ask (-/+)  R refuse") && shop.screen.text().includes("│ - │") && shop.screen.text().includes("│ + │") && shop.screen.text().includes("│ No │"), "the dialogue shows the step buttons and the key hints at 80x24");

    const askField = component(shop, shop.shopUi().ask, UiNumberField);
    const stepGold = config.haggle.askStepGold;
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

    refuseUntil(shop, ShopPhase.DayOver);
    const goldAfterRent = shop.state().gold;
    expect(shop.state().rentPaid === FIRST_RENT_GOLD && shop.screen.text().includes("Day 1 is over"), "closing pays the rent and shows the day summary");
    expect(shop.screen.text().includes("Profit: ") && shop.screen.text().includes(`Deed: ${goldAfterRent}/${config.deedGold}g`), "the day summary shows the profit and the deed progress");
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();

    const reopened = await openShop(store);
    const reopenedAudio = new MemoryHostCommandPlayer();
    reopened.world.resources.getOrCreate(HostCommands).player = reopenedAudio;
    reopened.step(KEY_FRAMES);
    expect(reopened.state().phase === ShopPhase.DayOver && reopened.state().gold === goldAfterRent && reopened.state().stock[LANTERN] === config.shelfCapacity, "a closed day is restored from the save with its gold and stock");
    expect(reopened.screen.text().includes("Day 1 is over"), "the restored closed day shows its summary again");
    reopened.tap(Key.Enter);
    expect(reopened.state().day === 2 && reopened.state().phase !== ShopPhase.DayOver, "Enter on the summary opens the next day");

    reopened.state().gold = NO_GOLD;
    refuseUntil(reopened, ShopPhase.Bankrupt);
    await reopened.world.resources.get(SaveData).flush();
    expect(reopened.screen.text().includes("bankrupt") && !store.texts.has(SHOP_DOCUMENT.key), "missing the rent bankrupts the shop and forgets the save");
    reopened.tapPad(GamepadButton.Start);
    expect(reopened.state().day === 1 && reopened.state().gold === STARTING_GOLD && new EntityQuery(reopened.world, [ShopDaySummary]).entityCountIncludingDisabled() === 0, "the pad's Start confirms the summary, and starting over reloads the starting state");

    reopened.state().gold = config.deedGold + FIRST_RENT_GOLD;
    refuseUntil(reopened, ShopPhase.Won);
    await reopened.world.resources.get(SaveData).flush();
    expect(reopened.state().phase === ShopPhase.Won && reopened.state().gold === NO_GOLD && !store.texts.has(SHOP_DOCUMENT.key), "reaching the deed's price after rent buys the deed, wins the run and forgets the shop save");
    expect(reopened.screen.text().includes("the shop is yours") && reopened.screen.text().includes("in 1 day.") && reopened.screen.text().includes("New best!"), "the win summary shows the days taken and a new best");
    expect(reopened.state().bestDays === FIRST_DAY && store.texts.has(SHOP_RECORD_DOCUMENT.key), "the best days are saved as a record");
    expect(playsOf(reopenedAudio, DEED_SOUND_FILE) === 1, "buying the deed plays the deed sound");
    reopened.tapPad(GamepadButton.South);
    expect(reopened.state().day === 1 && reopened.state().phase !== ShopPhase.Won && reopened.state().bestDays === FIRST_DAY, "the pad's South confirms the win summary, and starting over keeps the record");
    expect(reopened.screen.text().includes("Best 1 day"), "the HUD shows the record");
    reopened.world.stop();

    const afterWin = await openShop(store);
    afterWin.step(KEY_FRAMES);
    expect(afterWin.state().bestDays === FIRST_DAY && afterWin.state().day === 1, "a reopened world restores the record and starts a fresh shop");
    afterWin.state().gold = NO_GOLD;
    refuseUntil(afterWin, ShopPhase.Bankrupt);
    afterWin.tap(Key.Enter);
    await afterWin.world.resources.get(SaveData).flush();
    expect(afterWin.state().bestDays === FIRST_DAY && store.texts.has(SHOP_RECORD_DOCUMENT.key), "the record survives a bankruptcy");
    afterWin.world.stop();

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
