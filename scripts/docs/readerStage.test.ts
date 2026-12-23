import {describe, expect, test} from "../../src/engine/testing/harness";
import {System} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Input, Key, PointerKind} from "../../src/engine/input";
import {ScreenSize} from "../../src/engine/rendering";
import {LocalPosition} from "../../src/engine/translation";
import type {MemoryPixelPresenter} from "../../src/backends/pixels";
import {UiImage, UiText} from "../../src/engine/ui";
import {UiRichText} from "../../src/engine/ui/richText";
import {paletteOf} from "../../docs/scripts/look/readerLook";
import {screenRectOf} from "../../docs/scripts/look/screenRect";
import {DirectionButton, StageAction, StageButton} from "../../docs/scripts/stage/components";
import {CLICK_MESSAGE, KEYS_MESSAGE, TOUCH_MESSAGE} from "../../docs/scripts/stage/stageTexts";
import type {PixelExampleRun} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import type {ReaderBackend, ReaderRunOptions} from "./testing/readerRun";
import {StageRun} from "./testing/stageRun";
import type {ScreenBox} from "./testing/stageRun";

const BACKENDS: readonly ReaderBackend[] = ["cells", "pixels"];
const WIDE: ReaderRunOptions = {columns: 160, rows: 45};
const PHONE: ReaderRunOptions = {columns: 36, rows: 38};
const FIRST_GAME = "start/first-game";
const FLOCK = "ideas/entities-components-systems";
const TOWER = "guides/physics";
const RUN_TIMEOUT_MS = 60_000;
const TICKS_WATCHED = 30;
const TICKS_HELD = 10;
const TICKS_OF_THE_THROW = 12;
const TICKS_OF_A_REFRESH = 15;
const PROBLEM = "the sheep are gone";
const SHEEP = 40;
const FEWER_SHEEP = 12;
const FIELD_CELLS = {columns: 80, rows: 24};
const ROUNDING_COLUMNS = 0.001;
const TOWER_CRATES = 35;
const MARK_ROOM_PX = 8;
const BALL_ROOM_PART = 0.35;
const PLAYER_RGB = [0x66, 0xcc, 0xff];
const RGBA_BYTES = 4;

type PixelTest = (red: number, green: number, blue: number) => boolean;

class ThrowingSystem extends System {
    onUpdate(): void {
        throw new Error(PROBLEM);
    }
}

async function openStage(backend: ReaderBackend, page: string, options: ReaderRunOptions = WIDE): Promise<StageRun> {
    const stage = new StageRun(await runReader(backend, {...options, query: `page=${page}`}));
    await stage.start();
    return stage;
}

function presenterOf(stage: StageRun): MemoryPixelPresenter {
    return (stage.reading.run as PixelExampleRun).presenter;
}

function placeOf(world: World, stage: StageRun): {readonly x: number, readonly y: number} {
    const {x, y} = world.entityManager.getComponent<LocalPosition>(stage.with("PlayerMovement")[0], LocalPosition)!;
    return {x, y};
}

function inPixels(stage: StageRun, {left, top, right, bottom}: ScreenBox): ScreenBox {
    const {widthPx, heightPx} = presenterOf(stage).lastFrame!, {size} = stage.reading.shown.layout, x = widthPx / size.columns, y = heightPx / size.rows;
    return {left: left * x, top: top * y, right: right * x, bottom: bottom * y};
}

function drawnBox(stage: StageRun, isDrawn: PixelTest): ScreenBox {
    const {widthPx, rgba} = presenterOf(stage).lastFrame!, {x, y, width, height} = screenRectOf(stage.reading.world, stage.slot.frame);
    const view = inPixels(stage, {left: x, top: y, right: x + width, bottom: y + height});
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let row = Math.ceil(view.top); row < Math.floor(view.bottom); row++) {
        for (let column = Math.ceil(view.left); column < Math.floor(view.right); column++) {
            const at = (row * widthPx + column) * RGBA_BYTES;
            if (!isDrawn(rgba[at], rgba[at + 1], rgba[at + 2])) continue;
            left = Math.min(left, column);
            right = Math.max(right, column + 1);
            top = Math.min(top, row);
            bottom = Math.max(bottom, row + 1);
        }
    }
    return {left, top, right, bottom};
}

