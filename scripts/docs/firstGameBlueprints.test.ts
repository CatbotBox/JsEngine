import {existsSync} from "fs";
import {join} from "path";
import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {EntityQuery} from "../../src/engine/core";
import type {Component, ComponentCtor, Entity} from "../../src/engine/core";
import {Key, NO_MODIFIERS} from "../../src/engine/input";
import {sceneEntitiesInCreationOrder} from "../../src/engine/scene";
import {LocalPosition} from "../../src/engine/translation";
import {UiText} from "../../src/engine/ui";
import {Coin} from "../../docs/examples/first-game-blueprints/generated/blueprints/coin";
import {Score} from "../../docs/examples/first-game-blueprints/generated/resources";
import {DOCS_FOLDER, runExampleOnCells, stopExampleWorlds} from "./exampleRun";
import type {ExampleRun} from "./exampleRun";

const CODE_VERSION = "examples/first-game";
const BLUEPRINT_VERSION = "examples/first-game-blueprints";
const SCRIPTS_FOLDER = "scripts";
const SETTLING_TICKS = 2;
const DIGITS = 3;
const PICKED_UP_ONCE = 1;
const RUN_TIMEOUT_MS = 60_000;
const KEY_PRESSES: readonly (readonly [keys: readonly Key[], ticks: number])[] = [
    [[Key.Right], 55], [[Key.Down], 25], [[Key.Left], 40], [[], 10], [[Key.Up], 90], [[Key.D, Key.S], 60], [[Key.Left, Key.Right], 15], [[Key.A, Key.S], 50], [[Key.W], 20],
];

type AnyRun = ExampleRun<unknown>;

interface Seen {
    readonly places: readonly (readonly number[])[];
    readonly text: string | undefined;
}

afterEach(stopExampleWorlds);

function entitiesWith({world}: AnyRun, ...components: readonly ComponentCtor<Component>[]): readonly Entity[] {
    const found: Entity[] = [];
    new EntityQuery(world, components).stream({}, {includeEntity: true}).forEach(({entity}) => found.push(entity));
    return found;
}

function seenIn(run: AnyRun): Seen {
    const {entityManager} = run.world;
    const places = sceneEntitiesInCreationOrder(run.world).flatMap(entity => {
        const position = entityManager.getComponent<LocalPosition>(entity, LocalPosition);
        return position === undefined ? [] : [[position.x, position.y, position.z]];
    });
    return {places, text: entitiesWith(run, UiText).map(entity => entityManager.getComponent<UiText>(entity, UiText)!.text).join()};
}

function press(run: AnyRun, key: Key): void {
    run.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
}

function release(run: AnyRun, key: Key): void {
    run.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}

function playKeys(run: AnyRun): readonly Seen[] {
    return KEY_PRESSES.flatMap(([keys, ticks]) => {
        keys.forEach(key => press(run, key));
        const seen = Array.from({length: ticks}, () => {
            run.runTicks(1);
            return seenIn(run);
        });
        keys.forEach(key => release(run, key));
        return seen;
    });
}

async function startedBlueprints(): Promise<AnyRun> {
    const run = await runExampleOnCells(BLUEPRINT_VERSION);
    run.runTicks(SETTLING_TICKS);
    return run;
}

describe("the first game made of blueprints", () => {
    test("it has no scripts", () => {
        expect([existsSync(join(DOCS_FOLDER, CODE_VERSION, SCRIPTS_FOLDER)), existsSync(join(DOCS_FOLDER, BLUEPRINT_VERSION, SCRIPTS_FOLDER))]).toEqual([true, false]);
    });

    test("the same key presses give the same places, score and text as in the code version, in every tick", async () => {
        const [code, blueprints] = [playKeys(await runExampleOnCells(CODE_VERSION)), playKeys(await runExampleOnCells(BLUEPRINT_VERSION))];
        expect(blueprints.map(({text}) => text)).toEqual(code.map(({text}) => text));
        const rounded = (seen: readonly Seen[]) => seen.map(({places}) => places.map(place => place.map(axis => Number(axis.toFixed(DIGITS)))));
        expect(rounded(blueprints)).toEqual(rounded(code));
        expect(Number(/\d+/.exec(blueprints.at(-1)?.text ?? "")?.[0])).toBeGreaterThan(PICKED_UP_ONCE);
    }, RUN_TIMEOUT_MS);

    test("coins that are picked up in the same tick all count, each with its own value, and each jumps away", async () => {
        const run = await startedBlueprints(), {entityManager} = run.world;
        const added = [2, 5].map(value => entityManager.createEntity("another coin", [Object.assign(new Coin(), {value}), new LocalPosition(1, 0, 0)]));
        run.runTicks(1);
        expect([run.world.resources.get(Score).points, seenIn(run).text]).toEqual([7, "Score: 7"]);
        expect(added.map(coin => entityManager.getComponent<LocalPosition>(coin, LocalPosition)!.x !== 1)).toEqual([true, true]);
    }, RUN_TIMEOUT_MS);

    test("Escape quits", async () => {
        const run = await startedBlueprints();
        let quits = 0;
        run.world.requestQuit = () => {
            quits++;
        };
        run.runTicks(1);
        expect(quits).toBe(0);
        press(run, Key.Escape);
        run.runTicks(1);
        expect(quits).toBe(1);
    }, RUN_TIMEOUT_MS);
});
