import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {LoopMode, SpriteAnimator} from "../../src/engine/animation";
import {EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity} from "../../src/engine/core";
import {GamepadAxis, GamepadButton, Key, NO_MODIFIERS, PointerButton, PointerKind} from "../../src/engine/input";
import {Camera, Color, ScreenSize} from "../../src/engine/rendering";
import {Sprite} from "../../src/engine/rendering/2d";
import {LocalPosition} from "../../src/engine/translation";
import {UiBox, UiText} from "../../src/engine/ui";
import {ActionLabel} from "../../docs/examples/figure/scripts/actionLabel";
import {DeviceText} from "../../docs/examples/figure/scripts/deviceText";
import {PlaysAgain} from "../../docs/examples/figure/scripts/playAgain";
import {Passing, Stride} from "../../docs/examples/figure/scripts/stride";
import {Walker} from "../../docs/examples/figure/scripts/walker";
import {runExampleOnCells, runExampleOnPixels, stopExampleWorlds} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";

afterEach(stopExampleWorlds);

const FIGURE = "examples/figure";
const SCENES = ["walk", "clips", "move"] as const;
const RUN_TICKS = 60;
const SETTLING_TICKS = 3;
const STEP_TICKS = 10;
const TICKS_IN_THE_AIR = 10;
const TICKS_TO_LAND = 60;
const TICKS_TO_CROSS_FIELD = 400;
const TICKS_OF_JUMP_CLIP = 60;
const TICKS_OF_GLOW = 30;
const TICKS_OF_WAVE = 100;
const TICKS_OF_LOOP = 48;
const PAD = 0;
const HALF = 0.5;
const HALF_STICK = 0.6;
const FULL_STICK = 1;
const PULLED_STICK = -1;
const QUARTER = 0.25;
const NEAR_UNITS = 0.2;
const NEAR_DIGITS = 2;
const HALF_FIGURE_UNITS = 5;
const LAST_JUMP_FRAME = 2;
const LIT_BOX_RGB = Color.hex("#ffcf3a");
const RGB_MASK = 0xffffff;
const EXTREME_NUMBERS = [0, -40, 1000, 1e9, -1e9];
const WALKER_FIELDS = ["unitsPerSecond", "jumpUnitsPerSecond", "gravityUnitsPerSecondSquared"] as const;
const RUN_TIMEOUT_MS = 60_000;

type AnyExampleRun = ExampleRun<unknown>;
type FigureScene = typeof SCENES[number];
type StartFigure = (scene: FigureScene) => Promise<AnyExampleRun>;

const BACKENDS: readonly (readonly [name: string, start: StartFigure])[] = [
    ["pixels", scene => runExampleOnPixels(FIGURE, undefined, undefined, scenePath(scene))],
    ["cells", scene => runExampleOnCells(FIGURE, undefined, undefined, scenePath(scene))],
];

function scenePath(scene: FigureScene): string {
    return `scenes/${scene}.scene.json`;
}

function entitiesWith({world}: AnyExampleRun, ...components: readonly ComponentCtor<Component>[]): readonly Entity[] {
    const found: Entity[] = [];
    new EntityQuery(world, components).stream({}, {includeEntity: true}).forEach(({entity}) => found.push(entity));
    return found;
}

function componentsOf<T extends Component>(run: AnyExampleRun, component: ComponentCtor<T>, ...others: readonly ComponentCtor<Component>[]): readonly T[] {
    return entitiesWith(run, component, ...others).map(entity => run.world.entityManager.getComponent<T>(entity, component)!);
}

function placeOfWalker(run: AnyExampleRun): {readonly x: number, readonly y: number} {
    const [{x, y}] = componentsOf(run, LocalPosition, Walker);
    return {x, y};
}

function clipOfWalker(run: AnyExampleRun): string {
    return componentsOf(run, SpriteAnimator, Walker)[0].clip;
}

function press(run: AnyExampleRun, key: Key): void {
    run.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
    run.runTicks(1);
}

