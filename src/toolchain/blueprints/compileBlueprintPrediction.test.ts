import {describe, expect, test} from "../../engine/testing/harness";
import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import {blueprintFileText} from "../../engine/blueprints/blueprintFile";
import {blueprintProblemText} from "../../editor/model/blueprints/blueprintProblemText";
import {graphDocument as documentOf, occurrences} from "../testing/blueprintGraphs";
import type {GraphLink, GraphNode} from "../testing/blueprintGraphs";
import type {BlueprintCatalog, BlueprintCatalogSystem, BlueprintCatalogType} from "./blueprintCatalog";
import {BEFORE_TRANSLATION_GROUP, PREDICTED_SIMULATION_GROUP} from "./blueprintEngineNames";
import {blueprintPaletteOf} from "./blueprintPalette";
import {blueprintReportOf} from "./blueprintReport";
import {BlueprintScope} from "./blueprintScope";
import {compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";
import {randomKeyOf} from "./nodes/random";

interface GraphOptions {
    readonly predicted?: boolean;
    readonly requires?: readonly string[];
    readonly after?: readonly string[];
    readonly functionNodes?: readonly GraphNode[];
    readonly functionLinks?: readonly GraphLink[];
}

const PATH = "blueprints/glider.blueprint.json";
const INPUT_ACTIONS = ["left", "right", "fire"];
const SHOT_PATH = "prefabs/shot.prefab.json";
const BULLET_PATH = "prefabs/bullet.prefab.json";
const HIT_PATH = "audio/hit.wav";
const ASSET_PATHS = [SHOT_PATH, BULLET_PATH, HIT_PATH, "scenes/next.scene.json"];
const PREFAB_ROOT_COMPONENTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([[SHOT_PATH, new Set(["LocalPosition"])], [BULLET_PATH, new Set(["Ghost", "LocalPosition"])]]);
const PREDICTED = true;
const NOT_PREDICTED = false;
const NONE = 0;
const ONE = 1;
const NO_KNOWN_PALETTE_KEY = undefined;
const REPLAY_GUARD = "if (!this._predictionTick.isResimulating) {";
const STARTED_ONCE_LINE = "if (commandBufferOf(this.world).hasPendingWrite(row.entity, GliderStarted)) return";
const TWEEN_PREFIX = "tween.";
const SIDE_EFFECT_NODES: readonly GraphNode[] = [
    ["sound", "audio.playOneShot", {clip: HIT_PATH}],
    ["music", "audio.playMusic", {clip: HIT_PATH}],
    ["quiet", "audio.stopMusic"],
    ["load", "scene.load", {scene: "scenes/next.scene.json"}],
    ["say", "debug.print", {value: "hi"}],
    ["quit", "app.quit"],
    ["slide", "tween.position", {to: [1, 2, 3]}],
    ["fade", "tween.spriteOpacity", {to: 0.5}],
    ["shift", "tween.uiOffset", {to: [4, 5]}],
];
const FRAME_ONLY_NODES: readonly GraphNode[] = [
    ["pressed", "input.actionPressed", {action: "fire"}],
    ["released", "input.actionReleased", {action: "fire"}],
    ["held", "input.actionHeld", {action: "fire"}],
    ["step", "input.actionStep", {action: "fire"}],
    ["clicked", "ui.click"],
    ["entered", "physics.contactEntered"],
    ["stayed", "physics.contactStayed"],
    ["exited", "physics.contactExited"],
    ["changed", "resource.changed", {field: "PhysicsSettings.contactHertz"}],
];
const FRAME_ONLY_ADVICE: Readonly<Record<string, RegExp>> = {
    "ui.click": /UI events on this computer/,
    "physics.contactEntered": /handle contacts in a separate graph that is not predicted/,
    "physics.contactStayed": /handle contacts in a separate graph that is not predicted/,
    "resource.changed": /compares a value with the one it saw a tick before.*react to the change in a graph that is not predicted/,
    "physics.contactExited": /handle contacts in a separate graph that is not predicted/,
};
const SECOND_ACTION_NODES: readonly string[] = ["input.actionInputAxis", "input.actionAxis"];
const KEYS_ADVICE = /Action Input Held, Action Input Value or Action Input Axis/;
const RAYCAST_WARNING = "Raycast reads physics, which is updated once per frame and not once per predicted tick, so a replayed tick sees the same result; cast in a separate graph that is not predicted";
const RAYCAST_NODES: readonly GraphNode[] = [["tick", "event.tick"], ["ray", "physics.raycast", {origin: [0, 1, 0], direction: [0, -1, 0], maxDistance: 10}], ["say", "debug.print", {value: "hit"}]];
const RAYCAST_LINKS: readonly GraphLink[] = [["tick.then", "ray.in"], ["ray.hit", "say.in"]];
const NO_SOURCE = "";

function otherGraph(name: string, group: string): [BlueprintCatalogType, BlueprintCatalogSystem] {
    const source = {module: `./${name.toLowerCase()}`, name}, blueprintPath = `blueprints/${name.toLowerCase()}.blueprint.json`;
    const type: BlueprintCatalogType = {name, role: "component", source, fields: new Map(), blueprintPath, events: new Map([["hit", {name: "hit", parameters: []}]])};
    return [type, {source: {module: source.module, name: `${name}System`}, groupOrUnknown: group, blueprintPath}];
}

function catalog(): BlueprintCatalog {
    const engine = engineBlueprintCatalog(INPUT_ACTIONS, ASSET_PATHS);
    const [predictedType, predictedSystem] = otherGraph("Target", PREDICTED_SIMULATION_GROUP.name);
    const [plainType, plainSystem] = otherGraph("Scoreboard", BEFORE_TRANSLATION_GROUP.name);
    return {
        ...engine,
        types: new Map([...engine.types, [predictedType.name, predictedType], [plainType.name, plainType]]),
        systems: new Map([...engine.systems, ["TargetSystem", predictedSystem], ["ScoreboardSystem", plainSystem]]),
        prefabRootComponents: path => PREFAB_ROOT_COMPONENTS.get(path),
    };
}

function graphDocument(nodes: readonly GraphNode[], links: readonly GraphLink[], {predicted = PREDICTED, requires = ["LocalPosition"], after, functionNodes, functionLinks}: GraphOptions): BlueprintDocument {
    const functions = functionNodes === undefined ? [] : [{name: "steer", exported: false, nodes: functionNodes, links: functionLinks}];
    return documentOf({name: "Glider", requires, variables: [{name: "bullet", type: "prefab", default: BULLET_PATH}], after, predicted, nodes, links, functions}, PATH);
}

function graph(nodes: readonly GraphNode[], links: readonly GraphLink[], options: GraphOptions = {}): CompiledBlueprint {
    return compileBlueprint(graphDocument(nodes, links, options), catalog(), PATH);
}

function compiled(nodes: readonly GraphNode[], links: readonly GraphLink[], options: GraphOptions = {}): string {
    const result = graph(nodes, links, options);
    expect(result.problems).toEqual([]);
    return result.source;
}

function expectIncludes(text: string, part: string): void {
    expect([part, text.includes(part)]).toEqual([part, true]);
}

function expectExcludes(text: string, part: string): void {
    expect([part, text.includes(part)]).toEqual([part, false]);
}

function expectMatches(text: string, pattern: RegExp): void {
    expect([text, pattern.test(text)]).toEqual([text, true]);
}

function editorTexts(result: CompiledBlueprint): string[] {
    return result.problems.map(problem => blueprintProblemText(problem, "onItsNode"));
}

function tickInto(node: GraphNode): {nodes: GraphNode[]; links: GraphLink[]} {
    return {nodes: [["tick", "event.tick"], node], links: [["tick.then", `${node[0]}.in`]]};
}

describe("predicted blueprint graphs", () => {
    test("the graph's system runs in PredictedSimulationGroup and its own query leaves out interpolated ghosts", () => {
        const {nodes, links} = tickInto(["say", "debug.print", {value: "hi"}]);
        const source = compiled(nodes, links);
        expectIncludes(source, "return PredictedSimulationGroup;");
        expectIncludes(source, "private readonly _owners = this.createEntityQuery([Glider], [InterpolatedGhost]);");
        const plain = compiled(nodes, links, {predicted: NOT_PREDICTED});
        expectIncludes(plain, "return BeforeTranslationSystemGroup;");
        expectIncludes(plain, "private readonly _owners = this.createEntityQuery([Glider]);");
    });

    test("For Each, Count and First in a predicted graph leave out interpolated ghosts as well, next to what the node already leaves out", () => {
        const nodes: GraphNode[] = [
            ["tick", "event.tick"],
            ["each", "query.forEach", {with: ["Velocity"], without: ["Sleeping"]}],
            ["count", "query.count", {with: ["LocalScale"]}],
            ["first", "query.first", {with: ["LocalRotation"], without: ["InterpolatedGhost"]}],
            ["sayEach", "debug.print"],
            ["say", "debug.print"],
            ["sayFirst", "debug.print"],
        ];
        const links: GraphLink[] = [
            ["tick.then", "each.in"], ["each.body", "sayEach.in"], ["each.entity", "sayEach.value"],
            ["each.completed", "say.in"], ["count.count", "say.value"], ["say.then", "sayFirst.in"], ["first.entity", "sayFirst.value"],
        ];
        const source = compiled(nodes, links);
        expectIncludes(source, "this.createEntityQuery([Velocity], [InterpolatedGhost, Sleeping])");
        expectIncludes(source, "this.createEntityQuery([LocalScale], [InterpolatedGhost])");
        expect(occurrences(source, "this.createEntityQuery([LocalRotation], [InterpolatedGhost])")).toBe(ONE);
        expectIncludes(compiled(nodes, links, {predicted: NOT_PREDICTED}), "this.createEntityQuery([LocalScale])");
    });

    test("a query that asks for interpolated ghosts is a problem on the node's with setting", () => {
        const result = graph([["tick", "event.tick"], ["count", "query.count", {with: ["InterpolatedGhost"]}], ["say", "debug.print"]], [["tick.then", "say.in"], ["count.count", "say.value"]]);
        expect(result.problems.map(({nodeId, subject}) => ({nodeId, subject}))).toEqual([{nodeId: "count", subject: "values.with"}]);
        expectMatches(result.problems[0].message, /predicted graph leaves out InterpolatedGhost entities/);
        expect(editorTexts(result)).toEqual([`with: ${result.problems[0].message}`]);
    });

    test("order settings name systems in the graph's own group: PredictedSimulationGroup when predicted, BeforeTranslationSystemGroup otherwise", () => {
        const {nodes, links} = tickInto(["say", "debug.print", {value: "hi"}]);
        expect(graph(nodes, links, {after: ["PredictedMotionSystem", "TargetSystem"]}).problems).toEqual([]);
        const wrongGroup = graph(nodes, links, {after: ["TweenPositionSystem"]});
        expect(wrongGroup.problems.map(problem => [problem.subject, problem.message])).toEqual([
            ["settings.after[0]", "TweenPositionSystem runs in BeforeTranslationSystemGroup, but the graph's system runs in PredictedSimulationGroup; order settings can only name systems in the same group"],
        ]);
        expect(graph(nodes, links, {after: ["PredictedMotionSystem"], predicted: NOT_PREDICTED}).problems.map(problem => problem.subject)).toEqual(["settings.after[0]"]);
    });

    test("every side-effect node runs only while no predicted tick is replayed, and the flow after it continues either way", () => {
        for (const node of SIDE_EFFECT_NODES) {
            const id = node[0];
            const nodes: GraphNode[] = [["tick", "event.tick"], ["self", "entity.self"], node, ["after", "variable.set", {variable: "bullet", value: SHOT_PATH}]];
            const entityLinks: GraphLink[] = node[1].startsWith(TWEEN_PREFIX) ? [["self.entity", `${id}.entity`]] : [];
            const links: GraphLink[] = id === "quit" ? [["tick.then", "quit.in"]] : [["tick.then", `${id}.in`], [`${id}.then`, "after.in"], ...entityLinks];
            const source = compiled(nodes, links);
            const guard = source.indexOf(REPLAY_GUARD), closed = source.indexOf("\n        }", guard);
            expect([id, occurrences(source, REPLAY_GUARD)]).toEqual([id, ONE]);
            if (id !== "quit") expect([id, source.indexOf("row.glider.bullet =") > closed]).toEqual([id, true]);
            expect([id, occurrences(compiled(nodes, links, {predicted: NOT_PREDICTED}), "isResimulating")]).toEqual([id, 0]);
        }
    });

    test("the replay guard reads PredictionTick once per update, however many side-effect nodes the graph has", () => {
        const nodes: GraphNode[] = [["tick", "event.tick"], ["say", "debug.print", {value: "a"}], ["sayAgain", "debug.print", {value: "b"}]];
        const source = compiled(nodes, [["tick.then", "say.in"], ["say.then", "sayAgain.in"]]);
        expect(occurrences(source, "this.world.resources.get(PredictionTick)")).toBe(ONE);
        expect(occurrences(source, REPLAY_GUARD)).toBe(2);
    });

    test("raising a custom event is skipped while replaying unless the receiving graph is predicted too", () => {
        const nodes: GraphNode[] = [
            ["tick", "event.tick"],
            ["self", "entity.self"],
            ["toTarget", "event.raise", {event: "Target.hit"}],
            ["toScoreboard", "event.raise", {event: "Scoreboard.hit"}],
            ["toSelf", "event.raise", {event: "Glider.landed"}],
            ["landed", "event.custom", {event: "landed"}],
        ];
        const links: GraphLink[] = [
            ["tick.then", "toTarget.in"], ["self.entity", "toTarget.entity"],
            ["toTarget.then", "toScoreboard.in"], ["self.entity", "toScoreboard.entity"],
            ["toScoreboard.then", "toSelf.in"], ["self.entity", "toSelf.entity"],
        ];
        const lines = compiled(nodes, links).split("\n").map(line => line.trim());
        const before = (call: string) => lines[lines.findIndex(line => line.startsWith(call)) - ONE];
        expect(before("Target.raiseHit(")).not.toBe(REPLAY_GUARD);
        expect(before("Scoreboard.raiseHit(")).toBe(REPLAY_GUARD);
        expect(before("Glider.raiseLanded(")).not.toBe(REPLAY_GUARD);
    });

    test("Spawn Prefab spawns a ghost owned like its spawner, and gives no entity while a tick is replayed", () => {
        const nodes: GraphNode[] = [["tick", "event.tick"], ["spawn", "structure.spawnPrefab", {prefab: BULLET_PATH, position: [1, 2, 3]}], ["hide", "structure.disable"]];
        const links: GraphLink[] = [["tick.then", "spawn.in"], ["spawn.then", "hide.in"], ["spawn.spawned", "hide.entity"]];
        const source = compiled(nodes, links);
        expectIncludes(source, "const spawned = spawnGhostOwnedLike(this.world, commandBufferOf(this.world), requirePrefab(");
        expectIncludes(source, "if (spawned !== undefined) Vec.copy(spawned.rootComponent(LocalPosition).xyz, VEC3_VALUE);");
        expectIncludes(source, "spawned?.root ?? NULL_ENTITY");
        expectExcludes(source, "PrefabSpawner");
        expectIncludes(compiled(nodes, links, {predicted: NOT_PREDICTED}), "this.world.resources.get(PrefabSpawner).spawn(");
    });

    test("a predicted Spawn Prefab whose prefab root has no Ghost is a problem when the prefab's contents are known", () => {
        const nodes: GraphNode[] = [["tick", "event.tick"], ["spawn", "structure.spawnPrefab", {prefab: SHOT_PATH}]];
        const result = graph(nodes, [["tick.then", "spawn.in"]]);
        expect(result.problems.map(({nodeId, subject, message}) => ({nodeId, subject, message}))).toEqual([
            {nodeId: "spawn", subject: "values.prefab", message: `${SHOT_PATH} has no Ghost on its root entity, and a predicted graph spawns prefabs as ghosts; add a Ghost to its root or spawn it from a graph that is not predicted`},
        ]);
        expect(editorTexts(result)[0].startsWith("prefab: ")).toBe(true);
        expect(graph(nodes, [["tick.then", "spawn.in"]], {predicted: NOT_PREDICTED}).problems).toEqual([]);
        expect(compileBlueprint(graphDocument(nodes, [["tick.then", "spawn.in"]], {}), {...catalog(), prefabRootComponents: undefined}, PATH).problems).toEqual([]);
    });

    test("nodes that read this computer's keys, UI events, physics contacts or changed values are errors in a predicted graph, each pointing at what to use instead", () => {
        for (const node of FRAME_ONLY_NODES) {
            const result = graph([node, ["say", "debug.print", {value: "hi"}]], [[`${node[0]}.then`, "say.in"]]);
            expect(result.problems.map(({nodeId, subject, severity}) => ({nodeId, subject, severity}))).toEqual([{nodeId: node[0], subject: "settings.predicted", severity: "error"}]);
            expect(result.source).toBe(NO_SOURCE);
            expectMatches(result.problems[0].message, FRAME_ONLY_ADVICE[node[1]] ?? KEYS_ADVICE);
            expect(editorTexts(result)[0].startsWith("predicted: ")).toBe(true);
            expect(graph([node, ["say", "debug.print", {value: "hi"}]], [[`${node[0]}.then`, "say.in"]], {predicted: NOT_PREDICTED}).problems).toEqual([]);
        }
    });

    test("changing a resource is an error in a predicted graph, also in its Begin, pointing at an event into another graph, while reading one is fine", () => {
        const field = "PhysicsSettings.contactHertz";
        for (const [type, event] of [["resource.set", "event.tick"], ["resource.add", "event.begin"]]) {
            const nodes: GraphNode[] = [["when", event], ["change", type, {field, value: 1}]], links: GraphLink[] = [["when.then", "change.in"]];
            const result = graph(nodes, links);
            expect(result.problems.map(({nodeId, subject, severity}) => ({nodeId, subject, severity}))).toEqual([{nodeId: "change", subject: "settings.predicted", severity: "error"}]);
            expectMatches(result.problems[0].message, /a replayed tick would change it again; raise an event into a graph that is not predicted/);
            expect(graph(nodes, links, {predicted: NOT_PREDICTED}).problems).toEqual([]);
        }
        expect(graph([["tick", "event.tick"], ["hertz", "resource.get", {field}], ["say", "debug.print"]], [["tick.then", "say.in"], ["hertz.value", "say.value"]]).problems).toEqual([]);
    });

    test("a Raycast in a predicted graph is a warning that physics is read once per frame, and the graph still compiles; in any other graph it is no problem", () => {
        const result = graph(RAYCAST_NODES, RAYCAST_LINKS);
        expect(result.problems.map(({nodeId, subject, message, severity}) => ({nodeId, subject, message, severity}))).toEqual([
            {nodeId: "ray", subject: "settings.predicted", message: RAYCAST_WARNING, severity: "warning"},
        ]);
        expectIncludes(result.source, "Casts.raycast(");
        expect(result.nodeMap.some(lines => lines.nodeId === "ray")).toBe(true);
        expect(editorTexts(result)).toEqual([`warning: predicted: ${RAYCAST_WARNING}`]);
        expect(result.problems.map(problem => blueprintProblemText(problem, "inTheGraph"))).toEqual([`warning: ray predicted: ${RAYCAST_WARNING}`]);
        expect(graph(RAYCAST_NODES, RAYCAST_LINKS, {predicted: NOT_PREDICTED}).problems).toEqual([]);
    });

    test("a predicted graph with a Raycast warning and a Contact Entered error reports both and compiles to no source", () => {
        const nodes: GraphNode[] = [...RAYCAST_NODES, ["entered", "physics.contactEntered"], ["note", "debug.print", {value: "touched"}]];
        const result = graph(nodes, [...RAYCAST_LINKS, ["entered.then", "note.in"]]);
        expect(result.problems.map(({nodeId, severity}) => ({nodeId, severity}))).toEqual([{nodeId: "ray", severity: "warning"}, {nodeId: "entered", severity: "error"}]);
        expect(result.source).toBe(NO_SOURCE);
    });

    test("Random Number and Random Integer use the Random resource, and in a predicted graph the predicted tick, the entity and a key of their own node", () => {
        const nodes: GraphNode[] = [["tick", "event.tick"], ["roll", "math.randomNumber", {min: 2, max: 4}], ["die", "math.randomInteger", {min: 1, max: 6}], ["say", "debug.print"], ["sayDie", "debug.print"]];
        const links: GraphLink[] = [["tick.then", "say.in"], ["roll.value", "say.value"], ["say.then", "sayDie.in"], ["die.value", "sayDie.value"]];
        const plain = compiled(nodes, links, {predicted: NOT_PREDICTED}), predicted = compiled(nodes, links);
        expectIncludes(plain, ": randomNumberIn(this.world.resources.getOrCreate(Random).next(), 2, 4)));");
        expectIncludes(plain, ": randomIntegerIn(this.world.resources.getOrCreate(Random).next(), 1, 6)));");
        expectIncludes(predicted, `const RANDOM_KEY = ${randomKeyOf("Glider", "roll")};`);
        expectIncludes(predicted, `const RANDOM_KEY_2 = ${randomKeyOf("Glider", "die")};`);
        expectIncludes(predicted, ": randomNumberIn(predictedRandomFraction(this._predictionTick.tick, this.world, row.entity, RANDOM_KEY), 2, 4)));");
        expectIncludes(predicted, ": randomIntegerIn(predictedRandomFraction(this._predictionTick.tick, this.world, row.entity, RANDOM_KEY_2), 1, 6)));");
        expectExcludes(predicted, "Random)");
    });

    test("Action Input nodes read ActionInput from self: an optional row unless Requires lists it, which adds it to the rows the graph needs", () => {
        const nodes: GraphNode[] = [["tick", "event.tick"], ["held", "input.actionInputHeld", {action: "fire"}], ["axis", "input.actionInputAxis", {positive: "right", negative: "left"}], ["value", "input.actionInputValue", {action: "fire"}], ["say", "debug.print"], ["sayAxis", "debug.print"], ["sayValue", "debug.print"]];
        const links: GraphLink[] = [["tick.then", "say.in"], ["held.held", "say.value"], ["say.then", "sayAxis.in"], ["axis.axis", "sayAxis.value"], ["sayAxis.then", "sayValue.in"], ["value.value", "sayValue.value"]];
        for (const predicted of [PREDICTED, NOT_PREDICTED]) {
            const optional = compiled(nodes, links, {predicted});
            expectIncludes(optional, "optional: {actionInput: ActionInput}");
            expectIncludes(optional, "readonly actionInput: ReadonlyActionInput | undefined;");
            expectIncludes(optional, "actionHeldOf(row.actionInput, this._actions.fire)");
            expectIncludes(optional, "actionAxisOf(row.actionInput, this._actions.right, this._actions.left)");
            expectIncludes(optional, "actionValueOf(row.actionInput, this._actions.fire)");
        }
        const required = compiled(nodes, links, {requires: ["LocalPosition", "ActionInput"]});
        expectIncludes(required, "read: {actionInput: ActionInput}");
        expectIncludes(required, "readonly actionInput: ReadonlyActionInput;");
    });

    test("an Action Input node given an entity reads that entity's ActionInput instead of its own", () => {
        const nodes: GraphNode[] = [["tick", "event.tick"], ["other", "query.first", {with: ["ActionInput"]}], ["held", "input.actionInputHeld", {action: "fire"}], ["say", "debug.print"]];
        const source = compiled(nodes, [["tick.then", "say.in"], ["other.entity", "held.entity"], ["held.held", "say.value"]]);
        expectIncludes(source, "actionHeldOf(this._actionInputLookup.tryGetComponent(");
        expectExcludes(source, "actionInput: ActionInput");
    });

    test("Action Input nodes check their actions like Action Step does, and Action Input Axis needs both of its actions", () => {
        const unknown = graph([["tick", "event.tick"], ["held", "input.actionInputHeld", {action: "fier"}], ["say", "debug.print"]], [["tick.then", "say.in"], ["held.held", "say.value"]]);
        expect(unknown.problems.map(({nodeId, subject, message}) => [nodeId, subject, message])).toEqual([["held", "fier", "no input action is named fier; did you mean fire?"]]);
        const halfAxisNodes: GraphNode[] = [["tick", "event.tick"], ["axis", "input.actionInputAxis", {positive: "right"}], ["say", "debug.print"]];
        const halfAxisLinks: GraphLink[] = [["tick.then", "say.in"], ["axis.axis", "say.value"]];
        const halfAxis = graph(halfAxisNodes, halfAxisLinks);
        expect(halfAxis.problems.map(({nodeId, subject}) => [nodeId, subject])).toEqual([["axis", "values.negative"]]);
        expect(editorTexts(halfAxis)[0].startsWith("negative: ")).toBe(true);
        const reported = blueprintReportOf(blueprintFileText(graphDocument(halfAxisNodes, halfAxisLinks, {})), PATH, catalog(), NO_KNOWN_PALETTE_KEY);
        expect(reported.nodes.find(node => node.id === "axis")!.pins.map(pin => pin.name)).toEqual(["entity", "axis"]);
    });

    test("graph functions resolve their actions and the prediction tick themselves", () => {
        const functionNodes: GraphNode[] = [["entry", "function.entry"], ["held", "input.actionInputHeld", {action: "fire"}], ["roll", "math.randomNumber"], ["say", "debug.print"], ["sayRoll", "debug.print"]];
        const functionLinks: GraphLink[] = [["entry.then", "say.in"], ["held.held", "say.value"], ["say.then", "sayRoll.in"], ["roll.value", "sayRoll.value"]];
        const source = compiled([["tick", "event.tick"], ["steer", "function.call", {function: "steer"}]], [["tick.then", "steer.in"]], {functionNodes, functionLinks});
        expectIncludes(source, "const predictionTick = world.resources.getOrCreate(PredictionTick);");
        expectIncludes(source, "const inputActions = resolveInputActions(world, ACTION_NAMES);");
        expectIncludes(source, "actionHeldOf(actionInputLookup.tryGetComponent(entity, READ_ONLY), inputActions.fire)");
        expectIncludes(source, "if (!predictionTick.isResimulating) {");
    });

    test("the report marks the nodes a replayed tick skips and the spawns that make ghosts, in predicted graphs only", () => {
        const nodes: GraphNode[] = [
            ["tick", "event.tick"],
            ["self", "entity.self"],
            ["say", "debug.print", {value: "hi"}],
            ["spawn", "structure.spawnPrefab", {prefab: BULLET_PATH}],
            ["toTarget", "event.raise", {event: "Target.hit"}],
            ["toScoreboard", "event.raise", {event: "Scoreboard.hit"}],
        ];
        const links: GraphLink[] = [["tick.then", "say.in"], ["say.then", "spawn.in"], ["spawn.then", "toTarget.in"], ["self.entity", "toTarget.entity"], ["toTarget.then", "toScoreboard.in"], ["self.entity", "toScoreboard.entity"]];
        const replays = (predicted: boolean) => blueprintReportOf(blueprintFileText(graphDocument(nodes, links, {predicted})), PATH, catalog(), NO_KNOWN_PALETTE_KEY).nodes.map(node => [node.id, node.replay]);
        expect(replays(PREDICTED)).toEqual([["tick", undefined], ["self", undefined], ["say", "skipped"], ["spawn", "spawnsGhost"], ["toTarget", undefined], ["toScoreboard", "skipped"]]);
        expect(replays(NOT_PREDICTED)).toEqual(nodes.map(([id]) => [id, undefined]));
    });

    test("Begin in a predicted graph passes over an entity whose Started tag a tick earlier in the frame queued, and runs its side effects without the replay guard", () => {
        const nodes: GraphNode[] = [["begin", "event.begin"], ["say", "debug.print", {value: "hi"}]];
        const links: GraphLink[] = [["begin.then", "say.in"]];
        const source = compiled(nodes, links);
        expectIncludes(source, STARTED_ONCE_LINE);
        expect(occurrences(source, REPLAY_GUARD)).toBe(NONE);
        expectExcludes(compiled(nodes, links, {predicted: NOT_PREDICTED}), STARTED_ONCE_LINE);
    });

    test("the report leaves the replay mark off a side effect only Begin reaches, and keeps it on one that Tick reaches as well", () => {
        const nodes: GraphNode[] = [["begin", "event.begin"], ["tick", "event.tick"], ["greet", "debug.print", {value: "hi"}], ["say", "debug.print", {value: "again"}]];
        const links: GraphLink[] = [["begin.then", "greet.in"], ["greet.then", "say.in"], ["tick.then", "say.in"]];
        const report = blueprintReportOf(blueprintFileText(graphDocument(nodes, links, {})), PATH, catalog(), NO_KNOWN_PALETTE_KEY);
        expect(report.nodes.map(node => [node.id, node.replay])).toEqual([["begin", undefined], ["tick", undefined], ["greet", undefined], ["say", "skipped"]]);
    });

    test("the palette lists Random under Math and the Action Input nodes under Input, Action Input Axis once per positive action with every action offered for its negative one", () => {
        const palette = blueprintPaletteOf(new BlueprintScope(graphDocument([], [], {}), catalog(), PATH));
        const paths = (type: string) => palette.filter(entry => entry.type === type).map(entry => entry.path);
        expect(paths("math.randomNumber")).toEqual([["Math", "Random Number"]]);
        expect(paths("math.randomInteger")).toEqual([["Math", "Random Integer"]]);
        expect(paths("input.actionInputHeld")).toEqual(INPUT_ACTIONS.map(action => ["Input", "Action Input Held", action]).sort());
        expect(paths("input.actionInputAxis")).toEqual(INPUT_ACTIONS.map(action => ["Input", "Action Input Axis", action]).sort());
        const axis = palette.find(entry => entry.type === "input.actionInputAxis")!;
        expect([axis.values, axis.choices, axis.pins.map(pin => pin.name)]).toEqual([{positive: "fire"}, {negative: INPUT_ACTIONS}, ["entity", "axis"]]);
        expect(palette.filter(entry => !SECOND_ACTION_NODES.includes(entry.type) && entry.choices !== undefined)).toEqual([]);
    });

    test("the palette lists Tick Seconds under Time, and Action Axis under Input like Action Input Axis but with no entity to read", () => {
        const palette = blueprintPaletteOf(new BlueprintScope(graphDocument([], [], {}), catalog(), PATH));
        expect(palette.filter(entry => entry.type === "time.tickSeconds").map(entry => entry.path)).toEqual([["Time", "Tick Seconds"]]);
        const axes = palette.filter(entry => entry.type === "input.actionAxis");
        expect(axes.map(entry => entry.path)).toEqual(INPUT_ACTIONS.map(action => ["Input", "Action Axis", action]).sort());
        expect([axes[0].values, axes[0].choices, axes[0].pins.map(pin => pin.name)]).toEqual([{positive: "fire"}, {negative: INPUT_ACTIONS}, ["axis"]]);
    });

    test("Action Axis needs both of its actions, is an error in a predicted graph, and its node says whose input it reads", () => {
        const links: GraphLink[] = [["tick.then", "say.in"], ["axis.axis", "say.value"]];
        const nodesWith = (actions: Readonly<Record<string, string>>): GraphNode[] => [["tick", "event.tick"], ["axis", "input.actionAxis", actions], ["say", "debug.print"]];
        const whole = nodesWith({positive: "right", negative: "left"});
        expect(graph(nodesWith({positive: "right"}), links, {predicted: NOT_PREDICTED}).problems.map(({nodeId, subject}) => [nodeId, subject])).toEqual([["axis", "values.negative"]]);
        expect(graph(whole, links, {predicted: NOT_PREDICTED}).problems).toEqual([]);
        const [problem, ...others] = graph(whole, links).problems;
        expect([problem.nodeId, problem.severity, others]).toEqual(["axis", "error", []]);
        expectMatches(problem.message, KEYS_ADVICE);
        const reported = blueprintReportOf(blueprintFileText(graphDocument(whole, links, {})), PATH, catalog(), NO_KNOWN_PALETTE_KEY);
        expectMatches(reported.nodes.find(node => node.id === "axis")!.description ?? "", /of this computer\. Action Input Axis reads/);
        expect(reported.nodes.filter(node => node.id !== "axis" && node.description !== undefined)).toEqual([]);
    });

    test("Tick Seconds works in a predicted graph, which computes it again for every replayed tick", () => {
        const source = compiled([["tick", "event.tick"], ["seconds", "time.tickSeconds"], ["say", "debug.print"]], [["tick.then", "say.in"], ["seconds.seconds", "say.value"]]);
        expectIncludes(source, "return PredictedSimulationGroup;");
        expectMatches(source, /onUpdate\(\): void \{[^}]*this\._tickSeconds = this\.world\.time\.deltaTimeMs \/ MS_PER_SECOND;/);
    });
});