function expectAround(mark: ScreenBox, drawn: ScreenBox, room: number): void {
    const gaps = [drawn.left - mark.left, drawn.top - mark.top, mark.right - drawn.right, mark.bottom - drawn.bottom];
    expect(gaps.map(gap => gap >= -1 && gap <= room)).toEqual(gaps.map(() => true));
}

for (const backend of BACKENDS) {
    describe(`the stage on ${backend}`, () => {
        for (const page of [FIRST_GAME, FLOCK, TOWER]) {
            test(`the example of ${page} runs in the place of its picture`, async () => {
                const reading = await runReader(backend, {...WIDE, query: `page=${page}`}), stage = new StageRun(reading);
                const picture = reading.shownWith(UiImage).find(entity => reading.world.entityManager.nameOf(entity) === "example picture")!;
                const before = screenRectOf(reading.world, stage.slot.frame);
                await stage.start();
                expect(stage.child.time.tickCount).toBeGreaterThan(0);
                expect(reading.world.entityManager.isEnabled(picture)).toBe(false);
                expect(screenRectOf(reading.world, stage.slot.frame)).toEqual(before);
            }, RUN_TIMEOUT_MS);
        }

        test("a click gives the keys to the example and Escape gives them back", async () => {
            const stage = await openStage(backend, FIRST_GAME), {address} = stage.reading;
            expect(stage.message).toBe(CLICK_MESSAGE);
            const start = placeOf(stage.child, stage);
            await stage.hold(Key.Right, TICKS_HELD);
            expect(placeOf(stage.child, stage)).toEqual(start);
            stage.reading.click(stage.slot.frame);
            await stage.run(1);
            expect(stage.message).toBe(KEYS_MESSAGE);
            await stage.hold(Key.Right, TICKS_HELD);
            expect(placeOf(stage.child, stage).x).toBeGreaterThan(start.x);
            await stage.hold(Key.N, 1);
            expect(stage.reading.address).toBe(address);
            stage.reading.press(Key.Escape);
            expect(stage.slot.hasKeys).toBe(false);
            expect(stage.message).toBe(CLICK_MESSAGE);
        }, RUN_TIMEOUT_MS);

        test("a click on the tower throws a ball", async () => {
            const stage = await openStage(backend, TOWER);
            expect(stage.with("Ball").length).toBe(0);
            stage.reading.click(stage.slot.frame);
            await stage.run(1);
            expect(stage.with("Ball").length).toBe(1);
        }, RUN_TIMEOUT_MS);

        test("a slider changes every entity, also the later ones, and reset takes it back", async () => {
            const stage = await openStage(backend, FLOCK), [size, , distance] = stage.slot.example.controls;
            expect(stage.with("Afraid").length).toBe(SHEEP);
            await stage.slideTo(2, 1);
            const farthest = stage.slot.example.readyOf(distance)!.range.most;
            expect(new Set(stage.valuesOf("Afraid", "distanceUnits"))).toEqual(new Set([farthest]));
            await stage.slideTo(0, 1);
            const {length} = stage.with("Afraid");
            expect(length).toBeGreaterThan(SHEEP);
            expect(length).toBe(stage.slot.example.valueOf(size));
            expect(new Set(stage.valuesOf("Afraid", "distanceUnits"))).toEqual(new Set([farthest]));
            await stage.pressButton(StageAction.ResetControl, distance.key);
            expect(new Set(stage.valuesOf("Afraid", "distanceUnits"))).toEqual(new Set([stage.slot.example.readyOf(distance)!.initial]));
            expect(stage.slot.example.isChanged(distance)).toBe(false);
        }, RUN_TIMEOUT_MS);

        test("pause stops the ticks, step makes one and start again keeps the values", async () => {
            const stage = await openStage(backend, FLOCK), [size] = stage.slot.example.controls;
            stage.slot.example.change(size, FEWER_SHEEP);
            await stage.pressButton(StageAction.PauseOrPlay);
            const {tickCount} = stage.child.time, before = stage.child;
            await stage.run(TICKS_WATCHED);
            expect(stage.child.time.tickCount).toBe(tickCount);
            await stage.pressButton(StageAction.Step);
            expect(stage.child.time.tickCount).toBe(tickCount + 1);
            await stage.pressButton(StageAction.StartAgain);
            await stage.start();
            await stage.run(TICKS_WATCHED);
            expect(stage.child === before).toBe(false);
            expect(stage.with("Afraid").length).toBe(FEWER_SHEEP);
        }, RUN_TIMEOUT_MS);

        test("slow runs at a quarter of the speed, by its key too", async () => {
            const stage = await openStage(backend, FLOCK);
            stage.reading.press(Key.L);
            const {tickCount} = stage.child.time;
            await stage.run(TICKS_WATCHED * 4);
            expect(Math.abs(stage.child.time.tickCount - tickCount - TICKS_WATCHED)).toBeLessThan(2);
        }, RUN_TIMEOUT_MS);

        test("the names of the sliders take the other colours too", async () => {
            const stage = await openStage(backend, FLOCK), name = (): readonly unknown[] => {
                const label = stage.reading.shownWith(UiRichText).find(entity => stage.reading.world.entityManager.nameOf(entity) === "control name")!;
                return stage.reading.component(label, UiRichText).spans.map(({text, foreground}) => [text, foreground]);
            };
            const expected = (): readonly unknown[] => [["Flock · ", paletteOf(stage.reading.world).quiet], ["size", paletteOf(stage.reading.world).text]];
            const dark = expected();
            expect(name()).toEqual(dark);
            stage.reading.press(Key.T);
            await stage.run(TICKS_OF_A_REFRESH);
            expect([name(), expected() === dark]).toEqual([expected(), false]);
        }, RUN_TIMEOUT_MS);

        test("another page ends the world of the example", async () => {
            const stage = await openStage(backend, FLOCK), run = stage.slot.example.running!;
            stage.reading.press(Key.N);
            await stage.run(TICKS_WATCHED);
            expect(run.hosted.state).toBe("closed");
            const {tickCount} = run.child.time;
            await stage.run(TICKS_WATCHED);
            expect(run.child.time.tickCount).toBe(tickCount);
        }, RUN_TIMEOUT_MS);

        test("the example waits behind the search", async () => {
            const stage = await openStage(backend, FLOCK);
            stage.reading.press(Key.Slash);
            const {tickCount} = stage.child.time;
            await stage.run(TICKS_WATCHED);
            expect(stage.child.time.tickCount).toBe(tickCount);
            stage.reading.press(Key.Escape);
            await stage.run(TICKS_WATCHED);
            expect(stage.child.time.tickCount).toBeGreaterThan(tickCount);
        }, RUN_TIMEOUT_MS);

        test("an example that throws leaves the page usable and starts again", async () => {
            const stage = await openStage(backend, FLOCK), {address} = stage.reading;
            stage.child.createSystem(ThrowingSystem);
            await stage.until(() => stage.slot.example.problem !== undefined);
            await stage.run(1);
            expect(stage.message.includes(PROBLEM)).toBe(true);
            stage.reading.press(Key.N);
            expect(stage.reading.address).not.toBe(address);
            stage.reading.press(Key.P);
            await stage.start();
            stage.child.createSystem(ThrowingSystem);
            await stage.until(() => stage.slot.example.problem !== undefined);
            await stage.pressButton(StageAction.StartAgain);
            await stage.start();
            expect(stage.slot.example.problem).toBeUndefined();
            expect(stage.with("Afraid").length).toBe(SHEEP);
        }, RUN_TIMEOUT_MS);

        test("a component's name in the text marks its entities and opens one of them", async () => {
            const stage = await openStage(backend, FLOCK), word = await stage.seeWord("Afraid");
            await stage.hover(word);
            expect(stage.message).toBe(`${SHEEP} entities have Afraid`);
            expect(stage.marks.length > 0 && stage.marks.length <= SHEEP).toBe(true);
            if (backend === "pixels") expect(stage.marks.length).toBe(SHEEP);
            stage.reading.click(word);
            await stage.run(TICKS_OF_A_REFRESH);
            expect(stage.stage.look.group).toBe("sheep");
            expect(stage.with("Afraid").includes(stage.stage.look.entity)).toBe(true);
            expect(shownTexts(stage).includes("distanceUnits")).toBe(true);
            await stage.pressButton(StageAction.NextEntity);
            await stage.run(TICKS_OF_A_REFRESH);
            expect(shownTexts(stage).includes(`2 of ${SHEEP}`)).toBe(true);
            stage.reading.press(Key.Escape);
            await stage.hover(stage.slot.panel.message);
            expect(stage.marks.length).toBe(0);
        }, RUN_TIMEOUT_MS);

        test("the page's own entities are listed and marked like those of the example", async () => {
            const stage = await openStage(backend, FLOCK);
            await stage.pressButton(StageAction.ShowPageWorld);
            await stage.run(TICKS_OF_A_REFRESH);
            expect(shownTexts(stage).includes("paragraph")).toBe(true);
            stage.stage.press(StageAction.ChooseGroup, "paragraph");
            await stage.run(TICKS_OF_A_REFRESH);
            expect(stage.reading.world.entityManager.nameOf(stage.stage.look.entity)).toBe("paragraph");
            expect(stage.marks.length).toBe(0);
            await stage.pressButton(StageAction.ShowExampleWorld);
            await stage.run(TICKS_OF_A_REFRESH);
            expect(shownTexts(stage).includes("paragraph")).toBe(false);
            expect(shownTexts(stage).includes("sheep")).toBe(true);
        }, RUN_TIMEOUT_MS);
    });
}

