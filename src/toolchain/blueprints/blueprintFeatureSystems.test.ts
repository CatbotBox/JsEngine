import {describe, expect, test} from "../../engine/testing/harness";
import {sceneText} from "../../engine/testing/sceneDocuments";
import {checkGeneratedFiles} from "../generate/generatedFiles";
import {GENERATED_SYSTEMS_FILE} from "../projectLayout";
import {graphText} from "../testing/blueprintGraphs";
import type {Graph, GraphLink, GraphNode} from "../testing/blueprintGraphs";
import {ENGINE_KEEPING_PROGRAM_HOST, withProject} from "../testing/projectFixture";

interface FeatureCase extends Omit<Graph, "name"> {
    readonly feature: string;
    readonly brings: readonly string[];
}

const SCENE_FILE = "scenes/next.scene.json";
const SAY_SCRIPT = "scripts/say.ts";
const SAY_SOURCE = "export function say(text: string): void {\n    console.log(text);\n}\n";
const SPREAD_LIST = /\.\.\.([A-Z0-9_]+)/g;
const TICK: GraphNode = ["tick", "event.tick"];
const SELF: GraphNode = ["self", "entity.self"];
const SAY: GraphNode = ["say", "debug.print", {value: "said"}];
const NO_FEATURE: Omit<Graph, "name"> = {nodes: [TICK, SAY], links: [["tick.then", "say.in"]]};

function systemLists(graph: Omit<Graph, "name">): string[] {
    const text = graphText({name: "Feature", variables: [{name: "clip", type: "audioClip", default: null}], ...graph});
    return withProject({"blueprints/feature.blueprint.json": text, [SCENE_FILE]: sceneText(), [SAY_SCRIPT]: SAY_SOURCE}, ({folder}) => {
        const systems = checkGeneratedFiles(folder, ENGINE_KEEPING_PROGRAM_HOST).files.find(file => file.path.endsWith(GENERATED_SYSTEMS_FILE))!;
        return [...systems.source.matchAll(SPREAD_LIST)].map(match => match[1]);
    });
}

function onTick(node: GraphNode, brings: readonly string[], links: readonly GraphLink[] = [], nodes: readonly GraphNode[] = []): FeatureCase {
    return {feature: node[1], nodes: [TICK, ...nodes, node], links: [["tick.then", `${node[0]}.in`], ...links], brings};
}

function onEvent(node: GraphNode, brings: readonly string[]): FeatureCase {
    return {feature: node[1], nodes: [node, SAY], links: [[`${node[0]}.then`, "say.in"]], brings};
}

function tweenCase(type: string, to: unknown, list: string): FeatureCase {
    return onTick(["start", type, {to}], [list], [["self.entity", "start.entity"]], [SELF]);
}

function clipCase(type: string, brings: readonly string[]): FeatureCase {
    return onTick(["play", type], brings, [["clip.value", "play.clip"]], [["clip", "variable.get", {variable: "clip"}]]);
}

const CASES: readonly FeatureCase[] = [
    onEvent(["touched", "physics.contactEntered"], ["PHYSICS_SYSTEMS"]),
    onTick(["probe", "physics.raycast", {origin: [0, 0, 0], direction: [0, -1, 0], maxDistance: 10}], ["PHYSICS_SYSTEMS"], [["probe.hit", "say.in"]], [SAY]),
    tweenCase("tween.position", [0, 1, 0], "TWEEN_POSITION_SYSTEMS"),
    tweenCase("tween.rotation", [0, 0, 90], "TWEEN_ROTATION_SYSTEMS"),
    tweenCase("tween.scale", [2, 2, 2], "TWEEN_SCALE_SYSTEMS"),
    tweenCase("tween.spriteTint", 0, "TWEEN_SPRITE_TINT_SYSTEMS"),
    tweenCase("tween.spriteOpacity", 0, "TWEEN_SPRITE_OPACITY_SYSTEMS"),
    tweenCase("tween.uiOffset", [0, 8], "TWEEN_UI_OFFSET_SYSTEMS"),
    clipCase("audio.playOneShot", ["AUDIO_SYSTEMS"]),
    clipCase("audio.playMusic", ["AUDIO_SYSTEMS", "MUSIC_PLAYER_SYSTEMS"]),
    onTick(["silence", "audio.stopMusic"], ["AUDIO_SYSTEMS", "MUSIC_PLAYER_SYSTEMS"]),
    onTick(["next", "scene.load", {scene: SCENE_FILE}], ["TASK_SYSTEMS"]),
    onTick(["leave", "app.quit"], []),
    onEvent(["clicked", "ui.click"], ["UI_INPUT_SYSTEMS"]),
    onTick(["raise", "event.raise", {event: "Feature.rang"}], [], [["self.entity", "raise.entity"], ["rang.then", "say.in"]], [SELF, ["rang", "event.custom", {event: "rang"}], SAY]),
    {...onTick(["call", "function.call", {function: "shout"}], []), functions: [{name: "shout", nodes: [["entry", "function.entry"], SAY], links: [["entry.then", "say.in"]]}]},
    onTick(["call", "script.call", {function: "scripts/say#say", text: "hi"}], []),
];

describe("blueprint feature systems", () => {
    const known = systemLists(NO_FEATURE);

    for (const {feature, brings, ...graph} of CASES) {
        test(`a project whose only use of ${feature} is one blueprint node gets ${brings.length === 0 ? "no system list" : brings.join(" and ")} and nothing else`, () => {
            const lists = systemLists(graph);
            expect([lists.filter(list => !known.includes(list)), known.filter(list => !lists.includes(list))]).toEqual([[...brings], []]);
        });
    }
});
