import {afterAll, afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor} from "../../src/engine/core";
import {Key, NO_MODIFIERS, PointerKind} from "../../src/engine/input";
import {Camera, ScreenSize, WorldViewRect, worldViewRectInto} from "../../src/engine/rendering";
import {LocalPosition} from "../../src/engine/translation";
import {UiScroll} from "../../src/engine/ui";
import {WorldAction} from "../../docs/scripts/live/components";
import {ENABLED_ENTITIES} from "../../docs/scripts/live/sceneView";
import {screenRectOf} from "../../docs/scripts/look/screenRect";
import {mostScroll} from "../../docs/scripts/page/pagePosition";
import {ReaderShell} from "../../docs/scripts/shell/components";
import {keepExampleWorld, stopExampleWorlds} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import type {ReaderRunOptions, ScreenPoint} from "./testing/readerRun";
import {WorldRun} from "./testing/worldRun";
import type {ScreenLength} from "./testing/worldRun";

const RUN_TIMEOUT_MS = 60_000;
const FLOCK = 0;
const SHEEP = 40;
const FEWER_SHEEP = 23;
const HALF = 0.5;
const COLUMN_PX = 10;
const ROW_PX = 20;
const TICKS_TO_REBUILD = 20;
const TICKS_WATCHED = 25;
const CLICKS = 36;
const INSIDE_SCROLLBAR = 0.98;
const TICKS_BETWEEN_CLICKS = 3;
const MOVED_UNITS = 5;
const CALM_UNITS_PER_SECOND = 8;
const HALF_SHEEP = {width: 3.5, height: 2.75};
const HIDDEN_MENU = "&menu=hidden";
const HEADING = "the-order-of-systems";
const EXTREME_SPEEDS = [0, -25, 1e9];

const WIDE: ReaderRunOptions = {columns: 192, rows: 54};
const LAPTOP: ReaderRunOptions = {columns: 128, rows: 36};
const MEADOW: ReaderRunOptions = {columns: 120, rows: 28};
const NARROWER: ReaderRunOptions = {columns: 112, rows: 28};
const PHONE: ReaderRunOptions = {columns: 39, rows: 42};
const PHONE_ON_ITS_SIDE: ReaderRunOptions = {columns: 84, rows: 19};

interface Place {
    readonly x: number;
    readonly y: number;
}

interface Area extends Place {
    readonly widthUnits: number;
    readonly heightUnits: number;
}

function lengthOf({columns, rows}: ReaderRunOptions): ScreenLength {
    return {width: columns * COLUMN_PX, height: rows! * ROW_PX};
}

async function openPage(options: ReaderRunOptions, more = ""): Promise<WorldRun> {
    const run = new WorldRun(await runReader("pixels", {...options, picture: "sketch", query: `page=ideas/entities-components-systems&examples=page${more}`}));
    await run.until("the page", () => run.live.worlds[FLOCK]?.place !== undefined);
    return run;
}

async function openFlock(options: ReaderRunOptions, more = ""): Promise<WorldRun> {
    const run = await openPage(options, more);
    if (run.world(FLOCK).form === "box") await run.see(run.world(FLOCK).place!.surface);
    await run.until("the flock runs", () => run.world(FLOCK).run?.isLive === true);
    await run.until("the flock is complete", () => run.count(FLOCK, "Wandering") === SHEEP);
    await run.run(TICKS_TO_REBUILD);
    return run;
}

function placesOf(run: WorldRun, component: string): readonly Place[] {
    const {entityManager} = run.child(FLOCK);
    return run.view(FLOCK).entitiesWith(component, ENABLED_ENTITIES).map(entity => {
        const {x, y} = entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
        return {x, y};
    });
}

function areasOf(run: WorldRun, component: string): readonly Area[] {
    const view = run.view(FLOCK), type = view.registry!.byName(component)!.ctor as ComponentCtor<Component>, places = placesOf(run, component);
    return view.entitiesWith(component, ENABLED_ENTITIES).map((entity, index) => {
        const {widthUnits, heightUnits} = view.child.entityManager.getComponent(entity, type) as unknown as Area;
        return {...places[index], widthUnits, heightUnits};
    });
}