function release(run: AnyExampleRun, key: Key): void {
    run.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    run.runTicks(1);
}

function tapKey(run: AnyExampleRun, key: Key): void {
    press(run, key);
    release(run, key);
}

function screenOf(run: AnyExampleRun): {readonly x: number, readonly y: number} {
    return componentsOf(run, ScreenSize, Camera)[0];
}

function pointAt(run: AnyExampleRun, partOfWidth: number, pointerKind: PointerKind = PointerKind.Mouse): void {
    const {x, y} = screenOf(run);
    run.input.enqueue({type: "pointerDown", button: PointerButton.Left, x: x * partOfWidth, y: y * HALF, pointerKind, ...NO_MODIFIERS});
    run.runTicks(1);
}

function dragTo(run: AnyExampleRun, partOfWidth: number): void {
    const {x, y} = screenOf(run);
    run.input.enqueue({type: "pointerMove", x: x * partOfWidth, y: y * HALF, ...NO_MODIFIERS});
    run.runTicks(1);
}

function letGo(run: AnyExampleRun, partOfWidth: number): void {
    const {x, y} = screenOf(run);
    run.input.enqueue({type: "pointerUp", button: PointerButton.Left, x: x * partOfWidth, y: y * HALF, ...NO_MODIFIERS});
    run.runTicks(1);
}

function worldXAt(run: AnyExampleRun, partOfWidth: number): number {
    return screenOf(run).x * (partOfWidth - HALF);
}

function connectPad(run: AnyExampleRun): void {
    run.input.enqueue({type: "gamepadConnected", pad: PAD, id: "test pad", standardMapping: true});
    run.runTicks(1);
}

function pushStick(run: AnyExampleRun, value: number): void {
    run.input.enqueue({type: "gamepadAxis", pad: PAD, axis: GamepadAxis.LeftX, value});
}

function litLabels(run: AnyExampleRun): readonly string[] {
    return entitiesWith(run, ActionLabel).flatMap(entity => {
        const box = run.world.entityManager.getComponent<UiBox>(entity, UiBox)!, label = run.world.entityManager.getComponent<ActionLabel>(entity, ActionLabel)!;
        return ((box.background as number) & RGB_MASK) === LIT_BOX_RGB ? [label.action] : [];
    });
}

function shownDevice(run: AnyExampleRun): string {
    return componentsOf(run, UiText, DeviceText)[0].text;
}

function expectInField(run: AnyExampleRun): void {
    const {x, y} = placeOfWalker(run), halfHeight = screenOf(run).y;
    expect([Math.abs(x) <= screenOf(run).x * HALF - HALF_FIGURE_UNITS + NEAR_UNITS, y <= 0, y >= -halfHeight]).toEqual([true, true, true]);
}

function movedUnits(run: AnyExampleRun, ticks: number): number {
    const before = placeOfWalker(run).x;
    run.runTicks(ticks);
    return placeOfWalker(run).x - before;
}

