import {describe, expect, test} from "../../engine/testing/harness";
import {BlueprintTrace} from "../../engine/blueprints";
import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {World} from "../../engine/core";
import {Vec3} from "../../engine/math";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {LocalPosition} from "../../engine/translation";
import {traceBlueprintsInEachTest} from "../testing/blueprintGraphs";
import {BlueprintScope} from "./blueprintScope";
import {blueprintFixtureCatalog, blueprintFixtureText} from "./blueprintFixtures";
import {blueprintPaletteOf} from "./blueprintPalette";
import {Judge, JudgeSystem} from "./fixtures/generated/logicAndText";

const PATH = "blueprints/logicAndText.blueprint.json";
const GRAPH = "Judge";
const FIRST_OWNER = null;
const NO_BREAKPOINTS: readonly string[] = [];
const PLACE = [2, 3, 6] as const;
const TARGET = [2, 3, 10] as const;
const GAP = 4;
const LENGTH = 7;
const TRUTH_TABLE: readonly (readonly [left: boolean, right: boolean, both: boolean, either: boolean, opposite: boolean, neither: boolean])[] = [
    [false, false, false, false, true, true],
    [false, true, false, true, true, false],
    [true, false, false, true, false, false],
    [true, true, true, true, false, false],
];
const NEW_NODE_TYPES: readonly string[] = ["logic.and", "logic.or", "logic.not", "text.join", "vec3.distance"];

function judged(left: boolean, right: boolean): {readonly judge: Judge; readonly traces: BlueprintTrace} {
    const world = new World({platform: new MemoryPlatform()});
    const traces = world.resources.insert(new BlueprintTrace());
    traces.watch(GRAPH, FIRST_OWNER, NO_BREAKPOINTS);
    const system = world.getOrCreateSystem(JudgeSystem);
    const judge = Object.assign(new Judge(), {left, right, target: Vec3.alloc(...TARGET)});
    const entity = world.entityManager.createEntity("judge", [judge, new LocalPosition(...PLACE)]);
    system.update();
    return {judge: world.entityManager.getComponent<Judge>(entity, Judge)!, traces};
}

function expectJudged(): void {
    for (const [left, right, ...results] of TRUTH_TABLE) {
        const {judge} = judged(left, right);
        expect([judge.both, judge.either, judge.opposite, judge.neither]).toEqual(results);
        expect([judge.gap, judge.length]).toEqual([GAP, LENGTH]);
        expect([judge.label, judge.pair]).toEqual([`"a" \`\${b}\` \\ ${LENGTH} ${left}`, "1"]);
    }
}

describe("logic, distance and text nodes at runtime", () => {
    test("And, Or and Not follow their truth table; Distance measures to b, or from the origin with b unlinked; Join Text joins any values, with quotes and backticks as they are", expectJudged);

    test("the palette offers each of them once, Join Text with two parts", () => {
        const text = blueprintFixtureText("logicAndText");
        const palette = blueprintPaletteOf(new BlueprintScope(parseBlueprintFile(text, PATH), blueprintFixtureCatalog(), PATH));
        expect(palette.filter(entry => NEW_NODE_TYPES.includes(entry.type)).map(entry => entry.path)).toEqual([["Logic", "And"], ["Logic", "Not"], ["Logic", "Or"], ["Text", "Join Text"], ["Vectors", "Distance"]]);
        expect(palette.find(entry => entry.type === "text.join")!.pins.map(pin => pin.name)).toEqual(["part0", "part1", "text"]);
    });
});

describe("logic, distance and text nodes while traced", () => {
    traceBlueprintsInEachTest();

    test("they give the same results", expectJudged);

    test("their values can be looked at", () => {
        const {traces} = judged(true, false);
        const values = Object.fromEntries(traces.graphNamed(GRAPH).snapshot().nodes.map(node => [node.id, node.values]));
        expect([values.and, values.gap, values.pair]).toEqual([{result: false}, {distance: GAP}, {text: "1"}]);
    });
});
