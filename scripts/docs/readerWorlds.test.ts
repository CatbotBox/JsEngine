import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {System} from "../../src/engine/core";
import type {Entity} from "../../src/engine/core";
import {Input, Key, PointerButton, PointerKind} from "../../src/engine/input";
import {Color, ScreenSize} from "../../src/engine/rendering";
import {LocalPosition} from "../../src/engine/translation";
import {UiFocus, UiScroll, UiState, UiText} from "../../src/engine/ui";
import {InlineText} from "../../docs/scripts/flow/inlineText";
import {WorldAction} from "../../docs/scripts/live/components";
import {paletteOf} from "../../docs/scripts/look/readerLook";
import {stopExampleWorlds} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import type {ReaderBackend, ReaderRunOptions} from "./testing/readerRun";
import {WorldRun} from "./testing/worldRun";
import type {ScreenBox} from "./testing/worldRun";

afterEach(stopExampleWorlds);

const BACKENDS: readonly ReaderBackend[] = ["cells", "pixels"];
const WIDE: ReaderRunOptions = {columns: 120, rows: 45};
const TALL: ReaderRunOptions = {columns: 120, rows: 120};
const PHONE: ReaderRunOptions = {columns: 40, rows: 38};
const PHYSICS = "guides/physics";
const FIRST_GAME = "start/first-game";
const FLOCK = "ideas/entities-components-systems";
const FIRST = 0;
const TOWER = 0;
const BODIES = 1;
const COLLIDERS = 2;
const BOUNCE = 4;
const RUN_TIMEOUT_MS = 60_000;
const TICKS_WATCHED = 30;
const TICKS_HELD = 10;
const HALF = 0.5;
const JUST_BELOW = 1.4;
const THROW_BALL = "throwBall";
const SHEEP = 40;
const TAB_PRESSES = 40;
const PLAYER_RGB = Color.hex("#66ccff");
const RGB_BITS = 0xffffff;
const MARK_ROOM_PX = 10;
const RING_ROOM_PX = 9;
const PROBLEM = "the sheep are gone";

class ThrowingSystem extends System {
    onUpdate(): void {
        throw new Error(PROBLEM);
    }
}

async function openPage(backend: ReaderBackend, page: string, options: ReaderRunOptions = WIDE): Promise<WorldRun> {
    return new WorldRun(await runReader(backend, {picture: "sketch", ...options, query: `page=${page}`}));
}

function ticksOf(run: WorldRun, index: number): number {
    return run.child(index).time.tickCount;
}

function scrollOf({reading}: WorldRun): number {
    return reading.component(reading.shown.scroller, UiScroll).scrollY;
}

function playerOf(run: WorldRun): {readonly x: number, readonly y: number} {
    const [player] = run.view(FIRST).entitiesWith("PlayerMovement", {includeEntity: true, includeDisabled: false});
    const {x, y} = run.child(FIRST).entityManager.getComponent<LocalPosition>(player, LocalPosition)!;
    return {x, y};
}

function drawnBox(run: WorldRun, place: ScreenBox, colour: Color): ScreenBox {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let y = Math.ceil(place.top); y < Math.floor(place.bottom); y++) {
        for (let x = Math.ceil(place.left); x < Math.floor(place.right); x++) {
            if (run.colourAt(x, y) !== colour) continue;
            left = Math.min(left, x);
            right = Math.max(right, x + 1);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y + 1);
        }
    }
    return {left, top, right, bottom};
}

