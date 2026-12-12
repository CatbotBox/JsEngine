import {describe, expect, test} from "../../engine/testing/harness";
import {blueprintFileText, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {GENERATED_LINE_BREAK} from "../generate/generatedModule";
import {
    BLUEPRINT_FIXTURES_UPDATE_COMMAND,
    blueprintFixtureNames,
    blueprintFixtureText,
    compileBlueprintFixture,
    expectedBlueprintFixturePath,
    expectedBlueprintFixtureSource,
    withLineFeeds,
} from "./blueprintFixtures";
import {nodeAtLine} from "./blueprintLines";
import {BLUEPRINTS_GENERATED_HEADER} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";

interface MappedLine {
    readonly text: string;
    readonly nodeId: string;
}

interface CompileCase {
    readonly name: string;
    readonly mapped: readonly MappedLine[];
}

const LF = "\n";
const FIRST_LINE = 1;

const CASES: readonly CompileCase[] = [
    {name: "actions", mapped: [
        {text: "this._jumpPressed = input.actionPressed(this._actions.jump);", nodeId: "jumpPressed"},
        {text: "this._moveUpSteps = actionSteps(this.world, input, this._actions.moveUp);", nodeId: "upStep"},
        {text: "console.log(\"jump released\");", nodeId: "releasedLog"},
        {text: "for (let remaining = this._moveUpSteps; remaining > NO_STEPS; remaining--) {", nodeId: "upStep"},
    ]},
    {name: "begin", mapped: [
        {text: "Vec.copy(row.localScale.xyz, row.starter.startScale);", nodeId: "grow"},
        {text: "commandBufferOf(this.world).addComponent(row.entity, new StarterStarted());", nodeId: "begin"},
    ]},
    {name: "data", mapped: []},
    {name: "entities", mapped: [
        {text: "const localScale = tryGetComponentForWrite(this._localScaleLookup, row.tracker.target);", nodeId: "push"},
        {text: "if (velocity !== undefined) velocity.xUnitsPerSecond += 1;", nodeId: "nudge"},
        {text: "if (this._spriteLookup.tryGetComponent(row.tracker.target, READ_ONLY) !== undefined) {", nodeId: "whenSprite"},
    ]},
    {name: "fields", mapped: [
        {text: "row.velocity.xUnitsPerSecond = this._physicsSettingsResource.contactHertz;", nodeId: "setSpeed"},
        {text: "console.log(row.sprite?.opacity ?? 0);", nodeId: "printOpacity"},
    ]},
    {name: "flow", mapped: [
        {text: "} else {", nodeId: "whenOver"},
        {text: "row.counter.count = row.counter.count + 1;", nodeId: "store"},
        {text: "if (!(row.counter.count > row.counter.limit)) {", nodeId: "unlessOver"},
    ]},
    {name: "math", mapped: [
        {text: "console.log((-(row.calculator.left + row.calculator.right)) * (row.calculator.left - (-2)));", nodeId: "printNested"},
    ]},
    {name: "spawning", mapped: [
        {text: "Vec.copy(spawned.rootComponent(LocalPosition).xyz, row.localPosition.xyz);", nodeId: "spawnShot"},
        {text: "commandBufferOf(this.world).setComponent(spawned.root, new Parent(row.entity));", nodeId: "parentShot"},
        {text: "commandBufferOf(this.world).addComponent(spawned.root, new Velocity());", nodeId: "tagShot"},
        {text: "added.shot = (row.spawner.copySpawnerShot as PrefabAsset | undefined);", nodeId: "copySpawner"},
        {text: "commandBufferOf(this.world).addComponent(spawned.root, added);", nodeId: "copySpawner"},
        {text: "commandBufferOf(this.world).setEnabledState(row.entity, DISABLED);", nodeId: "hide"},
        {text: "commandBufferOf(this.world).destroyEntity(row.entity);", nodeId: "remove"},
    ]},
    {name: "tick", mapped: [
        {text: "Vec.addInto(row.localPosition.xyz, row.localPosition.xyz, VEC3_VALUE);", nodeId: "nudge"},
        {text: "console.log(row.localPosition.xyz);", nodeId: "report"},
    ]},
    {name: "variables", mapped: [
        {text: "row.keeper.label = \"kept \\\"safe\\\"\";", nodeId: "setLabel"},
        {text: "Vec.copy(row.keeper.aim, VEC2_VALUE);", nodeId: "setAim"},
    ]},
    {name: "vectors", mapped: [
        {text: "Vec.copy(row.localPosition.xyz, Vec.set3(MADE_VEC3, Vec.x(row.localPosition.xyz) + 1, Vec.y(row.localPosition.xyz), 0));", nodeId: "move"},
        {text: "Vec.copy(row.walker.aim, makeVec2(MADE_VEC2, Vec.y(row.walker.aim), Vec.x(row.walker.aim)));", nodeId: "setAim"},
        {text: "console.log(Vec.y(VEC2_VALUE));", nodeId: "reportCorner"},
    ]},
];

function nodeOfLine(compiled: CompiledBlueprint, text: string): string | undefined {
    const index = withLineFeeds(compiled.source).split(LF).findIndex(line => line.trim() === text);
    return index < 0 ? undefined : nodeAtLine(compiled.nodeMap, index + FIRST_LINE);
}

describe("compileBlueprint", () => {
    test("every fixture has a case", () => {
        expect(CASES.map(({name}) => name)).toEqual(blueprintFixtureNames());
    });

    for (const {name, mapped} of CASES) {
        test(`${name}: compiles to the checked-in source`, () => {
            const compiled = compileBlueprintFixture(name);
            expect(compiled.problems).toEqual([]);
            const source = withLineFeeds(compiled.source), expected = expectedBlueprintFixtureSource(name);
            if (source !== expected) console.error(`${expectedBlueprintFixturePath(name)} differs from the compiled source; if the change is intended, run ${BLUEPRINT_FIXTURES_UPDATE_COMMAND}`);
            expect(source).toBe(expected);
        });

        test(`${name}: the fixture is written in the blueprint file encoding`, () => {
            const text = blueprintFixtureText(name);
            expect(blueprintFileText(parseBlueprintFile(text))).toBe(text);
        });

        if (mapped.length > 0) {
            test(`${name}: the node map points generated lines at their nodes`, () => {
                const compiled = compileBlueprintFixture(name);
                expect(mapped.map(({text}) => nodeOfLine(compiled, text))).toEqual(mapped.map(({nodeId}) => nodeId));
            });
        }
    }

    test("the output is CRLF text that starts with the blueprints header", () => {
        const {source} = compileBlueprintFixture("tick");
        expect(source.startsWith(BLUEPRINTS_GENERATED_HEADER)).toBe(true);
        expect(source.endsWith(GENERATED_LINE_BREAK)).toBe(true);
        expect(source.split(GENERATED_LINE_BREAK).some(line => line.includes(LF))).toBe(false);
    });

    test("compiling twice gives the same text and node map", () => {
        const first = compileBlueprintFixture("flow");
        const second = compileBlueprintFixture("flow");
        expect(second.source).toBe(first.source);
        expect(second.nodeMap).toEqual(first.nodeMap);
    });
});
