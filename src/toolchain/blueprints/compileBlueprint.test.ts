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
        {text: "this.world.resources.getOrCreate(MusicPlayer).track = (row.jukebox.song as AudioClip | undefined);", nodeId: "startSong"},
        {text: "this.world.resources.getOrCreate(MusicPlayer).track = undefined;", nodeId: "silence"},
    ]},
    {name: "begin", mapped: [
        {text: "Vec.copy(row.localScale.xyz, row.starter.startScale);", nodeId: "grow"},
        {text: "commandBufferOf(this.world).addComponent(row.entity, new StarterStarted());", nodeId: "begin"},
    ]},
    {name: "contacts", mapped: [
        {text: "private readonly _contacts = new ContactEvents(this, [Bumper]);", nodeId: "entered"},
        {text: "this._stayedContacts = this._contacts.update().stayed;", nodeId: "stayed"},
        {text: "if (this._exitedContacts.subjectAt(contact_3) !== row.entity) continue;", nodeId: "exited"},
        {text: "console.log(this._enteredContacts.otherAt(contact));", nodeId: "touched"},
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
    {name: "raycast", mapped: [
        {text: "if (this._probeCasts.raycast(row.localPosition.xyz, VEC3_VALUE, 10, row.entity)) {", nodeId: "probe"},
        {text: "const hit = this._probeCasts.hit;", nodeId: "probe"},
        {text: "Vec.copy(row.localPosition.xyz, hit.point);", nodeId: "stick"},
    ]},
    {name: "scene", mapped: [
        {text: "loadScene(this.world, \"scenes/next.scene.json\");", nodeId: "next"},
        {text: "this.world.requestQuit();", nodeId: "leave"},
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
    {name: "tweens", mapped: [
        {text: "TweenRotation.start(commandBufferOf(this.world), row.entity, Quaternions.eulerToQuatInto(ROTATION_TARGET, VEC3_VALUE_2, EULER_ORDER, IN_DEGREES), 500);", nodeId: "turn"},
        {text: "TweenScale.start(commandBufferOf(this.world), row.entity, VEC3_VALUE_3, 1000, {curve: (row.animator.growCurve as EaseCurve | undefined)});", nodeId: "grow"},
        {text: "TweenUiOffset.start(commandBufferOf(this.world), row.entity, VEC2_VALUE, 1000);", nodeId: "slide"},
    ]},
    {name: "ui", mapped: [
        {text: "this._changeEvents = this.world.resources.getOrCreate(UiEvents).of(\"change\");", nodeId: "changed"},
        {text: "if (uiEvent.target !== row.entity) continue;", nodeId: "clicked"},
        {text: "row.panel.level = row.uiSlider.value;", nodeId: "store"},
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