for (const backend of BACKENDS) {
    describe(`a world on ${backend}`, () => {
        for (const page of [FIRST_GAME, FLOCK, PHYSICS]) {
            test(`the first world of ${page} runs once it is seen`, async () => {
                const run = await openPage(backend, page, {...WIDE, picture: "full"}), {message} = run.world(FIRST).place!, {entityManager} = run.reading.world;
                await run.seeWorld(FIRST);
                const before = ticksOf(run, FIRST);
                await run.run(TICKS_WATCHED);
                expect(ticksOf(run, FIRST)).toBeGreaterThan(before);
                expect(entityManager.isEnabled(message)).toBe(false);
                expect(run.buttonOf(FIRST, WorldAction.Reset)).toBe(undefined);
            }, RUN_TIMEOUT_MS);
        }

        test("a click gives it the keys and Escape gives them back", async () => {
            const run = await openPage(backend, FIRST_GAME);
            await run.seeWorld(FIRST);
            const {surface} = run.world(FIRST).place!, start = playerOf(run);
            await run.hold(Key.Right, TICKS_HELD);
            expect(playerOf(run)).toEqual(start);
            await run.see(surface);
            run.reading.click(surface);
            await run.run(1);
            expect(run.world(FIRST).hasKeys).toBe(true);
            await run.hold(Key.Right, TICKS_HELD);
            expect(playerOf(run).x).toBeGreaterThan(start.x);
            await run.hold(Key.N, 1);
            expect(run.reading.address).toBe(FIRST_GAME);
            await run.press(Key.Escape);
            expect(run.world(FIRST).hasKeys).toBe(false);
            expect(run.reading.component(surface, UiState).focusVisible).toBe(true);
            await run.press(Key.Enter);
            expect(run.world(FIRST).hasKeys).toBe(true);
        }, RUN_TIMEOUT_MS);

        test("a click throws a ball, and Reset puts all back and goes away", async () => {
            const run = await openPage(backend, PHYSICS);
            await run.seeWorld(TOWER);
            const bodies = run.count(TOWER, "PhysicsBody");
            run.reading.click(run.world(TOWER).place!.surface);
            await run.run(1);
            expect(run.count(TOWER, "PhysicsBody")).toBe(bodies + 1);
            const before = run.child(TOWER), {hosted} = run.view(TOWER);
            run.reading.click(run.buttonOf(TOWER, WorldAction.Reset)!);
            for (let tick = 0; tick < TICKS_WATCHED && run.world(TOWER).run?.isLive !== true; tick++) {
                expect(hosted.state).toBe("running");
                await run.run(1);
            }
            await run.seeWorld(TOWER);
            expect(run.child(TOWER)).not.toBe(before);
            expect(hosted.state).toBe("closed");
            expect(run.count(TOWER, "PhysicsBody")).toBe(bodies);
            expect(run.buttonOf(TOWER, WorldAction.Reset)).toBe(undefined);
        }, RUN_TIMEOUT_MS);

        test("a press word throws a ball, also when its world is out of sight", async () => {
            const run = await openPage(backend, PHYSICS);
            await run.seeWorld(TOWER);
            const [word] = run.keys("throwBall"), bodies = run.count(TOWER, "PhysicsBody");
            await run.see(word.face);
            run.reading.click(word.face);
            await run.run(TICKS_HELD);
            expect(run.count(TOWER, "PhysicsBody")).toBe(bodies + 1);
            expect(run.buttonOf(TOWER, WorldAction.Reset)).not.toBe(undefined);
        }, RUN_TIMEOUT_MS);

        test("the name of a component frames its entities while it is pointed at, focused or chosen", async () => {
            const run = await openPage(backend, FLOCK);
            await run.seeWorld(FIRST);
            await run.run(TICKS_HELD);
            const [, word] = run.words("Afraid"), inline = run.reading.component(word, InlineText);
            const isAllFramed = (): boolean => backend === "pixels" ? run.framesIn(FIRST).length === SHEEP : run.framesIn(FIRST).length > 1;
            await run.see(word);
            expect(run.framesIn(FIRST).length).toBe(0);
            await run.hover(run.reading.middleOf(word));
            expect(isAllFramed()).toBe(true);
            expect(inline.shown).toBe("pointed");
            await run.hover({x: 0, y: 0});
            expect(run.framesIn(FIRST).length).toBe(0);
            run.reading.click(word);
            await run.hover({x: 0, y: 0});
            expect(isAllFramed()).toBe(true);
            await run.press(Key.Escape);
            expect(run.framesIn(FIRST).length).toBe(0);
            await run.press(Key.Tab);
            run.reading.press(Key.Tab, {shift: true});
            expect(run.reading.component(word, UiState).focusVisible).toBe(true);
            await run.seeWorld(FIRST);
            await run.run(TICKS_HELD);
            expect(isAllFramed()).toBe(true);
        }, RUN_TIMEOUT_MS);

        test("another page ends it", async () => {
            const run = await openPage(backend, FLOCK);
            await run.seeWorld(FIRST);
            const {hosted} = run.view(FIRST);
            run.open(PHYSICS);
            await run.run(TICKS_HELD);
            expect(run.reading.address).toBe(PHYSICS);
            expect(hosted.state).toBe("closed");
        }, RUN_TIMEOUT_MS);

        test("it rests behind the search", async () => {
            const run = await openPage(backend, FLOCK);
            await run.seeWorld(FIRST);
            await run.press(Key.Slash);
            const before = ticksOf(run, FIRST);
            await run.run(TICKS_WATCHED);
            expect(ticksOf(run, FIRST)).toBe(before);
            await run.press(Key.Escape);
            await run.run(TICKS_WATCHED);
            expect(ticksOf(run, FIRST)).toBeGreaterThan(before);
        }, RUN_TIMEOUT_MS);

        test("a world that throws says so and starts again", async () => {
            const run = await openPage(backend, FLOCK);
            await run.seeWorld(FIRST);
            run.child(FIRST).createSystem(ThrowingSystem);
            await run.until("the problem", () => run.world(FIRST).problem !== undefined);
            await run.run(1);
            expect(run.reading.component(run.world(FIRST).place!.messageText, UiText).text.includes(PROBLEM)).toBe(true);
            await run.pressButton(FIRST, WorldAction.Reset);
            await run.seeWorld(FIRST);
            expect(run.world(FIRST).problem).toBe(undefined);
            expect(run.count(FIRST, "Afraid")).toBe(SHEEP);
        }, RUN_TIMEOUT_MS);
    });
}

