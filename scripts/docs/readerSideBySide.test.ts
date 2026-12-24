import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {CellAspectRatio} from "../../src/backends/cells";
import type {Entity} from "../../src/engine/core";
import {Key, PointerKind} from "../../src/engine/input";
import {LocalPosition, LocalRotation} from "../../src/engine/translation";
import {UiFocus, UiScroll} from "../../src/engine/ui";
import {WorldAction} from "../../docs/scripts/live/components";
import {ENABLED_ENTITIES} from "../../docs/scripts/live/sceneView";
import type {SceneView} from "../../docs/scripts/live/sceneView";
import {screenRectOf} from "../../docs/scripts/look/screenRect";
import {stopExampleWorlds} from "./exampleRun";
import {drawTextOnPixels} from "./testing/drawnTextBand";
import {runReader} from "./testing/readerRun";
import type {ReaderRunOptions} from "./testing/readerRun";
import {WorldRun} from "./testing/worldRun";

afterEach(stopExampleWorlds);

const WIDE: ReaderRunOptions = {columns: 120, rows: 45};
const PHONE: ReaderRunOptions = {columns: 40, rows: 38};
const TOWER = 0;
const TEXT = 0;
const PIXELS = 1;
const RUN_TIMEOUT_MS = 60_000;
const TICKS_BEFORE_THE_THROW = 60;
const TICKS_AFTER_THE_THROW = 140;
const TICKS_OF_A_GLIDE = 20;
const TICKS_WATCHED = 30;
const GRIP_PX = 44;
const PHONE_COLUMN_PX = 10;
const HALF = 0.5;
const ON_THE_TOWER: readonly [across: number, down: number] = [0.47, 0.5];
const PLACES_TO_CLICK: readonly (readonly [across: number, down: number])[] = [[0.1, 0.2], [0.33, 0.6], [0.46, 0.41], [0.58, 0.37], [0.71, 0.52], [0.93, 0.13]];

async function openTower(options: ReaderRunOptions = WIDE, more = ""): Promise<WorldRun> {
    const run = new WorldRun(await runReader("pixels", {...options, query: `page=guides/physics${more}`, prepare: drawTextOnPixels}));
    await run.seeWorld(TOWER);
    return run;
}

function viewsOf(run: WorldRun): readonly SceneView[] {
    return run.world(TOWER).run!.views;
}

function edgesOf(run: WorldRun): readonly number[] {
    return run.world(TOWER).sides!.edges;
}

function placeOf({child: {entityManager}}: SceneView, body: Entity): readonly (number | undefined)[] {
    const {x, y, z} = entityManager.getComponent<LocalPosition>(body, LocalPosition)!, turned = entityManager.getComponent<LocalRotation>(body, LocalRotation);
    return [x, y, z, turned?.x, turned?.y, turned?.z, turned?.w];
}

function placesOf(run: WorldRun): readonly (readonly (readonly (number | undefined)[])[])[] {
    return viewsOf(run).map(view => view.entitiesWith("PhysicsBody", ENABLED_ENTITIES).map(body => placeOf(view, body)));
}

function ticksOf(run: WorldRun): readonly number[] {
    return viewsOf(run).map(({child}) => child.time.tickCount);
}