function viewOf(run: WorldRun): Area {
    const view = new WorldViewRect();
    new EntityQuery(run.child(FLOCK), [Camera, ScreenSize, LocalPosition]).stream({read: {size: ScreenSize, place: LocalPosition}}).forEach(({size, place}) => {
        worldViewRectInto(view, place.x, place.y, size.x, size.y);
    });
    const {xMin, yMin, xMax, yMax} = view;
    return {x: (xMin + xMax) * HALF, y: (yMin + yMax) * HALF, widthUnits: xMax - xMin, heightUnits: yMax - yMin};
}

function isTouching({x, y}: Place, {x: middleX, y: middleY, widthUnits, heightUnits}: Area): boolean {
    return Math.abs(x - middleX) < widthUnits * HALF + HALF_SHEEP.width && Math.abs(y - middleY) < heightUnits * HALF + HALF_SHEEP.height;
}

function sheepInView(run: WorldRun): readonly Place[] {
    const view = viewOf(run);
    return placesOf(run, "Wandering").filter(place => isTouching(place, view));
}

function onScreen(run: WorldRun, {x, y}: Place): ScreenPoint {
    const {surface} = run.world(FLOCK).place!, view = viewOf(run);
    return run.reading.pointIn(surface, HALF + (x - view.x) / view.widthUnits, HALF + (y - view.y) / view.heightUnits);
}

function fastestOf(run: WorldRun): number {
    const across = run.valuesOf(FLOCK, "Velocity", "xUnitsPerSecond") as readonly number[], down = run.valuesOf(FLOCK, "Velocity", "yUnitsPerSecond") as readonly number[];
    return Math.max(...across.map((x, index) => Math.hypot(x, down[index])));
}

async function untilCalm(run: WorldRun): Promise<void> {
    await run.until("nobody runs", () => fastestOf(run) < CALM_UNITS_PER_SECOND);
}

function pageText(run: WorldRun): ScreenPoint {
    return run.reading.middleOf(run.reading.shown.built.blocks[1].entity);
}

function scrollTop(run: WorldRun): number {
    return run.reading.component(run.reading.shown.scroller, UiScroll).scrollY;
}

function numberOf(run: WorldRun, name: string): unknown {
    const [{role}] = run.keys(name);
    return role.kind === "value" ? role.value.current : undefined;
}

function setNumber(run: WorldRun, name: string, value: number): void {
    const [{role}] = run.keys(name);
    if (role.kind === "value") role.value.change(value);
}

afterEach(stopExampleWorlds);

describe("the form of the world that belongs to a page", () => {
    test("follows the room beside the text", async () => {
        const forms = [];
        for (const [options, more] of [[WIDE, ""], [LAPTOP, ""], [LAPTOP, HIDDEN_MENU], [PHONE, ""], [PHONE_ON_ITS_SIDE, ""]] as const) forms.push((await openPage(options, more)).world(FLOCK).form);
        expect(forms).toEqual(["page", "strip", "page", "strip", "box"]);
    }, RUN_TIMEOUT_MS);

    test("changes with the window, and the numbers and the flock stay", async () => {
        const run = await openFlock(MEADOW, HIDDEN_MENU), {run: scene} = run.world(FLOCK);
        setNumber(run, "Flock.size", FEWER_SHEEP);
        await run.until("fewer sheep", () => run.count(FLOCK, "Wandering") === FEWER_SHEEP);
        for (const [options, form] of [[PHONE, "strip"], [PHONE_ON_ITS_SIDE, "box"], [MEADOW, "page"]] as const) {
            run.resize(lengthOf(options));
            await run.until(form, () => run.live.worlds[FLOCK]?.form === form);
            await run.run(TICKS_TO_REBUILD);
            expect(run.world(FLOCK).run).toBe(scene);
            expect(run.count(FLOCK, "Wandering")).toBe(FEWER_SHEEP);
            expect(numberOf(run, "Flock.size")).toBe(FEWER_SHEEP);
            expect(sheepInView(run).length).toBeGreaterThan(0);
        }
    }, RUN_TIMEOUT_MS);
});