describe("many worlds", () => {
    test("two start at once, those far away wait and end", async () => {
        const run = await openPage("pixels", PHYSICS, {columns: 120, rows: 60});
        let mostStarting = 0;
        for (let tick = 0; tick < TICKS_WATCHED * 2; tick++) {
            await run.run(1);
            mostStarting = Math.max(mostStarting, run.live.worlds.filter(({isStarting}) => isStarting).length);
        }
        expect(mostStarting).toBe(2);
        expect(run.world(BOUNCE).run).toBe(undefined);
        await run.press(Key.End);
        await run.until("the last world runs", () => run.live.worlds.at(-1)!.run?.isReady === true);
        expect(run.world(TOWER).run).toBe(undefined);
    }, RUN_TIMEOUT_MS);

    test("only those that are seen go on", async () => {
        const run = await openPage("pixels", PHYSICS);
        await run.seeWorld(TOWER);
        await run.until("the second world is ready", () => run.world(BODIES).run?.isReady === true);
        await run.seeWorld(BODIES);
        await run.press(Key.PageDown);
        await run.press(Key.PageDown);
        const before = ticksOf(run, TOWER);
        await run.run(TICKS_WATCHED);
        expect(ticksOf(run, TOWER)).toBe(before);
    }, RUN_TIMEOUT_MS);

    test("a press word brings its world into sight", async () => {
        const run = await openPage("pixels", PHYSICS, {columns: 120, rows: 20});
        await run.seeWorld(run.keys("again")[0].world);
        const [word] = run.keys("again");
        await run.see(word.face);
        const before = scrollOf(run);
        run.reading.click(word.face);
        await run.run(TICKS_WATCHED);
        expect(scrollOf(run)).toBeGreaterThan(before);
    }, RUN_TIMEOUT_MS);

    test("names that the world does not have stay plain", async () => {
        const run = await openPage("pixels", PHYSICS, TALL);
        await run.seeWorld(COLLIDERS);
        await run.run(TICKS_HELD);
        const isPlain = (name: string): boolean => run.reading.component(run.words(name)[0], InlineText).shown === "plain";
        expect([isPlain("SphereCollider"), isPlain("AABBCollider")]).toEqual([false, true]);
    }, RUN_TIMEOUT_MS);

    test("the names in the code and in later sections frame the entities of the world above them, and a click brings it into sight", async () => {
        const run = await openPage("pixels", FLOCK);
        await run.seeWorld(FIRST);
        await run.run(TICKS_HELD);
        const [inCode] = run.words("Wandering"), [inLaterText] = run.words("Velocity");
        for (const word of [inCode, inLaterText]) {
            await run.see(word);
            await run.hover(run.reading.middleOf(word));
            expect(run.framesIn(FIRST).length).toBe(SHEEP);
            await run.hover({x: 0, y: 0});
        }
        const last = run.words("Afraid").at(-1)!;
        await run.see(last);
        const before = scrollOf(run);
        run.reading.click(last);
        await run.run(TICKS_WATCHED);
        expect(scrollOf(run)).toBeLessThan(before);
        expect(run.framesIn(FIRST).length).toBe(SHEEP);
    }, RUN_TIMEOUT_MS);

    test("Tab goes through the page in the order of its text", async () => {
        const run = await openPage("pixels", PHYSICS);
        await run.seeWorld(TOWER);
        await run.seeWorld(BODIES);
        await run.run(TICKS_HELD);
        const focused: Entity[] = [];
        run.reading.reader.wantedRows = 0;
        await run.run(TICKS_HELD);
        for (let press = 0; press < TAB_PRESSES; press++) {
            await run.press(Key.Tab);
            focused.push(run.reading.world.resources.get(UiFocus).focused);
        }
        const worldAt = focused.indexOf(run.world(TOWER).place!.surface), throwAt = focused.indexOf(run.keys("throwBall")[0].face);
        const secondAt = focused.indexOf(run.world(BODIES).place!.surface), valueAt = focused.indexOf(run.keys("PhysicsBody.motionType")[0].face);
        expect([worldAt >= 0, worldAt < throwAt, throwAt < secondAt, secondAt < valueAt]).toEqual([true, true, true, true]);
    }, RUN_TIMEOUT_MS);
});

