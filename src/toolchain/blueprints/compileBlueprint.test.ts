import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {GENERATED_LINE_BREAK} from "../generate/generatedModule";
import {nodeAtLine} from "./blueprintLines";
import {BLUEPRINTS_GENERATED_HEADER, compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

interface MappedLine {
    readonly text: string;
    readonly nodeId: string;
}

interface CompileCase {
    readonly name: string;
    readonly mapped: readonly MappedLine[];
}

const FIXTURES = join(__dirname, "fixtures");
const EXPECTED_FOLDER = join(FIXTURES, "generated");
const FIXTURE_FOLDER = "src/toolchain/blueprints/fixtures";
const INPUT_ACTIONS = ["jump", "moveUp"];
const CRLF = /\r\n/g;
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
    {name: "tick", mapped: [
        {text: "Vec.addInto(row.localPosition.xyz, row.localPosition.xyz, VEC3_VALUE);", nodeId: "nudge"},
        {text: "console.log(row.localPosition.xyz);", nodeId: "report"},
    ]},
    {name: "variables", mapped: [
        {text: "row.keeper.label = \"kept \\\"safe\\\"\";", nodeId: "setLabel"},
        {text: "Vec.copy(row.keeper.aim, VEC2_VALUE);", nodeId: "setAim"},
    ]},
];

function withLineFeeds(text: string): string {
    return text.replace(CRLF, LF);
}

function compileCase(name: string): CompiledBlueprint {
    const path = `${FIXTURE_FOLDER}/${name}.blueprint.json`;
    const document = parseBlueprintFile(readFileSync(join(FIXTURES, `${name}.blueprint.json`), "utf8"), path);
    return compileBlueprint(document, engineBlueprintCatalog(INPUT_ACTIONS), path);
}

function nodeOfLine(compiled: CompiledBlueprint, text: string): string | undefined {
    const index = withLineFeeds(compiled.source).split(LF).findIndex(line => line.trim() === text);
    return index < 0 ? undefined : nodeAtLine(compiled.nodeMap, index + FIRST_LINE);
}

describe("compileBlueprint", () => {
    for (const {name, mapped} of CASES) {
        test(`${name}: compiles to the checked-in source`, () => {
            const compiled = compileCase(name);
            expect(compiled.problems).toEqual([]);
            expect(withLineFeeds(compiled.source)).toBe(withLineFeeds(readFileSync(join(EXPECTED_FOLDER, `${name}.ts`), "utf8")));
        });

        if (mapped.length > 0) {
            test(`${name}: the node map points generated lines at their nodes`, () => {
                const compiled = compileCase(name);
                expect(mapped.map(({text}) => nodeOfLine(compiled, text))).toEqual(mapped.map(({nodeId}) => nodeId));
            });
        }
    }

    test("the output is CRLF text that starts with the blueprints header", () => {
        const {source} = compileCase("tick");
        expect(source.startsWith(BLUEPRINTS_GENERATED_HEADER)).toBe(true);
        expect(source.endsWith(GENERATED_LINE_BREAK)).toBe(true);
        expect(source.split(GENERATED_LINE_BREAK).some(line => line.includes(LF))).toBe(false);
    });

    test("compiling twice gives the same text and node map", () => {
        const first = compileCase("flow");
        const second = compileCase("flow");
        expect(second.source).toBe(first.source);
        expect(second.nodeMap).toEqual(first.nodeMap);
    });
});