function shownTexts(stage: StageRun): readonly string[] {
    return stage.reading.shownWith(UiText).map(entity => stage.reading.component(entity, UiText).text);
}

describe("the stage on few cells", () => {
    test("the whole field is shown, and the pointer is where it points", async () => {
        const stage = await openStage("cells", FLOCK), {width, height} = stage.slot.example.running!.hosted.frames.size;
        const {x, y} = stage.child.entityManager.getComponent<ScreenSize>(stage.with("Camera")[0], ScreenSize)!, input = stage.child.resources.get(Input);
        expect([width < FIELD_CELLS.columns, height < FIELD_CELLS.rows, x >= FIELD_CELLS.columns, y >= FIELD_CELLS.rows]).toEqual([true, true, true, true]);
        await stage.hover(stage.slot.frame);
        expect([Math.abs(input.pointerX - x / 2) <= x / width, Math.abs(input.pointerY - y / 2) <= y / height]).toEqual([true, true]);
    }, RUN_TIMEOUT_MS);
});

describe("what the stage draws", () => {
    test("the mark sits on an entity in a flat world", async () => {
        const stage = await openStage("pixels", FIRST_GAME);
        await stage.hover(await stage.seeWord("PlayerMovement"));
        const drawn = drawnBox(stage, (...rgb) => rgb.every((value, index) => value === PLAYER_RGB[index]));
        expect(stage.marks.length).toBe(1);
        expectAround(inPixels(stage, stage.marks[0]), drawn, MARK_ROOM_PX);
    }, RUN_TIMEOUT_MS);

    test("the mark sits on an entity in a deep world", async () => {
        const stage = await openStage("pixels", TOWER);
        stage.reading.click(stage.slot.frame);
        await stage.run(TICKS_OF_THE_THROW);
        stage.reading.press(Key.Escape);
        await stage.pressButton(StageAction.PauseOrPlay);
        stage.stage.press(StageAction.ChooseGroup, "ball");
        await stage.run(TICKS_OF_A_REFRESH);
        const drawn = drawnBox(stage, (red, green, blue) => red > green * 2 && red > blue * 2);
        expect(stage.with("Crate").length).toBe(TOWER_CRATES);
        expectAround(inPixels(stage, stage.marks[0]), drawn, MARK_ROOM_PX + (drawn.right - drawn.left) * BALL_ROOM_PART);
    }, RUN_TIMEOUT_MS);

    test("a paused example draws no frames, slow or not", async () => {
        const stage = await openStage("pixels", FLOCK);
        await stage.pressButton(StageAction.Slow);
        await stage.pressButton(StageAction.PauseOrPlay);
        await stage.run(TICKS_WATCHED);
        const before = presenterOf(stage).frames.length;
        await stage.run(TICKS_WATCHED);
        expect(presenterOf(stage).frames.length).toBe(before);
        stage.stage.press(StageAction.ChooseGroup, "sheep");
        await stage.run(TICKS_WATCHED);
        const chosen = presenterOf(stage).frames.length;
        await stage.run(TICKS_WATCHED);
        expect(presenterOf(stage).frames.length).toBe(chosen);
    }, RUN_TIMEOUT_MS);
});