describe("what is drawn", () => {
    test("a frame sits round its entity", async () => {
        const run = await openPage("pixels", FIRST_GAME);
        await run.seeWorld(FIRST);
        await run.run(TICKS_HELD);
        const [word] = run.words("PlayerMovement"), {surface} = run.world(FIRST).place!;
        await run.see(surface);
        await run.hover(run.reading.middleOf(word));
        expect(run.framesIn(FIRST).length).toBe(1);
        const frame = run.inPixels(run.framesIn(FIRST)[0]), drawn = drawnBox(run, run.boxOf(surface), PLAYER_RGB);
        const gaps = [drawn.left - frame.left, drawn.top - frame.top, frame.right - drawn.right, frame.bottom - drawn.bottom];
        expect(gaps.map(gap => gap >= 0 && gap <= MARK_ROOM_PX)).toEqual([true, true, true, true]);
    }, RUN_TIMEOUT_MS);

    test("the ring lies round what has the focus", async () => {
        const run = await openPage("pixels", PHYSICS);
        await run.seeWorld(TOWER);
        const {ring} = run.reading.shown;
        run.reading.reader.wantedRows = 0;
        await run.run(TICKS_HELD);
        for (const entity of [run.world(TOWER).place!.surface, run.keys("throwBall")[0].face]) {
            run.reading.world.resources.get(UiFocus).focus(entity);
            await run.run(TICKS_HELD);
            const around = run.boxOf(ring), inside = run.boxOf(entity);
            const gaps = [inside.left - around.left, inside.top - around.top, around.right - inside.right, around.bottom - inside.bottom];
            expect(gaps.map(gap => gap > 0 && gap <= RING_ROOM_PX)).toEqual([true, true, true, true]);
        }
    }, RUN_TIMEOUT_MS);

    test("a changed value has a ring", async () => {
        const run = await openPage("pixels", FLOCK);
        await run.seeWorld(FIRST);
        const [size] = run.keys("Flock.size"), text = (paletteOf(run.reading.world).text as number) & RGB_BITS;
        await run.see(size.face);
        const ringColour = (): number => {
            const {left, top, bottom} = run.boxOf(size.face);
            return run.colourAt(left - 1, (top + bottom) / 2);
        };
        expect(ringColour()).not.toBe(text);
        await run.slide(size.face, 5);
        await run.hover({x: 0, y: 0});
        expect(ringColour()).toBe(text);
        await run.pressButton(FIRST, WorldAction.Reset);
        await run.hover({x: 0, y: 0});
        expect(ringColour()).toBe(text);
    }, RUN_TIMEOUT_MS);

    test("a page that rests draws no frames", async () => {
        const run = await openPage("pixels", PHYSICS, {...WIDE, rows: 30});
        await run.seeWorld(TOWER);
        await run.press(Key.Slash);
        await run.run(TICKS_WATCHED * 2);
        const before = run.frameCount;
        await run.run(TICKS_WATCHED);
        expect(run.frameCount).toBe(before);
    }, RUN_TIMEOUT_MS);
});

