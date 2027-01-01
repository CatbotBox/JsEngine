import {App, EntityQuery} from "../../src/engine/core";
import type {DebugWorld} from "../../src/engine/core";
import {QueryAccessRecorder} from "../../src/engine/core/systemIntrospection";
import {unorderedSystems} from "../../src/engine/core/unorderedSystems";
import {SpriteAnimator} from "../../src/engine/animation";
import {Input, Key} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {Color} from "../../src/engine/rendering";
import {Sprite} from "../../src/engine/rendering/2d";
import {MemorySaveDataStore, SaveData} from "../../src/engine/saveData";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {Children, Parent} from "../../src/engine/translation";
import {NOT_IN_TREE, UiImage, UiRect, UiTreeIndex} from "../../src/engine/ui";
import {MemoryPixelPresenter} from "../../src/backends/pixels";
import {nodePlatform} from "../../src/hosts/terminal";
import {pendingWorkSettled} from "../support/demoFrameHashScripts";
import {SHOPKEEPER_PROJECT, startPixelsDemo} from "../support/demoProjects";
import {expect, finishTest, log, recordConsole} from "../support/integrationReport";
import {BoardSide, Customer, DaylightSurface, ShopBoard, ShopDaylight, ShopDoor, Shopkeeper} from "../../demo/shopkeeper/scripts/components";
import {CustomerClip} from "../../demo/shopkeeper/scripts/look/customerClips";
import {customersPerDayOf} from "../../demo/shopkeeper/scripts/shopEvents";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../../demo/shopkeeper/generated/resources";
import type {Visit} from "../../demo/shopkeeper/generated/resources";

const SIZE = {widthPx: 640, heightPx: 360};
const SEED = 7;
const FRAME_MS = 1000 / 60;
const TITLE_FRAMES = 60;
const KEY_FRAMES = 3;
const SETTLE_FRAMES = 20;
const DUSK_FRAMES = 240;
const MAX_WAIT_FRAMES = 1200;
const FRAMES_BETWEEN_ORDER_CHECKS = 60;
const NO_WIDTH = 0;
const ROUNDING_UNITS = 0.2;
const UNITS_PER_ROW = 2;
const SHOWN_FAULTS = 5;
const LEAST_GOLD = 1;
const LAST_TRY = 1;
const LAST_CUSTOMER = 1;
const SHOP_BOARDS = 5;
const NO_MODIFIERS = {ctrl: false, shift: false, alt: false, meta: false};

recordConsole();

function near(value: number, expected: number): boolean {
    return Math.abs(value - expected) < ROUNDING_UNITS;
}

class LookDriver {
    public readonly faults: string[] = [];
    public readonly boardsSeen = new Set<string>();
    public readonly doorClips = new Set<string>();
    public readonly customerClips = new Set<string>();
    public readonly shopkeeperClips = new Set<string>();
    public readonly unorderedPairs = new Set<string>();
    private readonly _boards: EntityQuery;
    private readonly _doors: EntityQuery;
    private readonly _customers: EntityQuery;
    private readonly _shopkeepers: EntityQuery;
    private _frame = 0;

    public constructor(public readonly world: DebugWorld, private readonly _presenter: MemoryPixelPresenter, private readonly _recorder: QueryAccessRecorder) {
        this._boards = new EntityQuery(world, [ShopBoard, UiImage, UiRect, Parent]);
        this._doors = new EntityQuery(world, [ShopDoor, SpriteAnimator]);
        this._customers = new EntityQuery(world, [Customer, SpriteAnimator]);
        this._shopkeepers = new EntityQuery(world, [Shopkeeper, SpriteAnimator]);
    }

    public get state(): ShopState {
        return this.world.resources.get(ShopState);
    }

    public async step(frames: number): Promise<void> {
        for (let i = 0; i < frames; i++) {
            await pendingWorkSettled();
            this.world.step(FRAME_MS);
            this._presenter.frames.length = 0;
            this._frame++;
            this.checkBoards();
            this.noteClips(this._doors, this.doorClips);
            this.noteClips(this._customers, this.customerClips);
            this.noteClips(this._shopkeepers, this.shopkeeperClips);
            if (this._frame % FRAMES_BETWEEN_ORDER_CHECKS === 0) this.noteUnorderedPairs();
        }
    }

    public async tap(key: Key): Promise<void> {
        const input = this.world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        await this.step(KEY_FRAMES);
        input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        await this.step(KEY_FRAMES);
    }

    public async runUntil(phase: ShopPhase): Promise<boolean> {
        for (let i = 0; i < MAX_WAIT_FRAMES && this.state.phase !== phase; i++) await this.step(1);
        return this.state.phase === phase;
    }

    public surface(wanted: DaylightSurface): {readonly tint: Color; readonly opacity: number} {
        let light = {tint: Color.BLACK, opacity: 0};
        new EntityQuery(this.world, [ShopDaylight, Sprite]).stream({read: {daylight: ShopDaylight, sprite: Sprite}}).consume(({daylight, sprite}) => {
            if (daylight.surface === wanted) light = {tint: sprite.tint, opacity: sprite.opacity};
        });
        return light;
    }

    public noteUnorderedPairs(): void {
        for (const {first, second} of unorderedSystems(this.world, this._recorder)) this.unorderedPairs.add(`${first.constructor.name} before ${second.constructor.name}`);
    }

    private noteClips(query: EntityQuery, clips: Set<string>): void {
        query.stream({read: {animator: SpriteAnimator}}).consume(({animator}) => {
            clips.add(animator.clip);
        });
    }

