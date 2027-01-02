import {createSystems, NetworkRoles, NULL_ENTITY, World} from "../core";
import type {Entity} from "../core";
import {inputMapOf} from "../input/inputMapDefinitions";
import {resolveInputAction} from "../input/inputActionResolution";
import {Key} from "../input/key";
import {ActionInput, writeActionInputValue} from "../network/actionInput";
import {InterpolatedGhost} from "../network/interpolatedGhost";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {InteractionRules} from "./interactionRules";
import {ANY_TOOL, InteractionSpot, NO_TOOL} from "./interactionSpot";
import {InteractionSystem} from "./interactionSystem";
import {Interactor} from "./interactor";
import {DepthUse, nearestSpots} from "./nearestSpot";
import type {SpotPlace} from "./nearestSpot";
import {pressTimingAt, PressTiming, ticksOf} from "./timedPress";

const TICK_MS = 1000 / 60;
const PICK = "pick";
const WRENCH = "wrench";
const PRESSED = 1;
const RELEASED = 0;
const ALL_ALLOWED = (): boolean => true;

function place(x: number, changes: Partial<SpotPlace> = {}): SpotPlace {
    return {x, y: 0, z: 0, tool: ANY_TOOL, exceptTool: NO_TOOL, reachUnits: 5, ...changes};
}

function found(spots: readonly SpotPlace[], tool: string, depth: DepthUse = DepthUse.Ignored) {
    return nearestSpots(spots, {x: 0, y: 0, z: 0, tool, depth}, ALL_ALLOWED);
}

describe("nearestSpots", () => {
    test("takes the nearest spot in reach", () => {
        const near = place(2), far = place(4);
        expect(found([far, near, place(6)], NO_TOOL)).toEqual({fitting: near, forOtherTool: undefined});
    });

    test("prefers a spot for the tool in hand and names the one another tool would open", () => {
        const heap = place(1, {tool: PICK}), pipe = place(3, {tool: WRENCH});
        expect(found([heap, pipe], WRENCH)).toEqual({fitting: pipe, forOtherTool: heap});
    });

    test("leaves out a spot that has nothing for the tool in hand", () => {
        const peg = place(1, {exceptTool: PICK});
        expect([found([peg], PICK).fitting, found([peg], WRENCH).fitting]).toEqual([undefined, peg]);
    });

    test("chooses the same of two equally near spots in any order, so a server and its players agree", () => {
        const left = place(-2), right = place(2);
        expect([found([left, right], NO_TOOL).fitting, found([right, left], NO_TOOL).fitting]).toEqual([left, left]);
    });

    test("counts depth only when asked", () => {
        const deep = place(1, {z: 20});
        expect([found([deep], NO_TOOL).fitting, found([deep], NO_TOOL, DepthUse.Counted).fitting]).toEqual([deep, undefined]);
    });
});

test("a press is judged by its tick alone", () => {
    const window = {opensTick: 10, bestTick: 20, closesTick: 30, perfectWithinTicks: 2};
    expect([9, 10, 17, 18, 22, 23, 30, 31].map(tick => pressTimingAt(tick, window))).toEqual([
        PressTiming.TooEarly, PressTiming.Good, PressTiming.Good, PressTiming.Perfect, PressTiming.Perfect, PressTiming.Good, PressTiming.Good, PressTiming.TooLate,
    ]);
    expect(ticksOf(250, 60)).toBe(15);
});

describe("InteractionSystem", () => {
    function rig() {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(inputMapOf({use: {keys: [Key.E]}}));
        createSystems(world, [LocalToWorldSystem, InteractionSystem], NetworkRoles.ClientAndServer);
        const use = resolveInputAction(world, "use"), entities = world.entityManager;
        const spot = (x: number, tool: string): Entity => entities.createEntity("spot", [new LocalPosition(x), new LocalToWorld(), Object.assign(new InteractionSpot(), {tool, reachUnits: 5})]);
        const person = entities.createEntity("person", [new LocalPosition(), new ActionInput(), Object.assign(new Interactor(), {tool: PICK})]);
        const interactor = (): Interactor => entities.getComponent<Interactor>(person, Interactor)!;
        const hold = (value: number): void => void writeActionInputValue(entities.getComponent<ActionInput>(person, ActionInput)!, use, value);
        return {world, entities, person, spot, interactor, hold, step: () => world.step(TICK_MS)};
    }

    test("tells what is in reach, and a press counts for one tick", () => {
        const {spot, interactor, hold, step} = rig(), heap = spot(3, PICK), pipe = spot(1, WRENCH);
        step();
        step();
        expect([interactor().spot, interactor().spotForOtherTool, interactor().isPressed]).toEqual([heap, pipe, false]);
        const presses = [PRESSED, PRESSED, RELEASED, PRESSED].map(value => {
            hold(value);
            step();
            return interactor().isPressed;
        });
        expect(presses).toEqual([true, false, false, true]);
    });

    test("leaves out what a rule of the game forbids this person", () => {
        const {world, person, spot, interactor, step} = rig(), empty = spot(1, PICK), full = spot(3, PICK);
        world.resources.getOrCreate(InteractionRules).add((who, what) => who !== person || what !== empty);
        step();
        step();
        expect(interactor().spot).toBe(full);
    });

    test("finds nothing out of reach, and leaves the characters of others alone", () => {
        const {entities, person, spot, interactor, step} = rig();
        spot(9, PICK);
        step();
        step();
        expect(interactor().spot).toBe(NULL_ENTITY);
        entities.addComponent(person, new InterpolatedGhost());
        spot(1, PICK);
        step();
        step();
        expect(interactor().spot).toBe(NULL_ENTITY);
    });
});
