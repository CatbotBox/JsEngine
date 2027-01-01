import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {System} from "../../src/engine/core";
import {Key, PointerKind} from "../../src/engine/input";
import type {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {UiNumberField, UiScroll, UiState, UiTextField, UiTextFieldState} from "../../src/engine/ui";
import {WorldAction} from "../../docs/scripts/live/components";
import type {LiveKey} from "../../docs/scripts/live/liveKey";
import {screenRectOf} from "../../docs/scripts/look/screenRect";
import {stopExampleWorlds} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import type {ReaderBackend, ReaderRunOptions} from "./testing/readerRun";
import {WorldRun} from "./testing/worldRun";

afterEach(stopExampleWorlds);

const BACKENDS: readonly ReaderBackend[] = ["cells", "pixels"];
const WIDE: ReaderRunOptions = {columns: 120, rows: 45};
const LOW: ReaderRunOptions = {columns: 120, rows: 25};
const NARROWER_PX = {width: 900, height: 800};
const PHONE: ReaderRunOptions = {columns: 40, rows: 38};
const PHYSICS = "guides/physics";
const FIRST_GAME = "start/first-game";
const FIRST_GAME_BLUEPRINTS = "start/first-game-blueprints";
const FLOCK_PAGE = "ideas/entities-components-systems";
const FLOCK = 0;
const BODIES = 1;
const FRICTION = 3;
const BOUNCE = 4;
const WALL = 5;
const THROWN_BALLS = 3;
const TICKS_TO_LAND = 90;
const TICKS_OF_A_PAUSE = 50;
const TICKS_HELD = 20;
const LEAST_MASS = 0.00001;
const SLOW_TICK_MS = 200;
const HALF = 0.5;
const RUN_TIMEOUT_MS = 60_000;

async function openPhysics(backend: ReaderBackend, options: ReaderRunOptions = WIDE): Promise<WorldRun> {
    return new WorldRun(await runReader(backend, {...options, picture: "sketch", query: `page=${PHYSICS}`}));
}

async function openFlock(): Promise<WorldRun> {
    const run = new WorldRun(await runReader("pixels", {...WIDE, picture: "sketch", query: `page=${FLOCK_PAGE}`}));
    await run.seeWorld(FLOCK);
    return run;
}

async function typeInto(run: WorldRun, key: LiveKey, text: string): Promise<void> {
    await run.see(key.face);
    run.reading.click(key.face);
    run.reading.press(Key.A, {ctrl: true});
    run.reading.type(text);
    await run.run(1);
    await run.press(Key.Enter);
}

function textOf({role}: LiveKey): string {
    return role.kind === "value" ? role.value.text : role.text;
}

function scrollOf({reading}: WorldRun): number {
    return reading.component(reading.shown.scroller, UiScroll).scrollY;
}

for (const backend of BACKENDS) {
    describe(`a value on ${backend}`, () => {
        test("a change reaches the entities of the block and the same value in the sentence, and Reset keeps it", async () => {
            const run = await openPhysics(backend);
            await run.seeWorld(FRICTION);
            const crates = run.valuesOf(FRICTION, "PhysicsBody", "friction"), {length} = crates, changedBodies = (): number => run.valuesOf(FRICTION, "PhysicsBody", "friction").filter((friction, index) => friction !== crates[index]).length;
            expect(run.keys("PhysicsBody.friction").map(textOf)).toEqual(["0.6", "0.6"]);
            expect(run.buttonOf(FRICTION, WorldAction.Reset)).toBe(undefined);
            const [sentence, code] = run.keys("PhysicsBody.friction");
            await run.see(code.face);
            await run.slide(code.face, -4);
            expect(textOf(code)).not.toBe("0.6");
            expect(textOf(sentence)).toBe(textOf(code));
            expect(changedBodies()).toBeGreaterThan(0);
            expect(new Set(run.valuesOf(FRICTION, "PhysicsBody", "friction")).has(Number(textOf(code)))).toBe(true);
            const changedText = textOf(code), changedCount = changedBodies(), first = run.child(FRICTION);
            await run.seeWorld(FRICTION);
            await run.pressButton(FRICTION, WorldAction.Reset);
            await run.seeWorld(FRICTION);
            expect(run.child(FRICTION)).not.toBe(first);
            expect([textOf(sentence), textOf(code)]).toEqual([changedText, changedText]);
            expect([run.valuesOf(FRICTION, "PhysicsBody", "friction").length, changedBodies()]).toEqual([length, changedCount]);
        }, RUN_TIMEOUT_MS);

        test("a value is typed after a click", async () => {
            const run = await openPhysics(backend);
            await run.seeWorld(BOUNCE);
            const [key] = run.keys("PhysicsBody.restitution");
            await run.see(key.face);
            run.reading.click(key.face);
            expect(run.reading.component(key.face, UiState).focused).toBe(true);
            const field = run.reading.component(key.face, UiTextField);
            expect(field.text).toBe("0.8");
            run.reading.type("0.25");
            await run.run(1);
            expect(field.text).toBe("0.25");
            expect(run.reading.component(key.face, UiTextFieldState).scrollUnits).toBeLessThan(1);
            await run.press(Key.Enter);
            expect(textOf(key)).toBe("0.25");
            expect(new Set(run.valuesOf(BOUNCE, "PhysicsBody", "restitution")).has(0.25)).toBe(true);
        }, RUN_TIMEOUT_MS);

        test("an emptied value shows the original number faintly and goes back to it", async () => {
            const run = await openPhysics(backend);
            await run.seeWorld(BOUNCE);
            const [key] = run.keys("PhysicsBody.restitution"), before = run.valuesOf(BOUNCE, "PhysicsBody", "restitution");
            await typeInto(run, key, "0.25");
            await run.see(key.face);
            run.reading.click(key.face);
            run.reading.press(Key.A, {ctrl: true});
            run.reading.press(Key.Backspace);
            await run.run(TICKS_OF_A_PAUSE);
            const field = run.reading.component(key.face, UiTextField);
            expect([field.text, field.placeholder, textOf(key)]).toEqual(["", "0.8", "0.25"]);
            await run.press(Key.Enter);
            expect([field.text, textOf(key)]).toEqual(["0.8", "0.8"]);
            expect([...run.valuesOf(BOUNCE, "PhysicsBody", "restitution")].sort()).toEqual([...before].sort());
        }, RUN_TIMEOUT_MS);

        test("a named value goes to the next name", async () => {
            const run = await openPhysics(backend);
            await run.seeWorld(BODIES);
            const [key] = run.keys("PhysicsBody.motionType"), names: string[] = [];
            await run.see(key.face);
            for (let click = 0; click < 3; click++) {
                run.reading.click(key.face);
                await run.run(1);
                names.push(textOf(key));
            }
            expect([...names].sort()).toEqual(["Dynamic", "Kinematic", "Static"]);
            expect(names[2]).toBe("Dynamic");
        }, RUN_TIMEOUT_MS);
    });
}

describe("values", () => {
    test("a small mass is typed through 0 without stopping the example, and runs as written", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BODIES);
        const [key] = run.keys("PhysicsBody.mass"), massesOf = (): readonly unknown[] => [...new Set(run.valuesOf(BODIES, "PhysicsBody", "mass"))];
        await run.see(key.face);
        run.reading.click(key.face);
        run.reading.press(Key.A, {ctrl: true});
        for (const letter of "0.00001") {
            expect([letter, run.world(BODIES).problem, textOf(key)]).toEqual([letter, undefined, "1"]);
            run.reading.type(letter);
            await run.run(TICKS_OF_A_PAUSE);
        }
        expect([run.world(BODIES).problem, textOf(key), massesOf().includes(LEAST_MASS)]).toEqual([undefined, "0.00001", true]);
        await run.press(Key.Enter);
        expect(run.reading.component(key.face, UiTextField).text).toBe("0.00001");
    }, RUN_TIMEOUT_MS);

    test("a mass of 0 or below becomes the least one", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BODIES);
        const [key] = run.keys("PhysicsBody.mass");
        for (const [typed, shown] of [["0", "0.00001"], ["2.5", "2.5"], ["-3", "0.00001"]]) {
            await typeInto(run, key, typed);
            expect([typed, textOf(key), run.reading.component(key.face, UiTextField).text, run.world(BODIES).problem]).toEqual([typed, shown, shown, undefined]);
        }
    }, RUN_TIMEOUT_MS);

    test("a typed number counts after a pause, and Escape takes it back", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BOUNCE);
        const [key] = run.keys("PhysicsBody.restitution");
        await run.see(key.face);
        run.reading.click(key.face);
        run.reading.press(Key.A, {ctrl: true});
        run.reading.type("0.5");
        await run.run(1);
        expect(textOf(key)).toBe("0.8");
        await run.run(TICKS_OF_A_PAUSE);
        expect(textOf(key)).toBe("0.5");
        expect(run.reading.component(key.face, UiState).focused).toBe(true);
        await run.press(Key.Escape);
        expect(textOf(key)).toBe("0.8");
    }, RUN_TIMEOUT_MS);

    test("an example that has stopped starts again when a value changes", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BODIES);
        const [key] = run.keys("PhysicsBody.mass");
        await typeInto(run, key, "1e39");
        await run.until("the example stops", () => run.world(BODIES).problem !== undefined);
        await run.run(TICKS_OF_A_PAUSE);
        expect(run.world(BODIES).problem).not.toBe(undefined);
        await run.pressButton(BODIES, WorldAction.Reset);
        await run.until("it stops again", () => run.world(BODIES).problem !== undefined);
        await typeInto(run, key, "2");
        await run.seeWorld(BODIES);
        expect([run.world(BODIES).problem, textOf(key)]).toEqual([undefined, "2"]);
    }, RUN_TIMEOUT_MS);

    test("any finite number can be typed, and a count is whole", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BOUNCE);
        const [key] = run.keys("PhysicsBody.restitution");
        for (const [typed, shown] of [["500", "500"], ["-3", "-3"], ["1e9", "1000000000"], ["1e400", "1000000000"], ["-1234567890123", "-1.23457e+12"], ["0.25", "0.25"]]) {
            await typeInto(run, key, typed);
            expect([typed, textOf(key)]).toEqual([typed, shown]);
        }
        const flock = await openFlock(), [size] = flock.keys("Flock.size");
        await typeInto(flock, size, "2.6");
        expect([textOf(size), flock.count(FLOCK, "Wandering")]).toEqual(["3", 3]);
        await typeInto(flock, size, "-4");
        expect([textOf(size), flock.count(FLOCK, "Wandering")]).toEqual(["-4", 0]);
    }, RUN_TIMEOUT_MS);

    test("the whole number is in sight while it is typed", async () => {
        const run = await openFlock(), [distance] = run.keys("Afraid.distanceUnits");
        for (const typed of ["30", "-1", "30000", "123456789.123456"]) {
            await typeInto(run, distance, typed);
            await run.run(1);
            expect([typed, run.reading.component(distance.face, UiTextFieldState).scrollUnits]).toEqual([typed, 0]);
        }
    }, RUN_TIMEOUT_MS);

    test("sheep that come later, and sheep that are afraid again, have the values in the code", async () => {
        const run = await openFlock(), [distance] = run.keys("Afraid.distanceUnits"), [speed] = run.keys("Wandering.unitsPerSecond"), [size] = run.keys("Flock.size");
        await typeInto(run, distance, "3");
        await typeInto(run, speed, "9");
        await typeInto(run, size, "60");
        const valuesIn = (component: string, field: string): readonly unknown[] => [...new Set(run.valuesOf(FLOCK, component, field))];
        expect([run.count(FLOCK, "Afraid"), valuesIn("Afraid", "distanceUnits"), valuesIn("Wandering", "unitsPerSecond")]).toEqual([60, [3], [9]]);
        await run.seeWorld(FLOCK);
        await run.clickIn(FLOCK, HALF, HALF);
        expect(run.count(FLOCK, "Afraid")).toBeLessThan(60);
        await run.clickIn(FLOCK, HALF, HALF);
        await run.run(2);
        expect([run.count(FLOCK, "Afraid") > 0, valuesIn("Afraid", "distanceUnits")]).toEqual([true, [3]]);
    }, RUN_TIMEOUT_MS);

    test("a world that gets too slow after a change stops alone and says so, and Reset brings it back", async () => {
        const run = await openFlock(), {platform} = run.reading.world, [size] = run.keys("Flock.size");
        class SlowSystem extends System {
            onUpdate(): void {
                (platform as MemoryPlatform).advance(SLOW_TICK_MS);
            }
        }
        run.child(FLOCK).ensureSystemExists(SlowSystem);
        await run.run(TICKS_TO_LAND);
        expect(run.world(FLOCK).problem).toBe(undefined);
        await typeInto(run, size, "50");
        await run.until("the slow world stops", () => run.world(FLOCK).problem !== undefined);
        expect(run.world(FLOCK).problem).toBe("The example has stopped: it got too slow for this page");
        await run.see(run.world(FLOCK).place!.surface);
        await run.pressButton(FLOCK, WorldAction.Reset);
        await run.seeWorld(FLOCK);
        expect([run.world(FLOCK).problem, textOf(size), run.count(FLOCK, "Wandering")]).toEqual([undefined, "50", 50]);
    }, RUN_TIMEOUT_MS);

    test("entities that come later get the changed value too", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(WALL);
        const [mass] = run.keys("BallThrower.mass"), [throwBall] = run.keys("throwBall").slice(-1);
        await run.see(mass.face);
        await run.slide(mass.face, 3);
        const changed = Number(textOf(mass));
        expect(changed).toBeGreaterThan(4);
        for (let ball = 0; ball < THROWN_BALLS; ball++) {
            await run.see(throwBall.face);
            run.reading.click(throwBall.face);
            await run.seeWorld(WALL);
        }
        expect(run.valuesOf(WALL, "PhysicsBody", "mass").filter(value => value === changed).length).toBeGreaterThan(0);
    }, RUN_TIMEOUT_MS);

    test("a changed value outlives the end of its world and another size of the window", async () => {
        const run = await openPhysics("pixels", LOW);
        await run.seeWorld(FRICTION);
        const [, code] = run.keys("PhysicsBody.friction");
        await run.see(code.face);
        await run.slide(code.face, -4);
        const changed = textOf(code), first = run.child(FRICTION), {hosted} = run.view(FRICTION);
        run.reading.reader.wantedRows = 0;
        await run.until("the far world ends", () => run.world(FRICTION).run === undefined);
        expect(hosted.state).toBe("closed");
        await run.seeWorld(FRICTION);
        expect(run.child(FRICTION)).not.toBe(first);
        expect(new Set(run.valuesOf(FRICTION, "PhysicsBody", "friction")).has(Number(changed))).toBe(true);
        const second = run.child(FRICTION);
        run.resize(NARROWER_PX);
        await run.run(5);
        await run.seeWorld(FRICTION);
        expect(run.child(FRICTION)).toBe(second);
        expect(run.keys("PhysicsBody.friction").map(textOf)).toEqual([changed, changed]);
        expect(run.keys("PhysicsBody.friction")[1]).not.toBe(code);
        expect(run.buttonOf(FRICTION, WorldAction.Reset)).not.toBe(undefined);
    }, RUN_TIMEOUT_MS);

    test("another page forgets the changed values", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BOUNCE);
        const [key] = run.keys("PhysicsBody.restitution"), {hosted} = run.view(BOUNCE);
        await run.see(key.face);
        await run.slide(key.face, -5);
        expect(textOf(key)).not.toBe("0.8");
        run.open(FIRST_GAME);
        await run.run(5);
        expect(hosted.state).toBe("closed");
        run.open(PHYSICS);
        await run.run(5);
        await run.seeWorld(BOUNCE);
        expect(textOf(run.keys("PhysicsBody.restitution")[0])).toBe("0.8");
    }, RUN_TIMEOUT_MS);

    test("the variables of blueprints change the running game: the player gets faster, and the coin is worth more", async () => {
        const run = new WorldRun(await runReader("pixels", {...WIDE, picture: "sketch", query: `page=${FIRST_GAME_BLUEPRINTS}`}));
        await run.seeWorld(0);
        await run.clickIn(0, HALF, HALF);
        const playerX = (): number => {
            const [place] = run.valuesOf(0, "LocalPosition", "xyz").slice(1) as readonly ArrayLike<number>[];
            return place[0];
        };
        const unitsMoved = async (): Promise<number> => {
            const before = playerX();
            await run.hold(Key.Right, TICKS_HELD);
            return playerX() - before;
        };
        const atFirst = await unitsMoved(), [speed] = run.keys("PlayerMovement.speedUnitsPerSecond"), [value] = run.keys("Coin.value");
        expect([textOf(speed), textOf(value)]).toEqual(["20", "1"]);
        await typeInto(run, speed, "10");
        await typeInto(run, value, "5");
        expect([run.valuesOf(0, "PlayerMovement", "speedUnitsPerSecond"), run.valuesOf(0, "Coin", "value")]).toEqual([[10], [5]]);
        await run.seeWorld(0);
        await run.clickIn(0, HALF, HALF);
        expect(atFirst).toBeGreaterThan(0);
        expect(await unitsMoved() / atFirst).toBeCloseTo(HALF, 1);
    }, RUN_TIMEOUT_MS);

    test("the value of a resource wakes the bodies", async () => {
        const run = await openPhysics("pixels");
        const [gravity] = run.keys("PhysicsSettings.gravityUnitsPerSecondSquared.1");
        expect(textOf(gravity)).toBe("-9.81");
        await run.seeWorld(gravity.world);
        await run.run(TICKS_TO_LAND);
        await run.see(gravity.face);
        await run.slide(gravity.face, 6);
        expect(Number(textOf(gravity))).toBeGreaterThan(-9.81);
        expect(run.count(gravity.world, "Sleeping")).toBe(0);
    }, RUN_TIMEOUT_MS);

    test("a changed value has a ring and Tab reaches it", async () => {
        const run = await openPhysics("pixels");
        await run.seeWorld(BOUNCE);
        const [key] = run.keys("PhysicsBody.restitution");
        await run.see(key.face);
        run.reading.click(key.face);
        await run.press(Key.Escape);
        await run.press(Key.Tab);
        const [next] = run.keys("PhysicsBody.gravityFactor");
        expect(run.reading.component(next.face, UiState).focusVisible).toBe(true);
    }, RUN_TIMEOUT_MS);

    test("a swipe up on a value scrolls the page, a swipe sideways changes it", async () => {
        const run = await openPhysics("pixels", PHONE);
        await run.seeWorld(BOUNCE);
        const [key] = run.keys("PhysicsBody.restitution");
        await run.see(key.face);
        const before = scrollOf(run), top = screenRectOf(run.reading.world, key.face).y;
        await run.swipeUp(key.face, 6);
        expect(textOf(key)).toBe("0.8");
        expect(scrollOf(run)).toBeGreaterThan(before + 3);
        expect(screenRectOf(run.reading.world, key.face).y).toBeLessThan(top - 3);
        const after = scrollOf(run);
        await run.see(key.face);
        const still = scrollOf(run);
        await run.slide(key.face, -5, PointerKind.Touch);
        expect(Number(textOf(key))).toBeLessThan(0.8);
        expect(run.reading.component(key.face, UiNumberField).value).toBe(Number(textOf(key)));
        expect(scrollOf(run)).toBe(still);
        expect(after).toBeGreaterThan(0);
    }, RUN_TIMEOUT_MS);
});
