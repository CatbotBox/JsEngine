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
    {name: "audio", mapped: [
        {text: "if (clip !== undefined) AudioOneShot.play(this.world, clip, {volume: 0.5});", nodeId: "chime"},
        {text: "this.world.resources.getOrCreate(MusicPlayer).track = (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"song\"), \"song\", \"value\", (row.jukebox.song as AudioClip | undefined), \"startSong\") : (row.jukebox.song as AudioClip | undefined));", nodeId: "startSong"},
        {text: "this.world.resources.getOrCreate(MusicPlayer).track = undefined;", nodeId: "silence"},
    ]},
    {name: "begin", mapped: [
        {text: "Vec.copy(row.localScale.xyz, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"startScale\"), \"startScale\", \"value\", row.starter.startScale, \"grow\") : row.starter.startScale));", nodeId: "grow"},
        {text: "commandBufferOf(this.world).addComponent(row.entity, new StarterStarted());", nodeId: "begin"},
    ]},
    {name: "contacts", mapped: [
        {text: "private readonly _contacts = new ContactEvents(this, [Bumper]);", nodeId: "entered"},
        {text: "this._stayedContacts = this._contacts.update().stayed;", nodeId: "stayed"},
        {text: "if (this._exitedContacts.subjectAt(contact_3) !== row.entity) continue;", nodeId: "exited"},
        {text: "console.log((globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, \"entered\", \"other\", this._enteredContacts.otherAt(contact)) : this._enteredContacts.otherAt(contact)));", nodeId: "touched"},
    ]},
    {name: "customEvents", mapped: [
        {text: "this._rangCalls = this.world.resources.getOrCreate(AlarmEvents).rang.take(this.world.time.tickCount);", nodeId: "rang"},
        {text: "if (this._quietCalls[call].entity !== row.entity) continue;", nodeId: "quiet"},
        {text: "Alarm.raiseQuiet(this.world, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"raiseQuiet\") : row.entity));", nodeId: "raiseQuiet"},
    ]},
    {name: "data", mapped: []},
    {name: "entities", mapped: [
        {text: "const localScale = tryGetComponentForWrite(this._localScaleLookup, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"target\"), \"target\", \"value\", row.tracker.target, \"push\") : row.tracker.target));", nodeId: "push"},
        {text: "if (velocity !== undefined) velocity.xUnitsPerSecond += 1;", nodeId: "nudge"},
        {text: "if (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"hasSprite\"), \"hasSprite\", \"value\", this._spriteLookup.tryGetComponent(tracePure(traceEnter(trace, \"target\"), \"target\", \"value\", row.tracker.target, \"hasSprite\"), READ_ONLY) !== undefined, \"whenSprite\") : this._spriteLookup.tryGetComponent(row.tracker.target, READ_ONLY) !== undefined) {", nodeId: "whenSprite"},
    ]},
    {name: "fields", mapped: [
        {text: "row.velocity.xUnitsPerSecond = (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"hertz\"), \"hertz\", \"value\", this._physicsSettingsResource.contactHertz, \"setSpeed\") : this._physicsSettingsResource.contactHertz);", nodeId: "setSpeed"},
        {text: "console.log(globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"opacity\"), \"opacity\", \"value\", row.sprite?.opacity ?? 0, \"printOpacity\") : row.sprite?.opacity ?? 0);", nodeId: "printOpacity"},
    ]},
    {name: "flow", mapped: [
        {text: "} else {", nodeId: "whenOver"},
        {text: "row.counter.count = globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"increment\"), \"increment\", \"result\", tracePure(traceEnter(trace, \"count\"), \"count\", \"value\", row.counter.count, \"increment\") + 1, \"store\") : row.counter.count + 1;", nodeId: "store"},
        {text: "if (!(globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"over\"), \"over\", \"result\", tracePure(traceEnter(trace, \"count\"), \"count\", \"value\", row.counter.count, \"over\") > tracePure(traceEnter(trace, \"limit\"), \"limit\", \"value\", row.counter.limit, \"over\"), \"unlessOver\") : row.counter.count > row.counter.limit)) {", nodeId: "unlessOver"},
    ]},
    {name: "functions", mapped: [
        {text: "export function addPoints(world: World, entity: Entity, points: number): number {", nodeId: "addEntry"},
        {text: "if (scorer_2 !== undefined) scorer_2.rank = \"high\";", nodeId: "rankHigh"},
        {text: "return globalThis.JSENGINE_BLUEPRINT_TRACE ? returnFromTracedFunction(trace, {passed: true, label: \"pass\"}) : {passed: true, label: \"pass\"};", nodeId: "passing"},
        {text: "if (globalThis.JSENGINE_BLUEPRINT_TRACE) trace = enterTracedFunction(world, trace, \"Scorer\", \"src/toolchain/blueprints/fixtures/functions.blueprint.json\");", nodeId: "addEntry"},
        {text: "const addPointsResult = addPoints(this.world, row.entity, 2);", nodeId: "score"},
        {text: "addPoints(world, entity, 5);", nodeId: "bonus"},
    ]},
    {name: "math", mapped: [
        {text: "console.log(globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"nested\"), \"nested\", \"result\", tracePure(traceEnter(trace, \"negated\"), \"negated\", \"result\", -tracePure(traceEnter(trace, \"sum\"), \"sum\", \"result\", tracePure(traceEnter(trace, \"left\"), \"left\", \"value\", row.calculator.left, \"sum\") + tracePure(traceEnter(trace, \"right\"), \"right\", \"value\", row.calculator.right, \"sum\"), \"negated\"), \"nested\") * tracePure(traceEnter(trace, \"difference\"), \"difference\", \"result\", tracePure(traceEnter(trace, \"left\"), \"left\", \"value\", row.calculator.left, \"difference\") - (-2), \"nested\"), \"printNested\") : (-(row.calculator.left + row.calculator.right)) * (row.calculator.left - (-2)));", nodeId: "printNested"},
    ]},
    {name: "predicted", mapped: [
        {text: "if (!this._predictionTick.isResimulating) {", nodeId: "announce"},
        {text: "console.log(\"glide\");", nodeId: "announce"},
        {text: "const spawned = spawnGhostOwnedLike(this.world, commandBufferOf(this.world), requirePrefab((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"bullet\"), \"bullet\", \"value\", (row.glider.bullet as PrefabAsset | undefined), \"spawnBullet\") : (row.glider.bullet as PrefabAsset | undefined)), \"spawnBullet.prefab\", \"src/toolchain/blueprints/fixtures/predicted.blueprint.json\"), row.entity);", nodeId: "spawnBullet"},
        {text: "if (clip !== undefined) AudioOneShot.play(this.world, clip);", nodeId: "shot"},
    ]},
    {name: "predictedReplay", mapped: [
        {text: "if (commandBufferOf(this.world).hasPendingWrite(row.entity, RepeaterStarted)) return Unchanged;", nodeId: "begin"},
        {text: "console.log(\"begun\");", nodeId: "greet"},
        {text: "commandBufferOf(this.world).destroyEntity((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"remove\") : row.entity));", nodeId: "remove"},
    ]},
    {name: "queries", mapped: [
        {text: "private readonly _velocityQuery = this.createEntityQuery([Velocity], [Sleeping]);", nodeId: "each"},
        {text: "for (const eachArchetype of this._velocityQuery.archetypes) {", nodeId: "each"},
        {text: "for (let eachRow = 0; eachRow < eachArchetype.enabledEntityCount; eachRow++, eachIndex++) {", nodeId: "each"},
        {text: "const eachEntity = eachArchetype.getEntityAtIndex(eachRow);", nodeId: "each"},
        {text: "row.seeker.visits += 1;", nodeId: "visit"},
        {text: "for (let doomedRow = 0; doomedRow < doomedArchetype.entityCountIncludingDisabled; doomedRow++) {", nodeId: "doomed"},
        {text: "commandBufferOf(world).destroyEntity((globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, \"doomed\", \"entity\", doomedEntity) : doomedEntity));", nodeId: "destroy"},
        {text: "return globalThis.JSENGINE_BLUEPRINT_TRACE ? returnFromTracedFunction(trace, traceValue(trace, \"scan\", \"index\", scanIndex)) : scanIndex;", nodeId: "hit"},
    ]},
    {name: "raycast", mapped: [
        {text: "if (this._probeCasts.raycast((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"here\"), \"here\", \"value\", row.localPosition.xyz, \"probe\") : row.localPosition.xyz), VEC3_VALUE, 10, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"probe\") : row.entity))) {", nodeId: "probe"},
        {text: "const hit = this._probeCasts.hit;", nodeId: "probe"},
        {text: "Vec.copy(row.localPosition.xyz, (globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, \"probe\", \"point\", hit.point) : hit.point));", nodeId: "stick"},
    ]},
    {name: "scene", mapped: [
        {text: "loadScene(this.world, \"scenes/next.scene.json\");", nodeId: "next"},
        {text: "this.world.requestQuit();", nodeId: "leave"},
    ]},
    {name: "scripts", mapped: [
        {text: "const awardBonusResult = awardBonus(this.world, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"bonus\") : row.entity), undefined, true);", nodeId: "bonus"},
        {text: "announce(\"scored\");", nodeId: "say"},
    ]},
    {name: "spawning", mapped: [
        {text: "Vec.copy(spawned.rootComponent(LocalPosition).xyz, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"here\"), \"here\", \"value\", row.localPosition.xyz, \"spawnShot\") : row.localPosition.xyz));", nodeId: "spawnShot"},
        {text: "commandBufferOf(this.world).setComponent((globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, \"spawnShot\", \"spawned\", spawned.root) : spawned.root), new Parent((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"parentShot\") : row.entity)));", nodeId: "parentShot"},
        {text: "commandBufferOf(this.world).addComponent((globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, \"spawnShot\", \"spawned\", spawned.root) : spawned.root), new Velocity());", nodeId: "tagShot"},
        {text: "added.shot = (row.spawner.copySpawnerShot as PrefabAsset | undefined);", nodeId: "copySpawner"},
        {text: "commandBufferOf(this.world).addComponent((globalThis.JSENGINE_BLUEPRINT_TRACE ? traceValue(trace, \"spawnShot\", \"spawned\", spawned.root) : spawned.root), added);", nodeId: "copySpawner"},
        {text: "commandBufferOf(this.world).setEnabledState((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"hide\") : row.entity), DISABLED);", nodeId: "hide"},
        {text: "commandBufferOf(this.world).destroyEntity((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"remove\") : row.entity));", nodeId: "remove"},
    ]},
    {name: "tick", mapped: [
        {text: "Vec.addInto(row.localPosition.xyz, row.localPosition.xyz, VEC3_VALUE);", nodeId: "nudge"},
        {text: "console.log((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"position\"), \"position\", \"value\", row.localPosition.xyz, \"report\") : row.localPosition.xyz));", nodeId: "report"},
    ]},
    {name: "tweens", mapped: [
        {text: "TweenRotation.start(commandBufferOf(this.world), (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"turn\") : row.entity), Quaternions.eulerToQuatInto(ROTATION_TARGET, VEC3_VALUE_2, EULER_ORDER, IN_DEGREES), 500);", nodeId: "turn"},
        {text: "TweenScale.start(commandBufferOf(this.world), (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"grow\") : row.entity), VEC3_VALUE_3, 1000, {curve: (row.animator.growCurve as EaseCurve | undefined)});", nodeId: "grow"},
        {text: "TweenUiOffset.start(commandBufferOf(this.world), (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"self\"), \"self\", \"entity\", row.entity, \"slide\") : row.entity), VEC2_VALUE, 1000);", nodeId: "slide"},
    ]},
    {name: "ui", mapped: [
        {text: "this._changeEvents = this.world.resources.getOrCreate(UiEvents).of(\"change\");", nodeId: "changed"},
        {text: "if (uiEvent.target !== row.entity) continue;", nodeId: "clicked"},
        {text: "row.panel.level = (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"level\"), \"level\", \"value\", row.uiSlider.value, \"store\") : row.uiSlider.value);", nodeId: "store"},
    ]},
    {name: "variables", mapped: [
        {text: "row.keeper.label = \"kept \\\"safe\\\"\";", nodeId: "setLabel"},
        {text: "Vec.copy(row.keeper.aim, VEC2_VALUE);", nodeId: "setAim"},
    ]},
    {name: "vectors", mapped: [
        {text: "Vec.copy(row.localPosition.xyz, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"place\"), \"place\", \"value\", Vec.set3(MADE_VEC3, tracePure(traceEnter(trace, \"step\"), \"step\", \"result\", tracePure(traceEnter(trace, \"split\"), \"split\", \"x\", Vec.x(tracePure(traceEnter(trace, \"position\"), \"position\", \"value\", row.localPosition.xyz, \"split\")), \"step\") + 1, \"place\"), tracePure(traceEnter(trace, \"split\"), \"split\", \"y\", Vec.y(tracePure(traceEnter(trace, \"position\"), \"position\", \"value\", row.localPosition.xyz, \"split\")), \"place\"), 0), \"move\") : Vec.set3(MADE_VEC3, Vec.x(row.localPosition.xyz) + 1, Vec.y(row.localPosition.xyz), 0)));", nodeId: "move"},
        {text: "Vec.copy(row.walker.aim, (globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"swap\"), \"swap\", \"value\", makeVec2(MADE_VEC2, tracePure(traceEnter(trace, \"aimSplit\"), \"aimSplit\", \"y\", Vec.y(tracePure(traceEnter(trace, \"aim\"), \"aim\", \"value\", row.walker.aim, \"aimSplit\")), \"swap\"), tracePure(traceEnter(trace, \"aimSplit\"), \"aimSplit\", \"x\", Vec.x(tracePure(traceEnter(trace, \"aim\"), \"aim\", \"value\", row.walker.aim, \"aimSplit\")), \"swap\")), \"setAim\") : makeVec2(MADE_VEC2, Vec.y(row.walker.aim), Vec.x(row.walker.aim))));", nodeId: "setAim"},
        {text: "console.log((globalThis.JSENGINE_BLUEPRINT_TRACE ? tracePure(traceEnter(trace, \"corner\"), \"corner\", \"y\", Vec.y(VEC2_VALUE), \"reportCorner\") : Vec.y(VEC2_VALUE)));", nodeId: "reportCorner"},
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
