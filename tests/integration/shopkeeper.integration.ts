import {App, EntityQuery} from "../../src/engine/core";
import type {Component, DebugWorld, Entity} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {Sprite} from "../../src/engine/rendering/2d";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {UiInteractable, UiListSelection, UiNumberField} from "../../src/engine/ui";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalScreen} from "../support/terminalScreen";
import {SHOPKEEPER_PROJECT, startCellsDemo} from "../support/demoProjects";
import {Customer, ShelfItem, ShopDaySummary, ShopUi} from "../../demo/shopkeeper/scripts/components";
import {SHOP_DOCUMENT} from "../../demo/shopkeeper/scripts/shopSave";
import {ShopConfig, ShopPhase, ShopState} from "../../demo/shopkeeper/generated/config";

const SEED = 20261209;
const FRAME_MS = 1000 / 60;
const SIZE = {columns: 80, rows: 24};
const MAX_WAIT_FRAMES = 1200;
const KEY_FRAMES = 2;
const POTION = 0;
const LANTERN = 3;
const LOW_OFFER_GOLD = 5;
const HIGHEST_PRICE_GOLD = 14;
const TWO_TRIES = 2;
const ONE_TRY = 1;
const STEEP_ASK_GOLD = 20;
const RAISED_OFFER_GOLD = 10;
const FAIR_ASK_GOLD = 13;
const OUTRAGEOUS_ASK_GOLD = 999;
const STARTING_GOLD = 40;
const FIRST_RENT_GOLD = 12;
const NO_GOLD = 0;
const SHOWN = 1;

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

function refuseUntil(shop: Shop, phase: ShopPhase): void {
    while (shop.state().phase !== phase && shop.waitFor(ShopPhase.Haggling)) shop.tap(Key.R);
    shop.waitFor(phase);
}

async function main(): Promise<void> {
    const store = new MemorySaveDataStore();
    const shop = await openShop(store);
    const config = shop.world.resources.get(ShopConfig);

    expect(shop.waitFor(ShopPhase.Haggling), "the first customer walks to the counter");
    expect(shop.screen.text().includes("Rent tonight 12g") && shop.screen.text().includes("Patience"), "the HUD shows the rent and the dialogue opens at 80x24");

    const haggled = setCustomer(shop, POTION, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    ask(shop, STEEP_ASK_GOLD);
    expect(shop.state().phase === ShopPhase.Haggling && haggled.patience === ONE_TRY && haggled.offer === RAISED_OFFER_GOLD, "a steep ask costs patience and the customer raises the offer halfway to their limit");
    expect(shop.screen.text().includes(`could do ${RAISED_OFFER_GOLD}g`), "the raised offer is spoken in the dialogue");
    ask(shop, FAIR_ASK_GOLD);
    expect(shop.state().gold === STARTING_GOLD + FAIR_ASK_GOLD && shop.state().stock[POTION] === 1, "an ask within the limit sells at the asked price");

    expect(shop.waitFor(ShopPhase.Haggling), "the next customer arrives");
    setCustomer(shop, LANTERN, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, TWO_TRIES);
    expect(component(shop, shop.shopUi().sellButton, UiInteractable).disabled, "selling is disabled when the shelf is empty");
    shop.tap(Key.S);
    expect(shop.state().phase === ShopPhase.Haggling, "the sell key does nothing for an item that is not in stock");
    shop.tap(Key.R);
    expect(shop.state().ledger.at(-1) === "Missed a sale: no Lantern on the shelf.", "sending the customer away logs the missed sale");

    expect(shop.waitFor(ShopPhase.Haggling), "a third customer arrives");
    const goldBeforeWalkOut = shop.state().gold;
    setCustomer(shop, POTION, LOW_OFFER_GOLD, HIGHEST_PRICE_GOLD, ONE_TRY);
    ask(shop, OUTRAGEOUS_ASK_GOLD);
    expect(shop.state().phase === ShopPhase.Leaving && shop.state().gold === goldBeforeWalkOut, "running out of patience walks the customer out without a sale");

    component(shop, shop.shopUi().stock, UiListSelection).selected = [LANTERN];
    for (let bought = 0; bought <= config.shelfCapacity; bought++) shop.tap(Key.B);
    expect(shop.state().stock[LANTERN] === config.shelfCapacity && shop.state().message.includes("shelf is full"), "restocking stops at the shelf capacity");
    expect(shownLanternSlots(shop) === config.shelfCapacity, "the shelf shows one icon per item in stock");

    refuseUntil(shop, ShopPhase.DayOver);
    const goldAfterRent = shop.state().gold;
    expect(shop.state().rentPaid === FIRST_RENT_GOLD && shop.screen.text().includes("Day 1 is over"), "closing pays the rent and shows the day summary");
    await shop.world.resources.get(SaveData).flush();
    shop.world.stop();

    const reopened = await openShop(store);
    reopened.step(KEY_FRAMES);
    expect(reopened.state().phase === ShopPhase.DayOver && reopened.state().gold === goldAfterRent && reopened.state().stock[LANTERN] === config.shelfCapacity, "a closed day is restored from the save with its gold and stock");
    expect(reopened.screen.text().includes("Day 1 is over"), "the restored closed day shows its summary again");
    reopened.tap(Key.Enter);
    expect(reopened.state().day === 2 && reopened.state().phase !== ShopPhase.DayOver, "Enter on the summary opens the next day");

    reopened.state().gold = NO_GOLD;
    refuseUntil(reopened, ShopPhase.Bankrupt);
    await reopened.world.resources.get(SaveData).flush();
    expect(reopened.screen.text().includes("bankrupt") && !store.texts.has(SHOP_DOCUMENT.key), "missing the rent bankrupts the shop and forgets the save");
    reopened.tap(Key.Enter);
    expect(reopened.state().day === 1 && reopened.state().gold === STARTING_GOLD && new EntityQuery(reopened.world, [ShopDaySummary]).entityCountIncludingDisabled() === 0, "starting over reloads the starting state");
    reopened.world.stop();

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
