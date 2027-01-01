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

const LF = "\n";
const FIRST_LINE = 1;

const NODES_BY_LINE_START: Readonly<Record<string, readonly (readonly [lineStart: string, nodeId: string])[] | undefined>> = {
    actions: [
        ["this._jumpPressed ", "jumpPressed"], ["this._moveUpSteps ", "upStep"], ['console.log("jump released")', "releasedLog"], ["for (let remaining ", "upStep"],
    ],
    audio: [
        ["if (clip !== ", "chime"], ["this.world.", "startSong"], ["this.world.resources.getOrCreate(MusicPlayer).track = undefined;", "silence"],
    ],
    begin: [
        ["Vec.copy(row.", "grow"], ["commandBufferOf(", "begin"],
    ],
    contacts: [
        ["private readonly _contacts ", "entered"], ["this._stayedContacts ", "stayed"], ["if (this._exitedContacts.", "exited"], ["console.log(", "touched"],
    ],
    customEvents: [
        ["this._rangCalls ", "rang"], ["if (this._quietCalls[call].", "quiet"], ["Alarm.raiseQuiet(", "raiseQuiet"],
    ],
    entities: [
        ["const localScale ", "push"], ["if (velocity ", "nudge"], ["if (globalThis.JSENGINE_BLUEPRINT_TRACE ", "whenSprite"],
    ],
    fields: [
        ["row.velocity.", "setSpeed"], ["console.log(", "printOpacity"],
    ],
    flow: [
        ["} else {", "whenOver"], ["row.counter.", "store"], ["if (!(globalThis.", "unlessOver"],
    ],
    functions: [
        ["export function ", "addEntry"], ["if (scorer_2 ", "rankHigh"], ["return globalThis.JSENGINE_BLUEPRINT_TRACE ? returnFromTracedFunction(trace, {passed: ", "passing"],
        ["if (globalThis.", "addEntry"], ["const addPointsResult ", "score"], ["addPoints(world,", "bonus"],
    ],
    logicAndText: [
        ["row.judge.both ", "setBoth"], ["row.judge.gap ", "setGap"], ["row.judge.label ", "setLabel"],
    ],
    math: [
        ['console.log(globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, "nested")', "printNested"],
    ],
    predicted: [
        ["if (!this._predictionTick.", "announce"], ["console.log(", "announce"], ["const spawned ", "spawnBullet"], ["if (clip !== ", "shot"],
    ],
    predictedReplay: [
        ["if (commandBufferOf(", "begin"], ["console.log(", "greet"], ["commandBufferOf(this.world).destroyEntity(", "remove"],
    ],
    queries: [
        ["private readonly _velocityQuery ", "each"], ["for (const eachArchetype ", "each"], ["for (let eachRow ", "each"], ["const eachEntity ", "each"], ["row.seeker.", "visit"],
        ["for (let doomedRow ", "doomed"], ["commandBufferOf(", "destroy"], ["return globalThis.JSENGINE_BLUEPRINT_TRACE ? returnFromTracedFunction(trace, traceValue(", "hit"],
    ],
    raycast: [
        ["if (this._probeCasts.", "probe"], ["const hit = ", "probe"], ["Vec.copy(row.", "stick"],
    ],
    resourceChanged: [
        ["private readonly _physicsSettingsContactHertzChange ", "hertzChanged"], ["this._physicsSettingsGravityUnitsPerSecondSquaredChanged ", "gravityChanged"], ["if (this._physicsSettingsContactHertzChanged)", "hertzChanged"],
    ],
    resources: [
        ["Vec.addInto(this._physicsSettingsResource.", "lighten"], ["this._physicsSettingsResource.solverSubsteps ", "refine"], ["world.resources.get(PhysicsSettings).contactHertz ", "faster"],
    ],
    scene: [
        ["loadScene(this.", "next"], ["this.world.", "leave"],
    ],
    scripts: [
        ["const awardBonusResult ", "bonus"], ['announce("scored")', "say"],
    ],
    spawning: [
        ["Vec.copy(spawned.", "spawnShot"], ["commandBufferOf(", "parentShot"], ["commandBufferOf(this.world).addComponent(", "tagShot"], ["added.shot ", "copySpawner"],
        ['commandBufferOf(this.world).addComponent((globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, "spawnShot", "spawned", spawned.root) : spawned.root), added)', "copySpawner"],
        ["commandBufferOf(this.world).setEnabledState(", "hide"], ["commandBufferOf(this.world).destroyEntity(", "remove"],
    ],
    tickValues: [
        ["this._rightAxis ", "startAxis"], ["this._tickSeconds ", "seconds"], ["const rightAxis ", "travelAxis"], ["const tickSeconds ", "travelSeconds"],
    ],
    tick: [
        ["Vec.addInto(", "nudge"], ["console.log(", "report"],
    ],
    tweens: [
        ["TweenRotation.", "turn"], ["TweenScale.", "grow"], ["TweenUiOffset.", "slide"],
    ],
    ui: [
        ["this._changeEvents ", "changed"], ["if (uiEvent.", "clicked"], ["row.panel.level ", "store"],
    ],
    variables: [
        ["row.keeper.label ", "setLabel"], ["Vec.copy(row.", "setAim"],
    ],
    vectors: [
        ["Vec.copy(row.", "move"], ["Vec.copy(row.walker.", "setAim"], ['console.log((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, "corner")', "reportCorner"],
    ],
};

describe("compileBlueprint", () => {
    for (const name of blueprintFixtureNames()) {
        const compiled = compileBlueprintFixture(name), source = withLineFeeds(compiled.source);

        test(`${name}: compiles to the checked-in source`, () => {
            expect(compiled.problems).toEqual([]);
            const expected = expectedBlueprintFixtureSource(name);
            if (source !== expected) console.error(`${expectedBlueprintFixturePath(name)} differs from the compiled source; if the change is intended, run ${BLUEPRINT_FIXTURES_UPDATE_COMMAND}`);
            expect(source).toBe(expected);
        });

        const expectedNodes = NODES_BY_LINE_START[name];
        if (expectedNodes === undefined) continue;
        test(`${name}: the node map points generated lines at their nodes`, () => {
            const lines = source.split(LF).map(line => line.trim());
            const nodeIds = expectedNodes.map(([lineStart]) => nodeAtLine(compiled.nodeMap, lines.findIndex(line => line.startsWith(lineStart)) + FIRST_LINE));
            expect(nodeIds).toEqual(expectedNodes.map(([, nodeId]) => nodeId));
        });
    }

    test("every fixture is written in the blueprint file encoding", () => {
        expect(blueprintFixtureNames().filter(name => blueprintFileText(parseBlueprintFile(blueprintFixtureText(name))) !== blueprintFixtureText(name))).toEqual([]);
    });

    test("the output is CRLF text that starts with the blueprints header", () => {
        const {source} = compileBlueprintFixture("tick");
        expect(source.startsWith(BLUEPRINTS_GENERATED_HEADER)).toBe(true);
        expect(source.endsWith(GENERATED_LINE_BREAK)).toBe(true);
        expect(source.split(GENERATED_LINE_BREAK).some(line => line.includes(LF))).toBe(false);
    });
});