describe("a world on few cells", () => {
    test("the whole field is shown and the pointer is where it points", async () => {
        const run = await openPage("cells", FLOCK, {columns: 60, rows: 40});
        await run.seeWorld(FIRST);
        const {width, height} = run.view(FIRST).hosted.frames.size, field = {width: 80, height: 24}, [camera] = run.view(FIRST).entitiesWith("Camera", {includeEntity: true, includeDisabled: false});
        const {x, y} = run.child(FIRST).entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, input = run.child(FIRST).resources.get(Input);
        expect([width < field.width, x >= field.width, y >= field.height]).toEqual([true, true, true]);
        await run.hover(run.reading.middleOf(run.world(FIRST).place!.surface));
        await run.run(2);
        expect([Math.abs(input.pointerX - x / 2) <= x / width, Math.abs(input.pointerY - y / 2) <= y / height]).toEqual([true, true]);
    }, RUN_TIMEOUT_MS);
});

describe("a mouse that leaves a world", () => {
    test("and presses something else at once doesn't cost the world its next click", async () => {
        const run = await openPage("pixels", PHYSICS);
        await run.seeWorld(TOWER);
        const {surface} = run.world(TOWER).place!, bodies = run.count(TOWER, "PhysicsBody");
        await run.hover(run.reading.middleOf(surface));
        run.reading.click(run.reading.shown.built.blocks[0].entity);
        await run.run(TICKS_HELD);
        run.reading.click(surface);
        await run.run(TICKS_HELD);
        expect(run.count(TOWER, "PhysicsBody")).toBe(bodies + 1);
    }, RUN_TIMEOUT_MS);
});

