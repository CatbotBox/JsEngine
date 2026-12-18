import {describe, expect, test} from "../../engine/testing/harness";
import {BLUEPRINT_FILE_FORMAT, BLUEPRINT_FILE_VERSION, parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {blueprintProblemText} from "../../editor/model/blueprints/blueprintProblemText";
import type {BlueprintProblemPlace} from "../../editor/model/blueprints/blueprintProblemText";
import {describeBlueprintProblem} from "./blueprintProblems";
import {compileBlueprint} from "./compileBlueprint";
import type {CompiledBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

type GraphNode = readonly [id: string, type: string, values?: Readonly<Record<string, unknown>>];
type GraphLink = readonly [from: string, to: string];

interface GraphVariable {
    readonly name: string;
    readonly type: string;
    readonly default: unknown;
}

interface GraphOverrides {
    readonly requires?: readonly string[];
    readonly after?: readonly string[];
    readonly variables?: readonly GraphVariable[];
}

interface ExpectedProblem {
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: RegExp;
}

const PATH = "blueprints/mover.blueprint.json";
const INPUT_ACTIONS = ["jump", "moveUp"];
const SHOT_PATH = "prefabs/shot.prefab.json";
const LEVEL_SCENE_PATH = "scenes/level.scene.json";
const ASSET_PATHS = [SHOT_PATH, LEVEL_SCENE_PATH];
const DEFAULT_VARIABLES: readonly GraphVariable[] = [{name: "speed", type: "number", default: 2}, {name: "label", type: "string", default: "mover"}];
const NODE_SPACING = 240;
const NO_SOURCE = "";
const EDITOR_PROBLEM_PLACES: readonly BlueprintProblemPlace[] = ["onItsNode", "inTheGraph"];
const DOCUMENT_PATH = /\b(?:values|settings|component|variables|functions)[.[]/;

function graph(nodes: readonly GraphNode[], links: readonly GraphLink[], overrides: GraphOverrides = {}): CompiledBlueprint {
    const document = parseBlueprintFile({
        format: BLUEPRINT_FILE_FORMAT,
        version: BLUEPRINT_FILE_VERSION,
        component: {name: "Mover", category: "Movers", requires: overrides.requires ?? ["LocalPosition"], includeDisabled: true},
        variables: overrides.variables ?? DEFAULT_VARIABLES,
        settings: {after: overrides.after ?? [], before: [], roles: "ClientAndServer", predicted: false},
        nodes: nodes.map(([id, type, values = {}], index) => ({id, type, at: [index * NODE_SPACING, 0], values})),
        links,
        functions: [],
    }, PATH);
    return compileBlueprint(document, engineBlueprintCatalog(INPUT_ACTIONS, ASSET_PATHS), PATH);
}

function expectProblems(compiled: CompiledBlueprint, expected: readonly ExpectedProblem[]): void {
    expect(compiled.problems.map(({path, nodeId, subject}) => ({path, nodeId, subject}))).toEqual(expected.map(({nodeId, subject}) => ({path: PATH, nodeId, subject})));
    const unexpectedMessages = compiled.problems.filter((problem, index) => !expected[index].message.test(problem.message)).map(describeBlueprintProblem);
    expect(unexpectedMessages).toEqual([]);
    const shownInEditor = compiled.problems.flatMap(problem => EDITOR_PROBLEM_PLACES.map(place => blueprintProblemText(problem, place)));
    expect(shownInEditor.filter(text => DOCUMENT_PATH.test(text))).toEqual([]);
    expect(compiled.source).toBe(NO_SOURCE);
    expect(compiled.nodeMap).toEqual([]);
}

describe("compileBlueprint problems", () => {
    test("an unknown node type names the node, its type and a close match", () => {
        const compiled = graph([["tick", "event.tick"], ["nudge", "field.ad", {field: "LocalPosition.xyz", value: [1, 0, 0]}]], []);
        expectProblems(compiled, [{nodeId: "nudge", subject: "field.ad", message: /no node type is named field\.ad.*field\.add/}]);
    });

    test("an unknown field names the node, the field and the owner's fields", () => {
        const compiled = graph([["tick", "event.tick"], ["nudge", "field.add", {field: "LocalPosition.xyzw", value: [1, 0, 0]}]], [["tick.then", "nudge.in"]]);
        expectProblems(compiled, [{nodeId: "nudge", subject: "LocalPosition.xyzw", message: /LocalPosition has no field xyzw.*xyz/}]);
    });

    test("an unknown input action names the node, the action and a close match", () => {
        const compiled = graph([["step", "input.actionStep", {action: "jumpp"}], ["say", "debug.print", {value: "step"}]], [["step.then", "say.in"]]);
        expectProblems(compiled, [{nodeId: "step", subject: "jumpp", message: /no input action is named jumpp.*jump/}]);
    });

    test("an input action in a project with no input actions says how to add them", () => {
        const document = parseBlueprintFile({
            format: BLUEPRINT_FILE_FORMAT,
            version: BLUEPRINT_FILE_VERSION,
            component: {name: "Mover", category: "Movers", requires: [], includeDisabled: true},
            variables: [],
            settings: {after: [], before: [], roles: "ClientAndServer", predicted: false},
            nodes: [{id: "step", type: "input.actionStep", at: [0, 0], values: {action: "jump"}}],
            links: [],
            functions: [],
        }, PATH);
        expectProblems(compileBlueprint(document, engineBlueprintCatalog([]), PATH), [{nodeId: "step", subject: "jump", message: /no input actions; bind an InputMap asset/}]);
    });

    test("a link between mismatched pin types names the target node and both pins", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["label", "variable.get", {variable: "label"}],
            ["sum", "math.add"],
            ["store", "variable.set", {variable: "speed"}],
        ], [["tick.then", "store.in"], ["label.value", "sum.a"], ["sum.result", "store.value"]]);
        expectProblems(compiled, [{nodeId: "sum", subject: "sum.a", message: /takes number, and label\.value gives string/}]);
    });

    test("an unconnected required input names the node and the pin", () => {
        const compiled = graph([["tick", "event.tick"], ["place", "field.set", {field: "LocalPosition.xyz"}]], [["tick.then", "place.in"]]);
        expectProblems(compiled, [{nodeId: "place", subject: "place.value", message: /needs a link or a value/}]);
    });

    test("a literal of the wrong type names the node and the value key", () => {
        const compiled = graph([["tick", "event.tick"], ["store", "variable.set", {variable: "speed", value: "fast"}]], [["tick.then", "store.in"]]);
        expectProblems(compiled, [{nodeId: "store", subject: "values.value", message: /value takes number, got "fast"/}]);
    });

    test("a link to a missing pin lists the pins the node has", () => {
        const compiled = graph([["tick", "event.tick"], ["say", "debug.print", {value: "hi"}]], [["tick.then", "say.input"]]);
        expectProblems(compiled, [{nodeId: "say", subject: "say.input", message: /debug\.print has no input named input; .*in.*value/}]);
    });

    test("a data cycle names a node on it and the whole loop", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["first", "math.add"],
            ["second", "math.add"],
            ["store", "variable.set", {variable: "speed"}],
        ], [["tick.then", "store.in"], ["first.result", "second.a"], ["second.result", "first.a"], ["second.result", "store.value"]]);
        expectProblems(compiled, [{nodeId: "first", subject: "first", message: /is part of a cycle: first -> second -> first/}]);
    });

    test("a second link out of one execution output is refused", () => {
        const compiled = graph([["tick", "event.tick"], ["one", "debug.print", {value: 1}], ["two", "debug.print", {value: 2}]], [["tick.then", "one.in"], ["tick.then", "two.in"]]);
        expectProblems(compiled, [{nodeId: "tick", subject: "tick.then", message: /already continues to one\.in/}]);
    });

    test("setting a field of a component the graph does not require is refused", () => {
        const compiled = graph([["tick", "event.tick"], ["grow", "field.set", {field: "LocalScale.xyz", value: [2, 2, 2]}]], [["tick.then", "grow.in"]]);
        expectProblems(compiled, [{nodeId: "grow", subject: "LocalScale.xyz", message: /LocalScale is not one of the graph's required components/}]);
    });

    test("a resource read through field.get points at resource.get", () => {
        const compiled = graph([["tick", "event.tick"], ["hertz", "field.get", {field: "PhysicsSettings.contactHertz"}], ["say", "debug.print"]], [["tick.then", "say.in"], ["hertz.value", "say.value"]]);
        expectProblems(compiled, [{nodeId: "hertz", subject: "PhysicsSettings.contactHertz", message: /PhysicsSettings is a resource; read it with resource\.get/}]);
    });

    test("a pending entity linked to anything but a structural node names the reading node", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["spawn", "structure.spawnPrefab", {prefab: SHOT_PATH}],
            ["nudge", "entity.setField", {field: "LocalPosition.xyz", value: [1, 0, 0]}],
            ["say", "debug.print"],
        ], [["tick.then", "spawn.in"], ["spawn.then", "nudge.in"], ["spawn.spawned", "nudge.entity"], ["nudge.then", "say.in"], ["spawn.spawned", "say.value"]]);
        expectProblems(compiled, [
            {nodeId: "nudge", subject: "nudge.entity", message: /takes entity, and spawn\.spawned gives a pending entity, which exists only after the next command buffer playback/},
            {nodeId: "say", subject: "say.value", message: /takes any, and spawn\.spawned gives a pending entity/},
        ]);
    });

    test("a spawned entity read off the spawning node's execution path names the reading node", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["choose", "flow.branch", {condition: true}],
            ["spawn", "structure.spawnPrefab", {prefab: SHOT_PATH}],
            ["remove", "structure.destroy"],
        ], [["tick.then", "choose.in"], ["choose.true", "spawn.in"], ["choose.false", "remove.in"], ["spawn.spawned", "remove.entity"]]);
        expectProblems(compiled, [{nodeId: "remove", subject: "remove.entity", message: /reads spawn\.spawned, which spawn gives only to nodes that run after it on the same execution path/}]);
    });

    test("an unknown component names the node and a close match, and a resource is refused", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["self", "entity.self"],
            ["tag", "structure.addComponent", {component: "Velocty"}],
            ["untag", "structure.removeComponent", {component: "PhysicsSettings"}],
        ], [["tick.then", "tag.in"], ["self.entity", "tag.entity"], ["tag.then", "untag.in"], ["self.entity", "untag.entity"]]);
        expectProblems(compiled, [
            {nodeId: "tag", subject: "Velocty", message: /no component is named Velocty.*Velocity/},
            {nodeId: "untag", subject: "PhysicsSettings", message: /PhysicsSettings is a resource; structure\.removeComponent works on components/},
        ]);
    });

    test("adding a component whose constructor takes arguments names the node and the component", () => {
        const compiled = graph([
            ["tick", "event.tick"],
            ["self", "entity.self"],
            ["attach", "structure.addComponent", {component: "Parent"}],
        ], [["tick.then", "attach.in"], ["self.entity", "attach.entity"]]);
        expectProblems(compiled, [
            {nodeId: "attach", subject: "Parent", message: /^Parent needs constructor arguments, so structure\.addComponent cannot create it$/},
        ]);
    });

    test("an unknown prefab path names the node or the variable and a close match", () => {
        const compiled = graph([["tick", "event.tick"], ["spawn", "structure.spawnPrefab", {prefab: "prefabs/shoot.prefab.json"}]], [["tick.then", "spawn.in"]], {
            variables: [{name: "shot", type: "prefab", default: "prefabs/shots.prefab.json"}],
        });
        expectProblems(compiled, [
            {subject: "variables[0].default", message: /no prefab file is named prefabs\/shots\.prefab\.json.*prefabs\/shot\.prefab\.json/},
            {nodeId: "spawn", subject: "values.prefab", message: /no prefab file is named prefabs\/shoot\.prefab\.json.*prefabs\/shot\.prefab\.json/},
        ]);
    });

    test("a scene load naming an unknown scene file names the node and a close match, and one naming none says it needs a scene file", () => {
        const compiled = graph([
            ["pressed", "input.actionPressed", {action: "jump"}],
            ["load", "scene.load", {scene: "scenes/levl.scene.json"}],
            ["held", "input.actionHeld", {action: "jump"}],
            ["reload", "scene.load"],
        ], [["pressed.then", "load.in"], ["held.then", "reload.in"]]);
        expectProblems(compiled, [
            {nodeId: "load", subject: "values.scene", message: /no scene file is named scenes\/levl\.scene\.json.*scenes\/level\.scene\.json/},
            {nodeId: "reload", subject: "values.scene", message: /names a scene file, got nothing/},
        ]);
    });

    test("graph-level problems name the key at fault and no node", () => {
        const compiled = graph([], [], {requires: ["LocalPositon"], after: ["MotionSytem"]});
        expectProblems(compiled, [
            {subject: "component.requires[0]", message: /no component is named LocalPositon.*LocalPosition/},
            {subject: "settings.after[0]", message: /no system is named MotionSytem.*MotionSystem/},
        ]);
    });

    test("an order setting naming a system in another group names the system and its group", () => {
        const compiled = graph([], [], {after: ["MotionSystem", "InputSystem", "BeforeTranslationSystemGroup"]});
        expectProblems(compiled, [
            {subject: "settings.after[1]", message: /^InputSystem runs in RootSystemGroup, but the graph's system runs in BeforeTranslationSystemGroup/},
            {subject: "settings.after[2]", message: /^BeforeTranslationSystemGroup runs in RootSystemGroup/},
        ]);
    });
});
