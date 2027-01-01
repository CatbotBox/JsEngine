import {describe, expect, test} from "../../engine/testing/harness";
import {blueprintProblemText} from "../../editor/model/blueprints/blueprintProblemText";
import type {BlueprintProblemPlace} from "../../editor/model/blueprints/blueprintProblemText";
import {expectProblems, graphDocument} from "../testing/blueprintGraphs";
import type {ExpectedProblem, Graph} from "../testing/blueprintGraphs";
import {compileBlueprint} from "./compileBlueprint";
import {engineBlueprintCatalog} from "./engineBlueprintCatalog";

interface ProblemCase extends Omit<Graph, "name"> {
    readonly problem: string;
    readonly inputActions?: readonly string[];
    readonly expected: readonly ExpectedProblem[];
}

const PATH = "blueprints/mover.blueprint.json";
const INPUT_ACTIONS = ["jump", "moveUp"];
const SHOT_PATH = "prefabs/shot.prefab.json";
const ASSET_PATHS = [SHOT_PATH, "scenes/level.scene.json"];
const VARIABLES = [{name: "speed", type: "number", default: 2}, {name: "label", type: "string", default: "mover"}];
const EDITOR_PROBLEM_PLACES: readonly BlueprintProblemPlace[] = ["onItsNode", "inTheGraph"];
const DOCUMENT_PATH = /\b(?:values|settings|component|variables|functions)[.[]/;

const CASES: readonly ProblemCase[] = [
    {
        problem: "an unknown node type names the node, its type and a close match",
        nodes: [["tick", "event.tick"], ["nudge", "field.ad", {field: "LocalPosition.xyz", value: [1, 0, 0]}]],
        expected: [{nodeId: "nudge", subject: "field.ad", message: /no node type is named field\.ad.*field\.add/}],
    },
    {
        problem: "an unknown field names the node, the field and the owner's fields",
        nodes: [["tick", "event.tick"], ["nudge", "field.add", {field: "LocalPosition.xyzw", value: [1, 0, 0]}]],
        links: [["tick.then", "nudge.in"]],
        expected: [{nodeId: "nudge", subject: "LocalPosition.xyzw", message: /LocalPosition has no field xyzw.*xyz/}],
    },
    {
        problem: "an unknown input action names the node, the action and a close match",
        nodes: [["step", "input.actionStep", {action: "jumpp"}], ["say", "debug.print", {value: "step"}]],
        links: [["step.then", "say.in"]],
        expected: [{nodeId: "step", subject: "jumpp", message: /no input action is named jumpp.*jump/}],
    },
    {
        problem: "an input action in a project with no input actions says how to add them",
        nodes: [["step", "input.actionStep", {action: "jump"}]],
        inputActions: [],
        expected: [{nodeId: "step", subject: "jump", message: /no input actions; bind an InputMap asset/}],
    },
    {
        problem: "a link between mismatched pin types names the target node and both pins",
        nodes: [["tick", "event.tick"], ["label", "variable.get", {variable: "label"}], ["sum", "math.add"], ["store", "variable.set", {variable: "speed"}]],
        links: [["tick.then", "store.in"], ["label.value", "sum.a"], ["sum.result", "store.value"]],
        expected: [{nodeId: "sum", subject: "sum.a", message: /takes number, and label\.value gives string/}],
    },
    {
        problem: "an unconnected required input names the node and the pin",
        nodes: [["tick", "event.tick"], ["place", "field.set", {field: "LocalPosition.xyz"}]],
        links: [["tick.then", "place.in"]],
        expected: [{nodeId: "place", subject: "place.value", message: /needs a link or a value/}],
    },
    {
        problem: "a literal of the wrong type names the node and the value key",
        nodes: [["tick", "event.tick"], ["store", "variable.set", {variable: "speed", value: "fast"}]],
        links: [["tick.then", "store.in"]],
        expected: [{nodeId: "store", subject: "values.value", message: /value takes number, got "fast"/}],
    },
    {
        problem: "a link to a missing pin lists the pins the node has",
        nodes: [["tick", "event.tick"], ["say", "debug.print", {value: "hi"}]],
        links: [["tick.then", "say.input"]],
        expected: [{nodeId: "say", subject: "say.input", message: /debug\.print has no input named input; .*in.*value/}],
    },
    {
        problem: "a data cycle names a node on it and the whole loop",
        nodes: [["tick", "event.tick"], ["first", "math.add"], ["second", "math.add"], ["store", "variable.set", {variable: "speed"}]],
        links: [["tick.then", "store.in"], ["first.result", "second.a"], ["second.result", "first.a"], ["second.result", "store.value"]],
        expected: [{nodeId: "first", subject: "first", message: /is part of a cycle: first -> second -> first/}],
    },
    {
        problem: "a second link out of one execution output is refused",
        nodes: [["tick", "event.tick"], ["one", "debug.print", {value: 1}], ["two", "debug.print", {value: 2}]],
        links: [["tick.then", "one.in"], ["tick.then", "two.in"]],
        expected: [{nodeId: "tick", subject: "tick.then", message: /already continues to one\.in/}],
    },
    {
        problem: "setting a field of a component the graph does not require is refused",
        nodes: [["tick", "event.tick"], ["grow", "field.set", {field: "LocalScale.xyz", value: [2, 2, 2]}]],
        links: [["tick.then", "grow.in"]],
        expected: [{nodeId: "grow", subject: "LocalScale.xyz", message: /LocalScale is not one of the graph's required components/}],
    },
    {
        problem: "a resource read through field.get points at resource.get",
        nodes: [["tick", "event.tick"], ["hertz", "field.get", {field: "PhysicsSettings.contactHertz"}], ["say", "debug.print"]],
        links: [["tick.then", "say.in"], ["hertz.value", "say.value"]],
        expected: [{nodeId: "hertz", subject: "PhysicsSettings.contactHertz", message: /PhysicsSettings is a resource; read it with resource\.get/}],
    },
    {
        problem: "a resource changed through field.set and a component through resource.set each point at the right nodes, and only numbers and vectors can be added to",
        nodes: [["tick", "event.tick"], ["hertz", "field.set", {field: "PhysicsSettings.contactHertz", value: 1}], ["move", "resource.set", {field: "LocalPosition.xyz", value: [1, 0, 0]}], ["sleep", "resource.add", {field: "PhysicsSettings.sleepingEnabled"}]],
        links: [["tick.then", "hertz.in"], ["hertz.then", "move.in"], ["move.then", "sleep.in"]],
        expected: [
            {nodeId: "hertz", subject: "PhysicsSettings.contactHertz", message: /PhysicsSettings is a resource; change it with resource\.set or resource\.add/},
            {nodeId: "move", subject: "LocalPosition.xyz", message: /LocalPosition is a component; resource\.set changes resources, and field\.set and field\.add change the owner's components/},
            {nodeId: "sleep", subject: "PhysicsSettings.sleepingEnabled", message: /resource\.add adds to number, integer, vec2, vec3 fields/},
        ],
    },
    {
        problem: "a pending entity linked to anything but a structural node names the reading node",
        nodes: [["tick", "event.tick"], ["spawn", "structure.spawnPrefab", {prefab: SHOT_PATH}], ["nudge", "entity.setField", {field: "LocalPosition.xyz", value: [1, 0, 0]}], ["say", "debug.print"]],
        links: [["tick.then", "spawn.in"], ["spawn.then", "nudge.in"], ["spawn.spawned", "nudge.entity"], ["nudge.then", "say.in"], ["spawn.spawned", "say.value"]],
        expected: [
            {nodeId: "nudge", subject: "nudge.entity", message: /takes entity, and spawn\.spawned gives a pending entity, which exists only after the next command buffer playback/},
            {nodeId: "say", subject: "say.value", message: /takes any, and spawn\.spawned gives a pending entity/},
        ],
    },
    {
        problem: "a spawned entity read off the spawning node's execution path names the reading node",
        nodes: [["tick", "event.tick"], ["choose", "flow.branch", {condition: true}], ["spawn", "structure.spawnPrefab", {prefab: SHOT_PATH}], ["remove", "structure.destroy"]],
        links: [["tick.then", "choose.in"], ["choose.true", "spawn.in"], ["choose.false", "remove.in"], ["spawn.spawned", "remove.entity"]],
        expected: [{nodeId: "remove", subject: "remove.entity", message: /reads spawn\.spawned, which spawn gives only to nodes that run after it on the same execution path/}],
    },
    {
        problem: "an unknown component names a close match, and a resource or a component whose constructor takes arguments is refused",
        nodes: [["self", "entity.self"], ["tag", "structure.addComponent", {component: "Velocty"}], ["untag", "structure.removeComponent", {component: "PhysicsSettings"}], ["attach", "structure.addComponent", {component: "Parent"}]],
        links: [["self.entity", "tag.entity"], ["self.entity", "untag.entity"], ["self.entity", "attach.entity"]],
        expected: [
            {nodeId: "tag", subject: "Velocty", message: /no component is named Velocty.*Velocity/},
            {nodeId: "untag", subject: "PhysicsSettings", message: /PhysicsSettings is a resource; structure\.removeComponent works on components/},
            {nodeId: "attach", subject: "Parent", message: /^Parent needs constructor arguments, so structure\.addComponent cannot create it$/},
        ],
    },
    {
        problem: "an unknown prefab path names the node or the variable and a close match",
        variables: [{name: "shot", type: "prefab", default: "prefabs/shots.prefab.json"}],
        nodes: [["tick", "event.tick"], ["spawn", "structure.spawnPrefab", {prefab: "prefabs/shoot.prefab.json"}]],
        links: [["tick.then", "spawn.in"]],
        expected: [
            {subject: "variables[0].default", message: /no prefab file is named prefabs\/shots\.prefab\.json.*prefabs\/shot\.prefab\.json/},
            {nodeId: "spawn", subject: "values.prefab", message: /no prefab file is named prefabs\/shoot\.prefab\.json.*prefabs\/shot\.prefab\.json/},
        ],
    },
    {
        problem: "a scene load naming an unknown scene file names a close match, and one naming none says it needs a scene file",
        nodes: [["pressed", "input.actionPressed", {action: "jump"}], ["load", "scene.load", {scene: "scenes/levl.scene.json"}], ["held", "input.actionHeld", {action: "jump"}], ["reload", "scene.load"]],
        links: [["pressed.then", "load.in"], ["held.then", "reload.in"]],
        expected: [
            {nodeId: "load", subject: "values.scene", message: /no scene file is named scenes\/levl\.scene\.json.*scenes\/level\.scene\.json/},
            {nodeId: "reload", subject: "values.scene", message: /names a scene file, got nothing/},
        ],
    },
    {
        problem: "graph-level problems name the key at fault and no node",
        requires: ["LocalPositon"],
        after: ["MotionSytem"],
        expected: [
            {subject: "component.requires[0]", message: /no component is named LocalPositon.*LocalPosition/},
            {subject: "settings.after[0]", message: /no system is named MotionSytem.*MotionSystem/},
        ],
    },
    {
        problem: "an order setting naming a system in another group names the system and its group",
        after: ["MotionSystem", "InputSystem", "BeforeTranslationSystemGroup"],
        expected: [
            {subject: "settings.after[1]", message: /^InputSystem runs in RootSystemGroup, but the graph's system runs in BeforeTranslationSystemGroup/},
            {subject: "settings.after[2]", message: /^BeforeTranslationSystemGroup runs in RootSystemGroup/},
        ],
    },
];

describe("compileBlueprint problems", () => {
    for (const {problem, inputActions = INPUT_ACTIONS, expected, ...graph} of CASES) {
        test(problem, () => {
            const document = graphDocument({name: "Mover", requires: ["LocalPosition"], variables: VARIABLES, ...graph}, PATH);
            const compiled = compileBlueprint(document, engineBlueprintCatalog(inputActions, ASSET_PATHS), PATH);
            expectProblems(compiled, expected);
            expect(compiled.problems.filter(({path}) => path !== PATH)).toEqual([]);
            const shownInEditor = compiled.problems.flatMap(each => EDITOR_PROBLEM_PLACES.map(place => blueprintProblemText(each, place)));
            expect(shownInEditor.filter(text => DOCUMENT_PATH.test(text))).toEqual([]);
        });
    }
});