describe("the stage on a phone", () => {
    test("the example has buttons to move and runs only while it is seen", async () => {
        const stage = new StageRun(await runReader("pixels", {...PHONE, query: `page=${FIRST_GAME}`}));
        await stage.seeStage();
        await stage.start();
        const start = placeOf(stage.child, stage), right = stage.reading.shownWith(DirectionButton).find(entity => stage.reading.component(entity, DirectionButton).action === "moveRight")!;
        stage.reading.click(right, PointerKind.Touch);
        await stage.run(1);
        expect(placeOf(stage.child, stage).x).toBeGreaterThan(start.x);
        for (let press = 0; press < TICKS_WATCHED && stage.slot.visiblePart > 0; press++) stage.reading.press(Key.PageDown);
        const {tickCount} = stage.child.time;
        await stage.run(TICKS_WATCHED);
        expect(stage.child.time.tickCount).toBe(tickCount);
    }, RUN_TIMEOUT_MS);

    test("a component's name scrolls to the example and back", async () => {
        const stage = new StageRun(await runReader("pixels", {...PHONE, query: `page=${FLOCK}`}));
        await stage.seeStage();
        await stage.start();
        const word = await stage.seeWord("Afraid", "last"), wasSeen = stage.slot.visiblePart;
        stage.reading.click(word, PointerKind.Touch);
        await stage.run(TICKS_WATCHED);
        expect(wasSeen).toBeLessThan(1);
        expect(stage.slot.visiblePart).toBeGreaterThan(0.99);
        expect(stage.marks.length > SHEEP / 2).toBe(true);
        await stage.pressButton(StageAction.BackToText);
        await stage.run(TICKS_WATCHED);
        expect(stage.slot.visiblePart).toBe(wasSeen);
    }, RUN_TIMEOUT_MS);

    test("the buttons end where the picture ends", async () => {
        const {reading, slot} = new StageRun(await runReader("pixels", {...PHONE, query: `page=${FLOCK}`}));
        const picture = screenRectOf(reading.world, slot.frame), last = screenRectOf(reading.world, reading.shownWith(StageButton).find(entity => reading.component(entity, StageButton).action === StageAction.StartAgain)!);
        expect(last.x + last.width <= picture.x + picture.width + ROUNDING_COLUMNS).toBe(true);
    }, RUN_TIMEOUT_MS);

    test("it says nothing about keys", async () => {
        const stage = new StageRun(await runReader("pixels", {...PHONE, query: `page=${FLOCK}`}));
        await stage.seeStage();
        await stage.start();
        expect(stage.message).toBe(TOUCH_MESSAGE);
        stage.reading.click(stage.slot.frame, PointerKind.Touch);
        await stage.run(1);
        expect(stage.message.includes("keys")).toBe(false);
    }, RUN_TIMEOUT_MS);
});