    private checkBoards(): void {
        const entities = this.world.entityManager, drawn = this.world.resources.get(UiTreeIndex);
        this._boards.stream({read: {board: ShopBoard, parent: Parent, image: UiImage, rect: UiRect}}, {includeEntity: true}).consume(({entity, board: {side}, parent, image: {image}, rect}) => {
            const host = entities.getComponent<UiRect>(parent.entity, UiRect), name = entities.nameOf(parent.entity) ?? "";
            if (host === undefined || host.width <= NO_WIDTH || drawn.indexOf(parent.entity) === NOT_IN_TREE) return;
            this.boardsSeen.add(name);
            const siblings = entities.getComponent<Children>(parent.entity, Children), firstContent = siblings?.children.findIndex(child => !entities.hasComponent(child, ShopBoard)) ?? NOT_IN_TREE;
            const inFront = firstContent !== NOT_IN_TREE && (siblings?.indexOf(entity) ?? NOT_IN_TREE) > firstContent;
            const across = side === BoardSide.Top || side === BoardSide.Bottom;
            const left = side === BoardSide.Right ? host.x + host.width - rect.width : host.x;
            const top = across ? side === BoardSide.Top ? host.y : host.y + host.height - rect.height : host.y + (host.height - rect.height) / 2;
            const spans = across ? near(rect.width, host.width) : rect.height < host.height;
            const drawnToSize = image !== undefined && near(image.widthUnits, rect.width) && near(image.heightUnits, rect.height * UNITS_PER_ROW);
            if (inFront || !spans || !near(rect.x, left) || !near(rect.y, top) || !drawnToSize) this.faults.push(`frame ${this._frame}: ${name} ${side}`);
        });
    }
}

async function startLook(): Promise<LookDriver> {
    const host = nodePlatform(), world = new App({platform: new MemoryPlatform({fileSource: host.files, inflate: host.inflate})}).createDebugWorld(), presenter = new MemoryPixelPresenter(SIZE), recorder = new QueryAccessRecorder(world);
    recorder.attach();
    world.resources.insert(await SaveData.open(new MemorySaveDataStore()));
    world.resources.insert(new Random(SEED));
    await startPixelsDemo(world, presenter, SHOPKEEPER_PROJECT);
    const driver = new LookDriver(world, presenter, recorder);
    await driver.step(TITLE_FRAMES);
    return driver;
}

function currentVisit(state: ShopState): Visit {
    if (state.customer === undefined) throw new Error("no customer is visiting the shop");
    return state.customer.visit;
}

async function checkDayLooks(): Promise<void> {
    log("--- a day in the shop: door, people, light and panels");
    const driver = await startLook(), {world, state} = driver, config = world.resources.get(ShopConfig);
    await driver.tap(Key.Enter);
    expect(await driver.runUntil(ShopPhase.Haggling), "the first customer reaches the counter");
    expect(driver.doorClips.has("open") && driver.customerClips.has(CustomerClip.Walk) && driver.customerClips.has(CustomerClip.Idle), "the door opens for a customer, who walks in and waits");
    const morning = driver.surface(DaylightSurface.Room), morningLamp = driver.surface(DaylightSurface.Lamp).opacity;
    await driver.tap(Key.Escape);
    await driver.step(SETTLE_FRAMES);
    await driver.tap(Key.Escape);
    await driver.tap(Key.S);
    await driver.step(SETTLE_FRAMES);
    expect(driver.customerClips.has(CustomerClip.LeaveHappy) && driver.shopkeeperClips.has("sale"), "after a sale the customer leaves happy and the shopkeeper is pleased");

    expect(await driver.runUntil(ShopPhase.Haggling), "the next customer reaches the counter");
    Object.assign(currentVisit(state), {patience: LAST_TRY, limit: LEAST_GOLD, offer: LEAST_GOLD});
    state.customersServed = customersPerDayOf(config, world.resources.get(ShopPeople), state) - LAST_CUSTOMER;
    await driver.tap(Key.Equal);
    await driver.tap(Key.A);
    await driver.step(SETTLE_FRAMES);
    expect(driver.customerClips.has(CustomerClip.Angry) && driver.shopkeeperClips.has("shocked"), "asking too much on the last try makes the customer shake with anger and shocks the shopkeeper");
    expect(await driver.runUntil(ShopPhase.DayOver), "the day ends after its last customer");
    expect(driver.customerClips.has(CustomerClip.LeaveAngry), "the angry customer storms out");
    await driver.step(DUSK_FRAMES);
    expect(driver.surface(DaylightSurface.Room).tint !== morning.tint && driver.surface(DaylightSurface.Lamp).opacity > morningLamp, "by closing time the room is darker and the lamp is lit");
    expect(driver.boardsSeen.size >= SHOP_BOARDS && driver.boardsSeen.has("daySummaryDialog") && driver.boardsSeen.has("pausePanel"), `the panels have their boards (${[...driver.boardsSeen].join(", ")})`);
    expect(driver.faults.length === 0, `every board fits its panel, behind its content, on every frame${driver.faults.length === 0 ? "" : ` (${driver.faults.length} faults: ${driver.faults.slice(0, SHOWN_FAULTS).join(", ")})`}`);
    driver.noteUnorderedPairs();
    expect(driver.unorderedPairs.size === 0, `systems that share component data all day have a stated order${[...driver.unorderedPairs].map(pair => `\n     ${pair}`).join("")}`);
    world.stop();
}

async function main(): Promise<void> {
    await checkDayLooks();
    finishTest("shopkeeper look");
}

main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
});