describe("the page as a meadow", () => {
    let opened: WorldRun | undefined;
    let stopMeadow: (() => void) | undefined;

    async function meadow(): Promise<WorldRun> {
        if (opened !== undefined) return opened;
        opened = await openFlock(MEADOW, `${HIDDEN_MENU}&heading=${HEADING}`);
        stopMeadow = keepExampleWorld(opened.reading.run.world);
        return opened;
    }

    afterAll(() => stopMeadow?.());

    async function scrollTo(run: WorldRun, rows: number): Promise<void> {
        run.reading.reader.wantedRows = rows;
        await run.run(TICKS_TO_REBUILD);
    }

    test("the flock is there when the page opens at a heading", async () => {
        const run = await meadow();
        expect(scrollTop(run)).toBeGreaterThan(0);
        expect(sheepInView(run).length).toBe(SHEEP);
    }, RUN_TIMEOUT_MS);

    test("the sheep keep off the button that shows the menu", async () => {
        const run = await meadow();
        const [{menuShow}] = run.reading.shownWith(ReaderShell).map(entity => run.reading.component(entity, ReaderShell));
        const button = run.reading.middleOf(menuShow);
        const isOverButton = ({x, y, widthUnits, heightUnits}: Area): boolean => {
            const least = onScreen(run, {x: x - widthUnits * HALF, y: y - heightUnits * HALF}), most = onScreen(run, {x: x + widthUnits * HALF, y: y + heightUnits * HALF});
            return least.x < button.x && button.x < most.x && least.y < button.y && button.y < most.y;
        };
        for (const rows of [mostScroll(run.reading.world, run.reading.shown.scroller), 0]) {
            await scrollTo(run, rows);
            expect(areasOf(run, "Obstacle").filter(isOverButton).length).toBe(1);
        }
    }, RUN_TIMEOUT_MS);

    test("only a pointer that moves among the sheep startles them", async () => {
        const run = await meadow();
        const at = pageText(run);
        await untilCalm(run);
        for (let step = 0; step < TICKS_BETWEEN_CLICKS; step++) await run.hover({x: at.x + step, y: at.y});
        expect(fastestOf(run)).toBeLessThan(CALM_UNITS_PER_SECOND);
        run.reading.run.input.enqueue({type: "wheel", delta: 1, ...onScreen(run, sheepInView(run)[0]), ...NO_MODIFIERS});
        await run.run(TICKS_BETWEEN_CLICKS);
        expect(fastestOf(run)).toBeLessThan(CALM_UNITS_PER_SECOND);
        const among = onScreen(run, sheepInView(run)[0]);
        await run.hover({x: among.x + 1, y: among.y});
        expect(fastestOf(run)).toBeGreaterThan(CALM_UNITS_PER_SECOND);
    }, RUN_TIMEOUT_MS);

    test("every click among moving sheep has an effect", async () => {
        const run = await meadow();
        const view = run.view(FLOCK), pause = run.buttonOf(FLOCK, WorldAction.Pause)!;
        const least = run.reading.pointIn(run.reading.shown.scroller, 0, 0), most = run.reading.pointIn(run.reading.shown.scroller, INSIDE_SCROLLBAR, 1), button = run.reading.pointIn(pause, 0, -2);
        const canBeClicked = ({x, y}: ScreenPoint): boolean => x > least.x && y > least.y && x < most.x && y < most.y && !(x > button.x && y > button.y);
        const afraidOnes = (): string => view.entitiesWith("Afraid", ENABLED_ENTITIES).join();
        const withoutEffect = [];
        for (let click = 0; click < CLICKS; click++) {
            const places = placesOf(run, "Wandering").map(sheep => onScreen(run, sheep)).filter(canBeClicked), before = afraidOnes();
            run.reading.clickWithinTicks(places[click % places.length], click % TICKS_BETWEEN_CLICKS);
            await run.run(TICKS_BETWEEN_CLICKS);
            if (afraidOnes() === before) withoutEffect.push(click);
        }
        expect(withoutEffect).toEqual([]);
    }, RUN_TIMEOUT_MS);

    test("a paused flock stands in the part of the page that is read", async () => {
        const run = await meadow();
        await run.pressButton(FLOCK, WorldAction.Pause);
        run.reading.press(Key.End);
        await run.until("the end of the page", () => scrollTop(run) >= mostScroll(run.reading.world, run.reading.shown.scroller) - 1);
        await run.run(TICKS_TO_REBUILD);
        const standing = placesOf(run, "Wandering");
        expect(sheepInView(run).length).toBe(SHEEP);
        await run.run(TICKS_TO_REBUILD);
        expect(placesOf(run, "Wandering")).toEqual(standing);
        await run.pressButton(FLOCK, WorldAction.Pause);
        await scrollTo(run, 0);
    }, RUN_TIMEOUT_MS);

    test("the sheep keep off the text, also after the window has changed", async () => {
        const run = await meadow();
        for (const options of [MEADOW, NARROWER]) {
            run.resize(lengthOf(options));
            await run.run(TICKS_WATCHED);
            const texts = areasOf(run, "Obstacle"), code = run.reading.shown.built.blocks.find(({solid}) => solid.kind === "box")!.entity;
            expect(run.world(FLOCK).form).toBe("page");
            expect(texts.length).toBeGreaterThan(run.reading.shown.built.blocks.length);
            expect(placesOf(run, "Wandering").filter(sheep => texts.some(text => isTouching(sheep, text)))).toEqual([]);
            expect(texts.some(({x, y, heightUnits}) => Math.abs(onScreen(run, {x, y: y + heightUnits * HALF}).y - run.reading.pointIn(code, HALF, 1).y) < 1)).toBe(true);
        }
    }, RUN_TIMEOUT_MS);

    test("sheep keep a place in the field at any speed", async () => {
        const run = await meadow();
        for (const speed of EXTREME_SPEEDS) {
            setNumber(run, "Wandering.unitsPerSecond", speed);
            await run.run(TICKS_WATCHED);
            expect(placesOf(run, "Wandering").every(({x, y}) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
        }
    }, RUN_TIMEOUT_MS);
});

describe("the strip of meadow", () => {
    test("stands below the text, folds away and comes back", async () => {
        const run = await openFlock(PHONE), {shown, world} = run.reading, height = (): number => screenRectOf(world, shown.scroller).height;
        const {place} = run.world(FLOCK), before = height();
        expect(run.boxOf(shown.scroller).bottom > run.boxOf(place!.surface).top).toBe(false);
        await run.pressButton(FLOCK, WorldAction.Fold);
        const {tickCount} = run.child(FLOCK).time;
        await run.run(TICKS_WATCHED);
        expect(height()).toBeGreaterThan(before);
        expect(run.child(FLOCK).time.tickCount).toBe(tickCount);
        await run.pressButton(FLOCK, WorldAction.Fold);
        await run.run(TICKS_WATCHED);
        expect(height()).toBe(before);
        expect(run.child(FLOCK).time.tickCount).toBeGreaterThan(tickCount);
    }, RUN_TIMEOUT_MS);

    test("a finger on it scares the sheep, a tap takes the component away, and a finger on the text scrolls", async () => {
        const run = await openFlock(PHONE);
        await untilCalm(run);
        const [sheep] = sheepInView(run), at = onScreen(run, sheep);
        await run.drag(at, {x: at.x + ROW_PX * TICKS_BETWEEN_CLICKS, y: at.y}, PointerKind.Touch);
        expect(fastestOf(run)).toBeGreaterThan(CALM_UNITS_PER_SECOND);
        expect(run.count(FLOCK, "Afraid")).toBe(SHEEP);
        expect(scrollTop(run)).toBe(0);
        run.reading.tapWithinOneTick(onScreen(run, sheepInView(run)[0]));
        await run.run(TICKS_BETWEEN_CLICKS);
        expect(run.count(FLOCK, "Afraid")).toBeLessThan(SHEEP);
        await run.swipeUp(run.reading.shown.built.blocks[1].entity, MOVED_UNITS);
        expect(scrollTop(run)).toBeGreaterThan(0);
    }, RUN_TIMEOUT_MS);

    test("a number tapped low on the screen moves up, clear of the keyboard, and the strip returns after Enter", async () => {
        const run = await openFlock(PHONE), {shown} = run.reading, [key] = run.keys("Wandering.unitsPerSecond");
        await run.see(key.face);
        const middle = run.reading.middleOf(shown.scroller).y, rowsBeside = screenRectOf(run.reading.world, shown.scroller).height;
        expect(run.reading.middleOf(key.face).y).toBeGreaterThan(middle);
        run.reading.click(key.face, PointerKind.Touch);
        await run.run(TICKS_WATCHED);
        expect(run.reading.middleOf(key.face).y).toBeLessThan(middle);
        expect(screenRectOf(run.reading.world, shown.scroller).height).toBeGreaterThan(rowsBeside);
        run.reading.type(String(FEWER_SHEEP));
        run.reading.press(Key.Enter);
        await run.run(TICKS_TO_REBUILD);
        expect(numberOf(run, "Wandering.unitsPerSecond")).toBe(FEWER_SHEEP);
        expect(screenRectOf(run.reading.world, shown.scroller).height).toBe(rowsBeside);
    }, RUN_TIMEOUT_MS);
});