for (const [backend, start] of BACKENDS) {
    describe(`the figure on ${backend}`, () => {
        const startSettled = async (scene: FigureScene) => {
            const run = await start(scene);
            run.runTicks(SETTLING_TICKS);
            return run;
        };

        for (const scene of SCENES) {
            test(`the scene ${scene} runs and draws every figure`, async () => {
                const run = await startSettled(scene);
                run.runTicks(RUN_TICKS);
                expect([run.lastFrame() === undefined, componentsOf(run, Sprite, SpriteAnimator).every(({image}) => image !== undefined)]).toEqual([false, true]);
            }, RUN_TIMEOUT_MS);
        }

        test("the ground passes by one stride per loop of the walk, and stands when the figure does", async () => {
            const run = await startSettled("walk"), [animator] = componentsOf(run, SpriteAnimator), [stride] = componentsOf(run, Stride);
            const ground = () => componentsOf(run, LocalPosition, Passing)[componentsOf(run, Passing).findIndex(({share}) => share === 1)].x;
            const passedIn = (ticks: number) => {
                const before = ground();
                run.runTicks(ticks);
                return before - ground();
            };
            expect(passedIn(TICKS_OF_LOOP)).toBeCloseTo(stride.unitsPerLoop, NEAR_DIGITS);
            animator.speed = 2;
            expect(passedIn(TICKS_OF_LOOP)).toBeCloseTo(stride.unitsPerLoop * 2, NEAR_DIGITS);
            animator.speed = -1;
            expect(passedIn(TICKS_OF_LOOP)).toBeCloseTo(-stride.unitsPerLoop, NEAR_DIGITS);
            animator.playing = false;
            expect(passedIn(TICKS_OF_LOOP)).toBe(0);
        }, RUN_TIMEOUT_MS);

        test("the scenery stays around the figure at any speed", async () => {
            const run = await startSettled("walk"), [animator] = componentsOf(run, SpriteAnimator), [stride] = componentsOf(run, Stride);
            for (const value of EXTREME_NUMBERS) {
                animator.speed = value;
                stride.unitsPerLoop = value;
                run.runTicks(STEP_TICKS);
                expect(componentsOf(run, LocalPosition, Passing).every(({x}) => Math.abs(x) <= RUN_TICKS)).toBe(true);
            }
        }, RUN_TIMEOUT_MS);

        for (const [way, playAgain] of [["the action playAgain", (run: AnyExampleRun) => tapKey(run, Key.Space)], ["a click", (run: AnyExampleRun) => pointAt(run, HALF)]] as const) {
            test(`the clip that plays once stops on its last frame until ${way} starts all of them again`, async () => {
                const run = await startSettled("clips"), animators = componentsOf(run, SpriteAnimator, PlaysAgain);
                const loops = animators.map(({animation, clip}) => animation!.clipNamed(clip)!.loop);
                expect(loops).toEqual([LoopMode.PingPong, LoopMode.Loop, LoopMode.Once]);
                run.runTicks(TICKS_OF_JUMP_CLIP);
                expect([animators.map(({playing}) => playing), animators[2].frame]).toEqual([[true, true, false], LAST_JUMP_FRAME]);
                playAgain(run);
                expect(animators.map(({playing, frame}) => [playing, frame])).toEqual([[true, 0], [true, 0], [true, 0]]);
            }, RUN_TIMEOUT_MS);
        }

        test("the keys move the figure, turn it and light up their labels", async () => {
            const run = await startSettled("move");
            expect([clipOfWalker(run), litLabels(run)]).toEqual(["idle", []]);
            press(run, Key.Right);
            expect([movedUnits(run, STEP_TICKS) > 1, clipOfWalker(run), litLabels(run)]).toEqual([true, "walk", ["moveRight"]]);
            release(run, Key.Right);
            expect(clipOfWalker(run)).toBe("idle");
            press(run, Key.A);
            expect([movedUnits(run, STEP_TICKS) < -1, clipOfWalker(run)]).toEqual([true, "walkLeft"]);
            release(run, Key.A);
            run.runTicks(TICKS_OF_GLOW);
            expect([clipOfWalker(run), litLabels(run)]).toEqual(["idleLeft", []]);
        }, RUN_TIMEOUT_MS);

        test("the figure stops at the edge of the field", async () => {
            const run = await startSettled("move");
            press(run, Key.Right);
            run.runTicks(TICKS_TO_CROSS_FIELD);
            expect([placeOfWalker(run).x, clipOfWalker(run)]).toEqual([screenOf(run).x * HALF - HALF_FIGURE_UNITS, "idle"]);
        }, RUN_TIMEOUT_MS);

        test("the figure jumps, lands and waves", async () => {
            const run = await startSettled("move");
            tapKey(run, Key.Space);
            run.runTicks(TICKS_IN_THE_AIR);
            expect([placeOfWalker(run).y < -1, clipOfWalker(run), litLabels(run)]).toEqual([true, "air", ["jump"]]);
            run.runTicks(TICKS_TO_LAND);
            expect([placeOfWalker(run).y, clipOfWalker(run)]).toEqual([0, "idle"]);
            tapKey(run, Key.E);
            run.runTicks(STEP_TICKS);
            expect([clipOfWalker(run), litLabels(run)]).toEqual(["wave", ["wave"]]);
            run.runTicks(TICKS_OF_WAVE);
            expect(clipOfWalker(run)).toBe("idle");
        }, RUN_TIMEOUT_MS);

        test("the figure walks to a click or a tap, and follows the pointer while it is held", async () => {
            const run = await startSettled("move");
            pointAt(run, QUARTER);
            letGo(run, QUARTER);
            expect([clipOfWalker(run), litLabels(run)]).toEqual(["walkLeft", ["walkThere"]]);
            run.runTicks(TICKS_TO_CROSS_FIELD);
            expect([Math.abs(placeOfWalker(run).x - worldXAt(run, QUARTER)) < NEAR_UNITS, clipOfWalker(run)]).toEqual([true, "idleLeft"]);
            pointAt(run, HALF, PointerKind.Touch);
            expect(shownDevice(run)).toBe("Last used: touch");
            dragTo(run, 1 - QUARTER);
            run.runTicks(TICKS_TO_CROSS_FIELD);
            expect([Math.abs(placeOfWalker(run).x - worldXAt(run, 1 - QUARTER)) < NEAR_UNITS, clipOfWalker(run)]).toEqual([true, "idle"]);
        }, RUN_TIMEOUT_MS);

        test("a stick that is pushed half walks slower, and the text names the gamepad", async () => {
            const run = await startSettled("move");
            expect(shownDevice(run)).toBe("Last used: keyboard or mouse");
            connectPad(run);
            pushStick(run, HALF_STICK);
            run.runTicks(1);
            const [half, lit] = [movedUnits(run, STEP_TICKS), litLabels(run)];
            pushStick(run, FULL_STICK);
            run.runTicks(1);
            const full = movedUnits(run, STEP_TICKS);
            expect(half).toBeCloseTo(full * HALF, NEAR_DIGITS);
            expect([full > 1, lit, shownDevice(run)]).toEqual([true, ["moveRight"], "Last used: gamepad"]);
            pushStick(run, PULLED_STICK);
            run.runTicks(1);
            expect(movedUnits(run, STEP_TICKS)).toBeCloseTo(-full, NEAR_DIGITS);
            pushStick(run, 0);
            run.input.enqueue({type: "gamepadButton", pad: PAD, button: GamepadButton.South, pressed: true, value: 1});
            run.runTicks(TICKS_IN_THE_AIR);
            expect(clipOfWalker(run)).toBe("airLeft");
            tapKey(run, Key.D);
            expect(shownDevice(run)).toBe("Last used: keyboard or mouse");
        }, RUN_TIMEOUT_MS);

        for (const field of WALKER_FIELDS) {
            test(`the figure stays in the field with any ${field}, and moves again afterwards`, async () => {
                const run = await startSettled("move"), [walker] = componentsOf(run, Walker), usual = walker[field];
                for (const value of EXTREME_NUMBERS) {
                    walker[field] = value;
                    for (const key of [Key.Right, Key.Space, Key.Left]) {
                        press(run, key);
                        for (let tick = 0; tick < STEP_TICKS; tick++) {
                            run.runTicks(1);
                            expectInField(run);
                        }
                        release(run, key);
                    }
                    pointAt(run, QUARTER);
                    run.runTicks(STEP_TICKS);
                    letGo(run, QUARTER);
                    expectInField(run);
                }
                walker[field] = usual;
                run.runTicks(TICKS_TO_CROSS_FIELD);
                expect([Math.abs(placeOfWalker(run).x - worldXAt(run, QUARTER)) < NEAR_UNITS, placeOfWalker(run).y]).toEqual([true, 0]);
                press(run, Key.Right);
                expect(movedUnits(run, STEP_TICKS)).toBeGreaterThan(1);
            }, RUN_TIMEOUT_MS);
        }
    });
}