describe("the drawings side by side", () => {
    test("start together and stay equal through 200 ticks and a throw", async () => {
        const run = await openTower();
        expect(viewsOf(run).length).toBe(2);
        await run.run(TICKS_BEFORE_THE_THROW);
        const before = placesOf(run)[TEXT].length;
        await run.clickIn(TOWER, ...ON_THE_TOWER);
        await run.run(TICKS_AFTER_THE_THROW);
        const [text, pixels] = placesOf(run), [textTicks, pixelTicks] = ticksOf(run);
        expect(textTicks).toBeGreaterThan(TICKS_BEFORE_THE_THROW + TICKS_AFTER_THE_THROW);
        expect(textTicks).toBe(pixelTicks);
        expect(text.length).toBe(before + 1);
        expect(text).toEqual(pixels);
    }, RUN_TIMEOUT_MS);

    test("stay equal while one of them is hidden", async () => {
        const run = await openTower();
        await run.pressButton(TOWER, WorldAction.ShowDrawing, "pixels");
        await run.run(TICKS_OF_A_GLIDE);
        expect(viewsOf(run)[TEXT].hosted.frames.hidden).toBe(true);
        const framesBefore = viewsOf(run)[TEXT].hosted.frames.frameNumber, before = placesOf(run)[TEXT].length;
        await run.see(run.world(TOWER).place!.surface);
        await run.clickIn(TOWER, ...ON_THE_TOWER);
        await run.run(TICKS_AFTER_THE_THROW);
        const [text, pixels] = placesOf(run), [textTicks, pixelTicks] = ticksOf(run);
        expect(textTicks).toBe(pixelTicks);
        expect(text.length).toBe(before + 1);
        expect(text).toEqual(pixels);
        expect(viewsOf(run)[TEXT].hosted.frames.frameNumber).toBe(framesBefore);
    }, RUN_TIMEOUT_MS);

    test("both throw at the point of the click", async () => {
        const run = await openTower(), before = placesOf(run)[TEXT].length;
        for (const [across, down] of PLACES_TO_CLICK) {
            await run.clickIn(TOWER, across, down);
            const [text, pixels] = placesOf(run);
            expect(text).toEqual(pixels);
        }
        expect(placesOf(run)[TEXT].length).toBe(before + PLACES_TO_CLICK.length);
        expect(run.world(TOWER).canBeReset).toBe(true);
    }, RUN_TIMEOUT_MS);

    test("the text is drawn in the shape of its letters, so that the picture goes on across the border", async () => {
        const run = await openTower(), text = viewsOf(run)[TEXT], {screenUnit} = text.hosted.frames;
        const [camera] = text.entitiesWith("Camera", ENABLED_ENTITIES);
        expect(text.child.entityManager.getComponent<CellAspectRatio>(camera, CellAspectRatio)!.value).toBeCloseTo(screenUnit!.y / screenUnit!.x, 4);
    }, RUN_TIMEOUT_MS);

    test("a button gives one the whole width, and gives it back", async () => {
        const run = await openTower();
        expect(edgesOf(run)).toEqual([0, 0.5, 1]);
        await run.pressButton(TOWER, WorldAction.ShowDrawing, "text");
        await run.run(TICKS_OF_A_GLIDE);
        expect(edgesOf(run)).toEqual([0, 1, 1]);
        await run.pressButton(TOWER, WorldAction.ShowDrawing, "pixels");
        await run.run(TICKS_OF_A_GLIDE);
        expect(edgesOf(run)).toEqual([0, 0, 1]);
        await run.pressButton(TOWER, WorldAction.ShowDrawing, "pixels");
        await run.run(TICKS_OF_A_GLIDE);
        expect(edgesOf(run)).toEqual([0, 0.5, 1]);
        expect(run.buttonOf(TOWER, WorldAction.ShowDrawing, "3D")).toBe(undefined);
    }, RUN_TIMEOUT_MS);

    test("the divider follows the pointer and the keys", async () => {
        const run = await openTower(), [divider] = run.world(TOWER).place!.dividers;
        const {width} = screenRectOf(run.reading.world, run.world(TOWER).place!.surface);
        await run.slide(divider.entity, width * 0.2);
        expect(edgesOf(run)[1]).toBeCloseTo(0.7);
        expect(run.world(TOWER).canBeReset).toBe(false);
        run.reading.world.resources.get(UiFocus).focus(divider.entity);
        await run.press(Key.Left);
        expect(edgesOf(run)[1]).toBeCloseTo(0.65);
        await run.press(Key.Right);
        await run.press(Key.Right);
        expect(edgesOf(run)[1]).toBeCloseTo(0.75);
        await run.slide(divider.entity, width);
        expect(edgesOf(run)[1]).toBe(1);
        await run.slide(divider.entity, -width * 0.5);
        expect(edgesOf(run)[1]).toBeCloseTo(0.5);
    }, RUN_TIMEOUT_MS);

    test("another window size keeps the divider and the worlds", async () => {
        const run = await openTower(), [divider] = run.world(TOWER).place!.dividers, children = viewsOf(run).map(({child}) => child);
        await run.slide(divider.entity, 10);
        const edge = edgesOf(run)[1];
        run.resize({width: 900, height: 800});
        await run.run(TICKS_WATCHED);
        expect(viewsOf(run).map(({child}) => child)).toEqual(children);
        expect(edgesOf(run)[1]).toBe(edge);
        const surface = screenRectOf(run.reading.world, run.world(TOWER).place!.surface), moved = screenRectOf(run.reading.world, run.world(TOWER).place!.dividers[0].entity);
        expect(moved.x + moved.width * HALF).toBeCloseTo(surface.x + surface.width * edge, 1);
    }, RUN_TIMEOUT_MS);

    test("Reset starts all of them again", async () => {
        const run = await openTower();
        await run.clickIn(TOWER, ...ON_THE_TOWER);
        await run.run(TICKS_WATCHED);
        await run.pressButton(TOWER, WorldAction.Reset);
        await run.seeWorld(TOWER);
        await run.run(TICKS_WATCHED);
        const [text, pixels] = placesOf(run), [textTicks, pixelTicks] = ticksOf(run);
        expect(textTicks).toBe(pixelTicks);
        expect(text).toEqual(pixels);
        expect(run.world(TOWER).canBeReset).toBe(false);
    }, RUN_TIMEOUT_MS);
});

describe("the drawings side by side on a phone", () => {
    test("the grip is large enough for a finger, a swipe up on it scrolls and a drag moves it", async () => {
        const run = await openTower(PHONE), [divider] = run.world(TOWER).place!.dividers, {world, shown} = run.reading;
        expect(screenRectOf(world, divider.entity).width * PHONE_COLUMN_PX).toBeGreaterThan(GRIP_PX - 1);
        const scroll = (): number => run.reading.component(shown.scroller, UiScroll).scrollY, before = scroll();
        await run.slide(divider.entity, -8, PointerKind.Touch);
        const moved = edgesOf(run)[1];
        expect(moved).toBeLessThan(0.4);
        expect(scroll()).toBe(before);
        await run.swipeUp(divider.entity, 5);
        expect(scroll()).toBeGreaterThan(before + 2);
        expect(edgesOf(run)[1]).toBe(moved);
    }, RUN_TIMEOUT_MS);
});

describe("a reader who wants less motion", () => {
    test("sees all drawings stand still until one is touched, and no glide", async () => {
        const run = await openTower(WIDE, "&motion=reduced"), before = ticksOf(run);
        expect(before[TEXT]).toBe(before[PIXELS]);
        await run.run(TICKS_WATCHED);
        expect(ticksOf(run)).toEqual(before);
        const button = run.buttonOf(TOWER, WorldAction.ShowDrawing, "text")!;
        await run.see(button);
        run.reading.click(button);
        await run.run(1);
        expect(edgesOf(run)).toEqual([0, 1, 1]);
        await run.run(TICKS_WATCHED);
        const [text, pixels] = ticksOf(run);
        expect(text).toBeGreaterThan(before[TEXT]);
        expect(text).toBe(pixels);
    }, RUN_TIMEOUT_MS);
});