describe("worlds on a phone", () => {
    test("a swipe that starts on a world scrolls the page and does nothing in the world", async () => {
        const run = await openPage("pixels", PHYSICS, PHONE);
        await run.seeWorld(TOWER);
        const bodies = run.count(TOWER, "PhysicsBody"), before = scrollOf(run);
        await run.swipeUp(run.world(TOWER).place!.surface, 6);
        expect(scrollOf(run)).toBeGreaterThan(before + 3);
        expect(run.count(TOWER, "PhysicsBody")).toBe(bodies);
        expect(run.world(TOWER).canBeReset).toBe(false);
    }, RUN_TIMEOUT_MS);

    test("a tap is one click", async () => {
        const run = await openPage("pixels", PHYSICS, PHONE);
        await run.seeWorld(TOWER);
        const bodies = run.count(TOWER, "PhysicsBody");
        run.reading.click(run.world(TOWER).place!.surface, PointerKind.Touch);
        await run.run(TICKS_HELD);
        expect(run.count(TOWER, "PhysicsBody")).toBe(bodies + 1);
        expect(run.child(TOWER).resources.get(Input).buttonHeld(PointerButton.Left)).toBe(false);
    }, RUN_TIMEOUT_MS);

    test("a tap that begins and ends within one tick is one click, the first one as well", async () => {
        const run = await openPage("pixels", PHYSICS, PHONE);
        await run.seeWorld(TOWER);
        const {place} = run.world(TOWER), bodies = run.count(TOWER, "PhysicsBody");
        for (const taps of [1, 2]) {
            run.reading.tapWithinOneTick(run.reading.middleOf(place!.surface));
            await run.run(TICKS_HELD);
            expect(run.count(TOWER, "PhysicsBody")).toBe(bodies + taps);
        }
    }, RUN_TIMEOUT_MS);

    test("a tap just below a word that can be pressed still presses it", async () => {
        const run = await openPage("pixels", PHYSICS, PHONE);
        await run.seeWorld(TOWER);
        const [word] = run.keys(THROW_BALL), bodies = run.count(TOWER, "PhysicsBody");
        await run.see(word.face);
        run.reading.tapWithinOneTick(run.reading.pointIn(word.face, HALF, JUST_BELOW));
        await run.run(TICKS_HELD);
        expect(run.count(TOWER, "PhysicsBody")).toBe(bodies + 1);
    }, RUN_TIMEOUT_MS);

    test("it rests behind the menu", async () => {
        const run = await openPage("pixels", FLOCK, PHONE);
        await run.seeWorld(FIRST);
        await run.press(Key.M);
        expect(run.reading.reader.panel).toBe("menu");
        const before = ticksOf(run, FIRST);
        await run.run(TICKS_WATCHED);
        expect(ticksOf(run, FIRST)).toBe(before);
        await run.press(Key.Escape);
        await run.run(TICKS_WATCHED);
        expect(ticksOf(run, FIRST)).toBeGreaterThan(before);
    }, RUN_TIMEOUT_MS);

    test("the first game has buttons to move", async () => {
        const run = await openPage("pixels", FIRST_GAME, PHONE);
        await run.seeWorld(FIRST);
        const right = run.buttonOf(FIRST, WorldAction.Hold, "moveRight")!, start = playerOf(run);
        await run.see(right);
        run.reading.click(right, PointerKind.Touch);
        await run.run(TICKS_HELD);
        const {x} = playerOf(run);
        expect(x).toBeGreaterThan(start.x);
        await run.run(TICKS_HELD);
        expect(playerOf(run).x).toBe(x);
        run.reading.tapWithinOneTick(run.reading.middleOf(right));
        await run.run(TICKS_HELD);
        const nudged = playerOf(run).x;
        await run.run(TICKS_HELD);
        expect([nudged > x, playerOf(run).x]).toEqual([true, nudged]);
    }, RUN_TIMEOUT_MS);

    test("the flock has no buttons to move", async () => {
        const run = await openPage("pixels", FLOCK, PHONE);
        await run.seeWorld(FIRST);
        expect(run.buttonOf(FIRST, WorldAction.Hold, "moveRight")).toBe(undefined);
    }, RUN_TIMEOUT_MS);
});

describe("a reader who wants less motion", () => {
    test("sees the first picture until the world is touched", async () => {
        const reading = await runReader("pixels", {...WIDE, query: `page=${FLOCK}&motion=reduced`}), run = new WorldRun(reading);
        await run.seeWorld(FIRST);
        const before = ticksOf(run, FIRST);
        await run.run(TICKS_WATCHED);
        expect(ticksOf(run, FIRST)).toBe(before);
        run.reading.click(run.world(FIRST).place!.surface);
        await run.run(TICKS_WATCHED);
        expect(ticksOf(run, FIRST)).toBeGreaterThan(before);
    }, RUN_TIMEOUT_MS);
});
